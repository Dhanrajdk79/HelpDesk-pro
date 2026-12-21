import { execSync } from 'child_process';
import * as path from 'path';
import { loadTestEnv } from './env';

/**
 * Prepares the separate TEST database before the suite:
 *  1. prisma migrate deploy  - creates the database if needed and applies migrations (non-destructive)
 *  2. prisma db seed         - reloads the fictional demo data (the seed empties the app tables first)
 * The development database (DATABASE_URL in .env) is never touched.
 */
export default function globalSetup(): void {
  const env = loadTestEnv();
  const run = (cmd: string) => execSync(cmd, { cwd: path.resolve(__dirname, '..'), env: { ...env }, stdio: 'inherit' });
  run('npx prisma migrate deploy');
  run('npx prisma db seed');
}
