import {
  cancelOrder,
  getCurrentExchangeRate,
  getAuthenticatedUser,
  getDb,
  hasRateChanged,
  json,
} from '../../_shared.js';

const ADMIN_EMAIL = 'blangel.code@gmail.com';

const ORDER_STATUSES = new Set([
  'pending_payment',
  'verifying',
  'paid',
  'delivered',
  'cancelled',
]);

export async function onRequest(context) {
  let sql;
  try {
    const user = await getAuthenticatedUser(context.request, context.env);
    if (!user) return json({ error: 'Inicia sesión para continuar.' }, 401);
    if (
      user.emailVerified !== true
      || user.email?.trim().toLowerCase() !== ADMIN_EMAIL
    ) return json({ error: 'Esta cuenta no tiene acceso al panel de administración.' }, 403);
    sql = getDb(context.env);
  } catch (error) {
    return json({ error: error.message || 'No se pudo validar la sesión administrativa' }, error.status || 500);
  }

  if (context.request.method === 'GET') {
    try {
      const url = new URL(context.request.url);
      const code = url.searchParams.get('code');
      const rows = code
        ? await sql`
          SELECT orders.*,
            COALESCE((
              SELECT json_agg(json_build_object(
                'sender', messages.sender,
                'message', messages.message,
                'created_at', messages.created_at
              ) ORDER BY messages.created_at ASC)
              FROM order_messages AS messages
              WHERE messages.order_code = orders.order_code
            ), '[]'::json) AS messages
          FROM orders
          WHERE orders.order_code = ${code}
          ORDER BY orders.created_at DESC
        `
        : await sql`
          SELECT orders.*,
            COALESCE((
              SELECT json_agg(json_build_object(
                'sender', messages.sender,
                'message', messages.message,
                'created_at', messages.created_at
              ) ORDER BY messages.created_at ASC)
              FROM order_messages AS messages
              WHERE messages.order_code = orders.order_code
            ), '[]'::json) AS messages
          FROM orders
          ORDER BY orders.created_at DESC
          LIMIT 200
        `;
      return json({ orders: rows });
    } catch (error) {
      return json({ error: error.message || 'No se pudieron cargar las órdenes' }, 500);
    }
  }

  if (context.request.method === 'PATCH') {
    try {
      const body = await context.request.json();
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return json({ error: 'Cuerpo de solicitud inválido' }, 400);
      }

      const orderCode = typeof body.order_code === 'string' ? body.order_code.trim() : '';
      if (!orderCode) return json({ error: 'Código de orden requerido' }, 400);

      const hasStatus = Object.hasOwn(body, 'status');
      if (hasStatus && (typeof body.status !== 'string' || !ORDER_STATUSES.has(body.status))) {
        return json({ error: 'Estado de orden no permitido' }, 400);
      }

      const hasMessage = Object.hasOwn(body, 'message');
      const message = hasMessage && typeof body.message === 'string' ? body.message.trim() : '';
      if (hasMessage && (!message || message.length > 2000)) {
        return json({ error: 'El mensaje debe tener entre 1 y 2000 caracteres' }, 400);
      }
      if (!hasStatus && !hasMessage) {
        return json({ error: 'Indica un estado o un mensaje' }, 400);
      }

      const current = await sql`
        SELECT status, rate_bs, expires_at <= NOW() AS expired
        FROM orders
        WHERE orders.order_code = ${orderCode}
      `;
      if (!current.length) return json({ error: 'Orden no encontrada' }, 404);

      if (hasStatus && body.status !== 'cancelled' && current[0].expired) {
        let currentRate;
        try {
          currentRate = await getCurrentExchangeRate(context.env);
        } catch (error) {
          return json({
            error: `No se pudo validar la tasa de la orden vencida: ${error.message}`,
          }, 503);
        }

        if (hasRateChanged(current[0].rate_bs, currentRate.rate_bs)) {
          await cancelOrder(sql, orderCode);
          return json({
            error: 'La orden venció y la tasa cambió; fue cancelada. Crea una nueva orden.',
            status: 'cancelled',
            current_rate_bs: currentRate.rate_bs,
          }, 409);
        }
      }

      if (hasStatus && body.status === 'cancelled') {
        await cancelOrder(sql, orderCode);
      } else if (hasStatus) {
        const updated = await sql`
          WITH reservation AS (
            INSERT INTO daily_gift_quota (quota_date, remaining)
            SELECT (NOW() AT TIME ZONE 'America/Caracas')::date, 6
            WHERE EXISTS (
              SELECT 1 FROM orders
              WHERE orders.order_code = ${orderCode} AND status = 'cancelled'
            )
            ON CONFLICT (quota_date) DO UPDATE
            SET remaining = daily_gift_quota.remaining - 1, updated_at = NOW()
            WHERE daily_gift_quota.remaining > 0
            RETURNING quota_date
          )
          UPDATE orders
          SET status = ${body.status},
              gift_quota_date = CASE
                WHEN orders.status = 'cancelled' THEN reservation.quota_date
                ELSE orders.gift_quota_date
              END,
              quota_released = CASE
                WHEN orders.status = 'cancelled' THEN FALSE
                ELSE orders.quota_released
              END,
              updated_at = NOW()
          FROM (SELECT ${orderCode} AS order_code) AS target
          LEFT JOIN reservation ON TRUE
          WHERE orders.order_code = target.order_code
            AND (orders.status <> 'cancelled' OR reservation.quota_date IS NOT NULL)
          RETURNING orders.order_code
        `;
        if (!updated.length) {
          const stillExists = await sql`
            SELECT status FROM orders WHERE orders.order_code = ${orderCode}
          `;
          return stillExists.length
            ? json({ error: stillExists[0].status === 'cancelled'
              ? 'No hay regalos disponibles para reactivar esta orden hoy.'
              : 'No se pudo actualizar la orden; vuelve a intentarlo.' }, 409)
            : json({ error: 'Orden no encontrada' }, 404);
        }
      }

      if (hasMessage) {
        await sql`
          INSERT INTO order_messages (order_code, sender, message)
          VALUES (${orderCode}, 'admin', ${message})
        `;
      }
      return json({ ok: true });
    } catch (error) {
      return json({ error: error.message || 'No se pudo actualizar la orden' }, 500);
    }
  }

  return json({ error: 'Método no permitido' }, 405);
}
