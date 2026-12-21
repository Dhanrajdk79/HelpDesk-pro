#!/usr/bin/env node
/**
 * Starts the backend (http://localhost:3000) and the frontend (http://localhost:5173) together.
 * Press Ctrl+C to stop both. Uses only Node's built-in modules.
 */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2] === 'prod' ? 'prod' : 'dev';
const apps = [
  { name: 'api', color: '\x1b[35m', cwd: join(root, 'backend'), script: mode === 'prod' ? 'start:prod' : 'start:dev' },
  { name: 'web', color: '\x1b[36m', cwd: join(root, 'frontend'), script: mode === 'prod' ? 'preview' : 'dev' },
];

const children = apps.map(({ name, color, cwd, script }) => {
  const child = spawn('npm', ['run', script], { cwd, shell: process.platform === 'win32', env: process.env });
  const prefix = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) out.write(prefix + line + '\n');
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.log(`${prefix}stopped (exit code ${code ?? 0})`);
    shutdown(code ?? 0);
  });
  return child;
});

let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    if (c.exitCode === null) {
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(c.pid), '/T', '/F']);
      else c.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
console.log('Starting HelpDesk Pro: API on http://localhost:3000/api, web app on http://localhost:5173 (Ctrl+C stops both)');
