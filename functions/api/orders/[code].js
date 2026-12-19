import { getDb, json } from '../../_shared.js';

export async function onRequestGet(context) {
  try {
    const code = context.params.code;
    const { searchParams } = new URL(context.request.url);
    const pin = searchParams.get('pin');
    if (!pin) return json({ error: 'PIN requerido' }, 400);

    const sql = getDb(context.env);
    const rows = await sql`
      SELECT order_code, steam_app_id, game_title, gift_email, price_usd, rate_bs,
             total_bs, expires_at, status, created_at, telegram_file_id
      FROM orders
      WHERE order_code = ${code} AND access_pin = ${pin}
    `;
    if (!rows.length) return json({ error: 'Orden o PIN incorrecto' }, 404);

    const row = rows[0];
    if (new Date(row.expires_at).getTime() <= Date.now() && row.status === 'pending_payment') {
      await sql`UPDATE orders SET status = 'cancelled', updated_at = NOW() WHERE order_code = ${code}`;
      row.status = 'cancelled';
    }
    const messages = await sql`
      SELECT sender, message, created_at
      FROM order_messages
      WHERE order_code = ${code}
      ORDER BY created_at ASC
    `;
    return json({ order: row, messages });
  } catch (error) {
    return json({ error: error.message || 'No se pudo consultar la orden' }, 500);
  }
}
