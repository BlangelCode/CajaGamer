import { getDb, json } from '../../_shared.js';

function authorized(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const [scheme, token] = (request.headers.get('authorization') || '').split(' ');
  return scheme?.toLowerCase() === 'bearer' && token === env.ADMIN_PASSWORD;
}

export async function onRequest(context) {
  if (!authorized(context.request, context.env)) {
    return json({ error: 'No autorizado' }, 401);
  }

  const sql = getDb(context.env);
  if (context.request.method === 'GET') {
    try {
      const url = new URL(context.request.url);
      const code = url.searchParams.get('code');
      const rows = code
        ? await sql`SELECT * FROM orders WHERE order_code = ${code} ORDER BY created_at DESC`
        : await sql`SELECT * FROM orders ORDER BY created_at DESC LIMIT 200`;
      return json({ orders: rows });
    } catch (error) {
      return json({ error: error.message || 'No se pudieron cargar las órdenes' }, 500);
    }
  }

  if (context.request.method === 'PATCH') {
    try {
      const body = await context.request.json();
      if (!body.order_code || !body.status) return json({ error: 'Código y estado requeridos' }, 400);
      const updated = await sql`
        UPDATE orders
        SET status = ${body.status}, updated_at = NOW()
        WHERE order_code = ${body.order_code}
        RETURNING order_code
      `;
      if (!updated.length) {
        return json({ error: 'Orden no encontrada' }, 404);
      }
      if (body.message) {
        await sql`
          INSERT INTO order_messages (order_code, sender, message)
          VALUES (${body.order_code}, 'admin', ${String(body.message).trim().slice(0, 2000)})
        `;
      }
      return json({ ok: true });
    } catch (error) {
      return json({ error: error.message || 'No se pudo actualizar la orden' }, 500);
    }
  }

  return json({ error: 'Método no permitido' }, 405);
}
