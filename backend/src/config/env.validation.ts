/** Fails fast at startup with a readable message when required settings are missing. */
export function validateEnv(env: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];
  const dbUrl = String(env.DATABASE_URL ?? '');
  if (!/^postgres(ql)?:\/\//.test(dbUrl)) errors.push('DATABASE_URL must be a PostgreSQL connection string');
  if (dbUrl.includes('YOUR_PASSWORD')) errors.push('DATABASE_URL still contains the YOUR_PASSWORD placeholder');
  const secret = String(env.JWT_SECRET ?? '');
  if (secret.length < 32) errors.push('JWT_SECRET must be at least 32 characters long');
  if (env.NODE_ENV === 'production' && /replace-with|local-dev-only/.test(secret)) errors.push('JWT_SECRET must be changed for production');
  if (env.STORAGE_DRIVER && !['local', 'supabase'].includes(String(env.STORAGE_DRIVER))) errors.push('STORAGE_DRIVER must be "local" or "supabase"');
  if (errors.length) {
    throw new Error(`Invalid configuration in backend/.env:\n - ${errors.join('\n - ')}`);
  }
  return env;
}
