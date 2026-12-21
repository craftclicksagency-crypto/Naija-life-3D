import { createDatabase } from './db.mjs';

const database = createDatabase();
if (!database) throw new Error('DATABASE_URL is required for database migrations.');
try {
  await database.migrate();
  console.log('PostgreSQL migrations applied.');
} finally {
  await database.close();
}
