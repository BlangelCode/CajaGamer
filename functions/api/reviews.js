import { getAuthenticatedUser, getDb, json } from '../_shared.js';

export async function onRequestGet(context) {
  try {
    const sql = getDb(context.env);
    const [summary] = await sql`
      SELECT COUNT(*)::int AS total_reviews,
             COALESCE(ROUND(AVG(rating)::numeric, 1), 0) AS average_rating
      FROM order_reviews
    `;
    const reviews = await sql`
      SELECT rating, review_text, created_at
      FROM order_reviews
      ORDER BY created_at DESC
      LIMIT 12
    `;
    return json({
      reviews,
      total_reviews: summary.total_reviews,
      average_rating: Number(summary.average_rating),
    });
  } catch (error) {
    return json({ error: error.message || 'No se pudieron cargar las reseñas' }, 500);
  }
}

export async function onRequestPost(context) {
  try {
    const user = await getAuthenticatedUser(context.request, context.env);
    if (!user) return json({ error: 'Inicia sesión para publicar una reseña.' }, 401);

    const body = await context.request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'Cuerpo de solicitud inválido' }, 400);
    }

    const orderCode = typeof body.order_code === 'string' ? body.order_code.trim().toUpperCase() : '';
    if (!/^CG-[A-F0-9]{12}$/.test(orderCode)) {
      return json({ error: 'Ingresa un código de orden válido' }, 400);
    }

    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return json({ error: 'La calificación debe ser de 1 a 5 estrellas' }, 400);
    }

    const reviewText = typeof body.review_text === 'string' ? body.review_text.trim() : '';
    if (!reviewText || reviewText.length > 1000) {
      return json({ error: 'La opinión debe tener entre 1 y 1000 caracteres' }, 400);
    }

    const sql = getDb(context.env);
    const inserted = await sql`
      INSERT INTO order_reviews (order_code, rating, review_text)
      SELECT orders.order_code, ${rating}, ${reviewText}
      FROM orders
      WHERE orders.order_code = ${orderCode} AND orders.user_id = ${user.id}
      ON CONFLICT (order_code) DO NOTHING
      RETURNING id
    `;
    if (inserted.length) return json({ ok: true }, 201);

    const existing = await sql`
      SELECT EXISTS (
        SELECT 1 FROM orders WHERE order_code = ${orderCode} AND user_id = ${user.id}
      ) AS order_exists
    `;
    return existing[0].order_exists
      ? json({ error: 'Esta orden ya tiene una reseña' }, 409)
      : json({ error: 'No encontramos una orden con ese código' }, 404);
  } catch (error) {
    return json({ error: error.message || 'No se pudo guardar la reseña' }, error.status || 500);
  }
}
