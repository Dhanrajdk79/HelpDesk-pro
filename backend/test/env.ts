import * as fs from 'fs';
import * as path from 'path';

/**
 * Loads backend/.env without extra dependencies and points the app at the TEST database,
 * so automated tests never touch the development data.
 */
export function loadTestEnv(): NodeJS.ProcessEnv {
  if (process.env.HELPDESK_TEST_ENV === '1') return process.env; // already prepared (jest workers inherit it)
  const file = path.resolve(__dirname, '..', '.env');
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!match || line.trim().startsWith('#')) continue;
      const value = match[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
      if (process.env[match[1]] === undefined) process.env[match[1]] = value;
    }
  }
  const base = process.env.DATABASE_URL ?? '';
  const testUrl = process.env.TEST_DATABASE_URL || base.replace(/\/([^/?]+)(\?|$)/, '/$1_test$2');
  if (!testUrl || testUrl === base) throw new Error('Set TEST_DATABASE_URL in backend/.env to a separate database');
  process.env.DATABASE_URL = testUrl;
  process.env.HELPDESK_TEST_ENV = '1';
  process.env.NODE_ENV = 'test';
  process.env.AUTH_RATE_LIMIT = '1000';
  process.env.UPLOAD_DIR = path.resolve(__dirname, '..', 'uploads-test');
  process.env.STORAGE_DRIVER = 'local';
  process.env.MAINTENANCE_TOKEN = 'test-maintenance-token-1234567890';
  return process.env;
}
