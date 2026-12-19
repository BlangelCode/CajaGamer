import { getDb, json } from '../../../_shared.js';

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    if (!body.pin || !String(body.message || '').trim()) {
      return json({ error: 'PIN y mensaje requeridos' }, 400);
    }
    const sql = getDb(context.env);
    const order = await sql`
      SELECT order_code FROM orders
      WHERE order_code = ${context.params.code} AND access_pin = ${body.pin}
    `;
    if (!order.length) return json({ error: 'Orden o PIN incorrecto' }, 404);
    await sql`
      INSERT INTO order_messages (order_code, sender, message)
      VALUES (${context.params.code}, 'client', ${String(body.message).trim().slice(0, 2000)})
    `;
    return json({ ok: true }, 201);
  } catch (error) {
    return json({ error: error.message || 'No se pudo enviar el mensaje' }, 500);
  }
}
