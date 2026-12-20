import {
  cancelOrder,
  getAuthenticatedUser,
  getCurrentExchangeRate,
  getDb,
  hasRateChanged,
  json,
} from '../../_shared.js';

export async function onRequestGet(context) {
  try {
    const user = await getAuthenticatedUser(context.request, context.env);
    if (!user) return json({ error: 'Inicia sesión para consultar esta orden.' }, 401);

    const code = context.params.code;
    const sql = getDb(context.env);
    const rows = await sql`
      SELECT order_code, steam_app_id, game_title, gift_email, price_usd, rate_bs,
             total_bs, expires_at, status, created_at, telegram_file_id,
             expires_at <= NOW() AS expired
      FROM orders
      WHERE order_code = ${code} AND user_id = ${user.id}
    `;
    if (!rows.length) return json({ error: 'No encontramos esa orden en tu cuenta.' }, 404);

    const row = rows[0];
    if (row.expired && row.status === 'pending_payment') {
      let currentRate;
      try {
        currentRate = await getCurrentExchangeRate(context.env);
      } catch {
        return json({
          error: 'La orden venció, pero no se pudo validar la tasa vigente. Intenta consultar de nuevo.',
        }, 503);
      }

      row.current_rate_bs = currentRate.rate_bs;
      row.rate_changed = hasRateChanged(row.rate_bs, currentRate.rate_bs);
      if (row.rate_changed) {
        await cancelOrder(sql, code, true);
        row.status = 'cancelled';
      }
    }
    const messages = await sql`
      SELECT sender, message, created_at
      FROM order_messages
      WHERE order_code = ${code}
      ORDER BY created_at ASC
    `;
    return json({ order: row, messages });
  } catch (error) {
    return json({ error: error.message || 'No se pudo consultar la orden' }, error.status || 500);
  }
}
