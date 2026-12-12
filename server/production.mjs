import { spawn } from 'node:child_process';

const children = [
  spawn(process.execPath, ['server/index.mjs'], { stdio: 'inherit' }),
  spawn('nginx', ['-g', 'daemon off;'], { stdio: 'inherit' })
];

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.exitCode === null && !child.signalCode) child.kill('SIGTERM');
  }
}

for (const child of children) {
  child.once('error', () => stop(1));
  child.once('exit', () => stop(1));
}
process.once('SIGTERM', () => stop(0));
process.once('SIGINT', () => stop(0));
