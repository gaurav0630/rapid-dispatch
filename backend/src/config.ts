// Central place for environment config, so the rest of the code never reads process.env directly.
export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl:
    process.env.DATABASE_URL ?? 'postgres://rapid:rapid@localhost:5432/rapid_dispatch',
};
