#!/usr/bin/env node
/** Lanceur JS du jeu de données de démonstration (scripts/seed-demo.ts). */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(rootDir, '.env') });

const tsx = path.join(rootDir, 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx');
const result = spawnSync(tsx, [path.join(rootDir, 'scripts/seed-demo.ts')], {
  cwd: rootDir,
  stdio: 'inherit',
  env: process.env,
});
process.exit(result.status ?? 1);
