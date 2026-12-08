import { spawnSync } from 'node:child_process';

function npm(args) {
  const command = process.env.npm_execpath
    ? process.execPath
    : process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const commandArgs = process.env.npm_execpath
    ? [process.env.npm_execpath, ...args]
    : args;
  return spawnSync(command, commandArgs, { stdio: 'inherit' });
}

const check = npm(['ls', '--depth=0']);
if (check.error) throw check.error;
if (check.status === 0) process.exit(0);

console.log('Dependencies are missing or out of sync. Installing from package-lock.json...');
const install = npm(['ci']);
if (install.error) throw install.error;
if (install.status !== 0) {
  process.exitCode = install.status ?? 1;
}
