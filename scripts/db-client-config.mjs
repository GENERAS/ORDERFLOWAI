export function databaseClientConfig({ applicationName, projectRef, password }) {
  const connectionString = process.env.SUPABASE_DB_URL?.trim();
  const configuredTimeout = Number(process.env.SUPABASE_DB_STATEMENT_TIMEOUT_MS ?? 60000);
  const statementTimeout =
    Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 60000;

  const config = {
    application_name: applicationName,
    connectionTimeoutMillis: 15000,
    statement_timeout: statementTimeout,
  };

  if (connectionString) {
    return { ...config, connectionString };
  }

  return {
    ...config,
    host: `db.${projectRef}.supabase.co`,
    port: 5432,
    user: 'postgres',
    password,
    database: 'postgres',
    ssl: { rejectUnauthorized: false },
  };
}
