#!/usr/bin/env node
/**
 * Point d'entrée unique d'installation, démarrage, sauvegarde et restauration.
 *
 * Usage : node scripts/conge.mjs <commande> [options]
 *   install         Prépare .env, installe les dépendances et initialise la base.
 *   start           Démarre MySQL si besoin puis lance l'application.
 *   backup          Écrit un dump SQL daté et applique la rotation.
 *   restore <fichier> [--yes]  Restaure un dump SQL dans MYSQL_DATABASE.
 *   demo:seed       Charge le jeu de données de démonstration vendeur.
 *   status          Vérifie MySQL et l'état de l'application.
 *   help            Affiche cette aide.
 */
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(rootDir, '.env') });

const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const command = process.argv[2] || 'help';
const args = process.argv.slice(3);

function run(bin, binArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, binArgs, { cwd: rootDir, stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${bin} ${binArgs.join(' ')} a échoué (code ${code ?? 'inconnu'}).`));
    });
  });
}

function runSync(bin, binArgs) {
  return spawnSync(bin, binArgs, { cwd: rootDir, stdio: 'inherit' }).status === 0;
}

function isReachable(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const finish = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

function ensureEnvFile() {
  const envPath = path.join(rootDir, '.env');
  if (fs.existsSync(envPath)) {
    console.log('.env existant conservé.');
    return;
  }
  const examplePath = path.join(rootDir, '.env.example');
  if (!fs.existsSync(examplePath)) {
    throw new Error('.env.example est introuvable.');
  }
  const content = fs.readFileSync(examplePath, 'utf8')
    .replace(/^SESSION_SECRET=""/m, `SESSION_SECRET="${crypto.randomBytes(32).toString('hex')}"`)
    .replace(/^SUPERADMIN_PASSWORD=""/m, `SUPERADMIN_PASSWORD="${crypto.randomBytes(18).toString('base64url')}"`);
  fs.writeFileSync(envPath, content, { mode: 0o600 });
  console.log('.env créé depuis .env.example avec SESSION_SECRET et SUPERADMIN_PASSWORD générés.');
  console.log('Conservez ce fichier hors du dépôt et modifiez les identifiants MySQL si nécessaire.');
}

async function ensureDatabase() {
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const port = Number(process.env.MYSQL_PORT || 3306);
  if (await isReachable(host, port)) {
    console.log(`MySQL joignable sur ${host}:${port}.`);
    return;
  }
  console.log(`MySQL non joignable sur ${host}:${port}, tentative de démarrage via Docker Compose…`);
  const compose = (bin, argsList) => spawnSync(bin, argsList, { cwd: rootDir, stdio: 'ignore' });
  if (compose('docker', ['compose', 'version']).status === 0) {
    compose('docker', ['compose', 'up', '--detach', '--wait', '--wait-timeout', '120', 'db']);
  } else if (compose('docker-compose', ['version']).status === 0) {
    compose('docker-compose', ['up', '--detach', 'db']);
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline && !(await isReachable(host, port))) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  if (await isReachable(host, port)) return;
  throw new Error(
    `MySQL reste indisponible sur ${host}:${port}. Démarrez MySQL ou Docker Compose, puis relancez la commande.`,
  );
}

async function install() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 20) {
    throw new Error(`Node.js 20+ est requis (version courante : ${process.versions.node}).`);
  }
  ensureEnvFile();
  console.log('Installation des dépendances…');
  if (fs.existsSync(path.join(rootDir, 'package-lock.json'))) {
    await run(npmBin, ['ci']);
  } else {
    await run(npmBin, ['install']);
  }
  await ensureDatabase();
  if (process.env.NODE_ENV === 'production' || args.includes('--build')) {
    await run(npmBin, ['run', 'build']);
  }
  console.log('Initialisation des migrations et du compte superadministrateur via le serveur…');
  console.log('Lancez ensuite « node scripts/conge.mjs start » (le démarrage applique les migrations).');
}

async function start() {
  await ensureDatabase();
  if (process.env.NODE_ENV === 'production' && !fs.existsSync(path.join(rootDir, 'dist/index.html'))) {
    await run(npmBin, ['run', 'build']);
  }
  await run(npmBin, ['start']);
}

async function backup() {
  await ensureDatabase();
  await run(npmBin, ['run', 'backup']);
}

async function restore() {
  const dumpPath = args.find((a) => !a.startsWith('--'));
  if (!dumpPath) {
    throw new Error('Usage : node scripts/conge.mjs restore <fichier.sql> [--yes]');
  }
  const resolved = path.resolve(dumpPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Fichier de sauvegarde introuvable : ${resolved}`);
  }
  if (!args.includes('--yes')) {
    throw new Error(
      'Confirmation requise : ajoutez --yes pour remplacer toutes les données de la base '
      + `${process.env.MYSQL_DATABASE || 'conge'}.`,
    );
  }
  const connection = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'conge',
    multipleStatements: true,
  });
  try {
    const sql = fs.readFileSync(resolved, 'utf8');
    await connection.query(sql);
    console.log(`Sauvegarde restaurée depuis ${resolved}.`);
  } finally {
    await connection.end();
  }
}

async function demoSeed() {
  await ensureDatabase();
  await run(process.execPath, [path.join(rootDir, 'scripts/seed-demo.mjs')]);
}

async function status() {
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const port = Number(process.env.MYSQL_PORT || 3306);
  const dbOk = await isReachable(host, port);
  console.log(`MySQL (${host}:${port}) : ${dbOk ? 'OK' : 'INDISPONIBLE'}`);
  const baseUrl = (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();
    console.log(`Application (${baseUrl}/api/health) : ${res.status} ${JSON.stringify(body)}`);
  } catch {
    console.log(`Application (${baseUrl}) : non démarrée`);
  }
  const backupDir = path.resolve(process.env.DB_BACKUP_DIR || './data/backups');
  const backups = fs.existsSync(backupDir)
    ? fs.readdirSync(backupDir).filter((n) => n.endsWith('.sql')).sort().reverse()
    : [];
  console.log(`Sauvegardes (${backupDir}) : ${backups.length} (plus récente : ${backups[0] || 'aucune'})`);
}

function help() {
  console.log(`Gestion des Congés — outil d'exploitation

  node scripts/conge.mjs install            Préparer .env, dépendances et MySQL
  node scripts/conge.mjs start              Démarrer l'application (MySQL auto)
  node scripts/conge.mjs backup             Sauvegarde SQL + rotation
  node scripts/conge.mjs restore <fichier> --yes  Restaurer une sauvegarde
  node scripts/conge.mjs demo:seed           Charger les données de démonstration
  node scripts/conge.mjs status             État MySQL, API et sauvegardes
`);
}

const handlers = { install, start, backup, restore, 'demo:seed': demoSeed, status, help };
if (!handlers[command]) {
  console.error(`Commande inconnue : ${command}`);
  help();
  process.exitCode = 1;
} else {
  await handlers[command]().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
