import { getDb, json } from '../_shared.js';

export async function onRequestGet(context) {
  try {
    const sql = getDb(context.env);
    const rows = await sql`
      INSERT INTO daily_gift_quota (quota_date, remaining)
      VALUES ((NOW() AT TIME ZONE 'America/Caracas')::date, 7)
      ON CONFLICT (quota_date) DO UPDATE
      SET updated_at = daily_gift_quota.updated_at
      RETURNING
        remaining,
        ((quota_date + 1)::timestamp AT TIME ZONE 'America/Caracas') AS reset_at
    `;
    const row = rows[0];
    return json({
      limit: 7,
      remaining: Number(row.remaining),
      reset_at: new Date(row.reset_at).toISOString(),
      timezone: 'America/Caracas',
    });
  } catch (error) {
    return json({ error: error.message || 'No se pudo consultar la disponibilidad de regalos' }, 500);
  }
}
