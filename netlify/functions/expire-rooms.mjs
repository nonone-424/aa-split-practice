import { getDatabase } from "@netlify/database";

export const config = { schedule: "0 * * * *" };

export default async function handler() {
  const database = getDatabase();
  try {
    await database.sql`DELETE FROM table_rooms WHERE expires_at <= now()`;
    return new Response(null,{status:204});
  } finally { await database.pool.end(); }
}
