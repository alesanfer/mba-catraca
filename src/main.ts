import { buildApp } from './app.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { seed } from './db/seed.js';
import { startBackgroundJobs } from './jobs.js';

async function main(): Promise<void> {
  await migrate();
  await seed();
  const app = await buildApp();
  const stopJobs = startBackgroundJobs();
  await app.listen({ host: '0.0.0.0', port: config.port });

  const shutdown = async () => {
    stopJobs();
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
