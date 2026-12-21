import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import dotenv from 'dotenv';

dotenv.config();

const host = process.env.MYSQL_HOST || '127.0.0.1';
const port = Number(process.env.MYSQL_PORT || 3306);

function isDatabaseReachable() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const finish = (reachable) => {
      socket.destroy();
      resolve(reachable);
    };
    socket.setTimeout(1500, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

function commandExists(command, args) {
  return spawnSync(command, args, { stdio: 'ignore' }).status === 0;
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with code ${code ?? 'unknown'}`));
    });
  });
}

async function startDatabase() {
  if (await isDatabaseReachable()) {
    console.log(`MySQL is already reachable at ${host}:${port}.`);
    return;
  }

  if (commandExists('docker', ['compose', 'version'])) {
    await run('docker', [
      'compose',
      'up',
      '--detach',
      '--wait',
      '--wait-timeout',
      '120',
      'db',
    ]);
  } else if (commandExists('docker-compose', ['version'])) {
    await run('docker-compose', ['up', '--detach', 'db']);
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      if (await isDatabaseReachable()) return;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error('MySQL did not become reachable within 120 seconds.');
  } else {
    throw new Error('MySQL is unavailable and Docker Compose could not be found.');
  }

  if (!(await isDatabaseReachable())) {
    throw new Error(`MySQL is not reachable at ${host}:${port} after startup.`);
  }
}

try {
  await startDatabase();
  await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev']);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
