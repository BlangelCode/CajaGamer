import { getAuthenticatedUser, getDb, json } from '../../../_shared.js';

export async function onRequestPost(context) {
  try {
    const user = await getAuthenticatedUser(context.request, context.env);
    if (!user) return json({ error: 'Inicia sesión para enviar un mensaje.' }, 401);

    const body = await context.request.json();
    if (!String(body.message || '').trim()) {
      return json({ error: 'El mensaje es requerido' }, 400);
    }
    const sql = getDb(context.env);
    const order = await sql`
      SELECT order_code FROM orders
      WHERE order_code = ${context.params.code} AND user_id = ${user.id}
    `;
    if (!order.length) return json({ error: 'No encontramos esa orden en tu cuenta.' }, 404);
    await sql`
      INSERT INTO order_messages (order_code, sender, message)
      VALUES (${context.params.code}, 'client', ${String(body.message).trim().slice(0, 2000)})
    `;
    return json({ ok: true }, 201);
  } catch (error) {
    return json({ error: error.message || 'No se pudo enviar el mensaje' }, error.status || 500);
  }
}
