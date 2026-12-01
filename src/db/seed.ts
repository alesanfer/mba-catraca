import { pathToFileURL } from 'node:url';
import { hashPassword } from '../auth/password.js';
import { newId } from '../lib/ids.js';
import { migrate } from './migrate.js';
import { pool, type Db } from './pool.js';

export const SEED_USERS = [
  { name: 'Organizadora A', email: 'org.a@catraca.dev', password: 'catraca123', role: 'organizer' },
  { name: 'Organizador B', email: 'org.b@catraca.dev', password: 'catraca123', role: 'organizer' },
  { name: 'Participante Seed', email: 'participante@catraca.dev', password: 'catraca123', role: 'participant' },
] as const;

/** Idempotente: cria ou restaura as contas da seed (nome, senha e papel) sem duplicar. */
export async function seed(db: Db = pool): Promise<void> {
  for (const u of SEED_USERS) {
    await db.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE
         SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role`,
      [newId('usr'), u.name, u.email, await hashPassword(u.password), u.role],
    );
  }
}

// Execução direta: `node dist/db/seed.js` (usado por `npm run seed`).
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  migrate()
    .then(() => seed())
    .then(async () => {
      console.log('Seed OK:', SEED_USERS.map((u) => u.email).join(', '));
      await pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
