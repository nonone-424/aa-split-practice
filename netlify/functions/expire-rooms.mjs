import { getDatabase } from "@netlify/database";

export const config = { schedule: "0 * * * *" };

export default async function handler() {
  await getDatabase().sql`DELETE FROM table_rooms WHERE expires_at <= now()`;
  return new Response(null,{status:204});
}
