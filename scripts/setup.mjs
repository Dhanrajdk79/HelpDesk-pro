#!/usr/bin/env node
/**
 * HelpDesk Pro one-command setup (Windows PowerShell, macOS and Linux).
 *
 *   npm run setup                      asks for your PostgreSQL password
 *   npm run setup -- --db-password=xx  no questions (also: --db-user, --db-host, --db-port)
 *   npm run setup -- --skip-install    reuse installed node_modules
 *
 * Steps: check Node -> create backend/.env and frontend/.env (only if missing, with a freshly
 * generated JWT secret) -> npm install both apps -> prisma generate -> create database and
 * apply migrations -> load the fictional demo data. Uses only Node's built-in modules.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(root, 'backend');
const frontend = join(root, 'frontend');
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, '').split('=');
    return [k, v.length ? v.join('=') : true];
  }),
);

const step = (msg) => console.log(`\n\x1b[36m==> ${msg}\x1b[0m`);
const fail = (msg) => {
  console.error(`\n\x1b[31mSetup stopped: ${msg}\x1b[0m`);
  process.exit(1);
};

function run(cmd, cmdArgs, cwd, hint) {
  console.log(`   $ ${cmd} ${cmdArgs.join(' ')}   (in ${cwd === root ? '.' : cwd.replace(root, '').replace(/^[\\/]/, '')})`);
  const r = spawnSync(cmd, cmdArgs, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) fail(hint ?? `"${cmd} ${cmdArgs.join(' ')}" failed. Read the messages above.`);
}

function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(question, (a) => { rl.close(); res(a.trim()); }));
}

// 1. Node version ------------------------------------------------------------
step('Checking Node.js');
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 12)) fail(`Node.js ${process.versions.node} is too old. Install Node.js 24 LTS (or 22.12+) from https://nodejs.org and run again.`);
console.log(`   Node.js ${process.versions.node} OK`);

// 2. Environment files --------------------------------------------------------
step('Creating environment files');
const backendEnv = join(backend, '.env');
if (existsSync(backendEnv)) {
  console.log('   backend/.env already exists, keeping it.');
} else {
  const user = String(args['db-user'] ?? 'postgres');
  const host = String(args['db-host'] ?? 'localhost');
  const port = String(args['db-port'] ?? '5432');
  let password = args['db-password'] === undefined ? undefined : String(args['db-password']);
  if (password === undefined) password = await ask(`   PostgreSQL password for user "${user}" (the one chosen when installing PostgreSQL): `);
  const enc = encodeURIComponent(password);
  const url = (db) => `postgresql://${user}:${enc}@${host}:${port}/${db}?schema=public`;
  const env = readFileSync(join(backend, '.env.example'), 'utf8')
    .replace(/^DATABASE_URL=.*$/m, `DATABASE_URL="${url('helpdesk_pro')}"`)
    .replace(/^TEST_DATABASE_URL=.*$/m, `TEST_DATABASE_URL="${url('helpdesk_pro_test')}"`)
    .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET="${randomBytes(48).toString('hex')}"`)
    .replace(/^MAINTENANCE_TOKEN=.*$/m, `MAINTENANCE_TOKEN="${randomBytes(24).toString('hex')}"`);
  writeFileSync(backendEnv, env);
  console.log('   backend/.env created with a new random JWT secret (this file is git-ignored).');
}
const frontendEnv = join(frontend, '.env');
if (!existsSync(frontendEnv)) {
  writeFileSync(frontendEnv, readFileSync(join(frontend, '.env.example'), 'utf8'));
  console.log('   frontend/.env created.');
} else console.log('   frontend/.env already exists, keeping it.');

// 3. Dependencies -------------------------------------------------------------
if (!args['skip-install']) {
  step('Installing backend packages (first run takes a few minutes)');
  run('npm', [existsSync(join(backend, 'package-lock.json')) ? 'ci' : 'install'], backend);
  step('Installing frontend packages');
  run('npm', [existsSync(join(frontend, 'package-lock.json')) ? 'ci' : 'install'], frontend);
}

// 4. Database -----------------------------------------------------------------
step('Generating the Prisma client');
run('npx', ['prisma', 'generate'], backend);
const dbHint =
  'could not prepare the database. Check that PostgreSQL is running and that the password in backend/.env (DATABASE_URL) is correct. ' +
  'On Windows: open "Services", start "postgresql-x64-16" (or your version). Fix backend/.env, then run "npm run setup -- --skip-install" again.';
step('Creating the database and applying migrations');
run('npx', ['prisma', 'migrate', 'deploy'], backend, dbHint);
step('Loading fictional demo data');
run('npx', ['prisma', 'db', 'seed'], backend, dbHint);

console.log(`
\x1b[32mSetup complete.\x1b[0m

  Start both apps:   npm run dev
  Then open:         http://localhost:5173

  Demo accounts (fictional):
    Admin     admin@helpdeskpro.test       / Admin@12345
    Staff     sara.lee@helpdeskpro.test    / Staff@12345
    Customer  rahul.verma@example.test     / Customer@12345
`);
