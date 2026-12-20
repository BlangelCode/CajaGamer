import {
  calculateQuote,
  getAuthenticatedUser,
  getDb,
  json,
  newOrderCode,
  normalizeGmailAddress,
} from '../_shared.js';

async function sendTelegram(env, fields, photo) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return {
      ok: false,
      error: 'Falta configurar TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID en el servidor.',
    };
  }
  const caption = [
    `Nueva orden ${fields.order_code}`,
    `Juego: ${fields.game_title}`,
    `Monto: ${fields.total_bs} Bs`,
    `Correo regalo: ${fields.gift_email}`,
    `Referencia: ${fields.payment_ref || 'Pendiente'}`,
  ].join('\n');

  let response;
  if (photo) {
    const form = new FormData();
    form.set('chat_id', env.TELEGRAM_CHAT_ID);
    form.set('caption', caption);
    form.set('photo', photo);
    response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`, {
      method: 'POST',
      body: form,
    });
  } else {
    response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: caption }),
    });
  }
  const data = await response.json();
  if (!response.ok || data.ok !== true) {
    return {
      ok: false,
      error: `Telegram rechazó la notificación (HTTP ${response.status}): ${data.description || 'respuesta no válida'}`,
    };
  }
  return { ok: true, fileId: data.result?.photo?.at(-1)?.file_id || null };
}

export async function onRequestPost(context) {
  try {
    const user = await getAuthenticatedUser(context.request, context.env);
    if (!user) return json({ error: 'Inicia sesión con una cuenta verificada para crear una orden.' }, 401);

    const contentType = context.request.headers.get('content-type') || '';
    let body;
    let photo = null;
    if (contentType.includes('multipart/form-data')) {
      const form = await context.request.formData();
      body = Object.fromEntries([...form.entries()].filter(([, value]) => typeof value === 'string'));
      photo = form.get('proof');
      if (!(photo instanceof File)) photo = null;
    } else {
      body = await context.request.json();
    }

    const required = ['app_id', 'game_title', 'gift_email', 'price_usd', 'rate_bs'];
    const missing = required.filter((key) => !body[key]);
    if (missing.length) return json({ error: `Faltan datos: ${missing.join(', ')}` }, 400);
    const giftEmail = normalizeGmailAddress(body.gift_email);
    if (!giftEmail) {
      return json({ error: 'Ingresa una dirección válida de Gmail (@gmail.com)' }, 400);
    }

    const quote = calculateQuote(body.price_usd, body.rate_bs);
    const orderCode = newOrderCode();
    const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
    const fields = {
      order_code: orderCode,
      user_id: user.id,
      steam_app_id: String(body.app_id),
      game_title: String(body.game_title).slice(0, 255),
      game_url: body.game_url ? String(body.game_url) : null,
      gift_email: giftEmail,
      price_usd: quote.price_usd,
      markup_percent: quote.fixed_fee_bs ? 0 : 15,
      fixed_fee_bs: quote.fixed_fee_bs,
      rate_bs: Number(body.rate_bs),
      total_bs: quote.total_bs,
      expires_at: expiresAt,
      payer_bank: body.payer_bank ? String(body.payer_bank).slice(0, 80) : null,
      payment_ref: body.payment_ref ? String(body.payment_ref).slice(0, 80) : null,
      payer_id_doc: body.payer_id_doc ? String(body.payer_id_doc).slice(0, 32) : null,
      payer_phone: body.payer_phone ? String(body.payer_phone).slice(0, 32) : null,
      paid_amount_bs: quote.total_bs,
    };

    const sql = getDb(context.env);
    const created = await sql`
      WITH reservation AS (
        INSERT INTO daily_gift_quota (quota_date, remaining)
        VALUES ((NOW() AT TIME ZONE 'America/Caracas')::date, 6)
        ON CONFLICT (quota_date) DO UPDATE
        SET remaining = daily_gift_quota.remaining - 1, updated_at = NOW()
        WHERE daily_gift_quota.remaining > 0
        RETURNING quota_date
      )
      INSERT INTO orders (
        order_code, user_id, steam_app_id, game_title, game_url, gift_email,
        price_usd, markup_percent, fixed_fee_bs, rate_bs, total_bs, expires_at,
        payer_bank, payment_ref, payer_id_doc, payer_phone, paid_amount_bs,
        gift_quota_date, quota_released
      )
      SELECT
        ${fields.order_code}, ${fields.user_id}, ${fields.steam_app_id}, ${fields.game_title},
        ${fields.game_url}, ${fields.gift_email}, ${fields.price_usd}, ${fields.markup_percent},
        ${fields.fixed_fee_bs}, ${fields.rate_bs}, ${fields.total_bs}, ${fields.expires_at},
        ${fields.payer_bank}, ${fields.payment_ref}, ${fields.payer_id_doc},
        ${fields.payer_phone}, ${fields.paid_amount_bs}, reservation.quota_date, FALSE
      FROM reservation
      RETURNING id, order_code, expires_at, status
    `;
    if (!created.length) {
      return json({ error: 'Se agotaron los 7 regalos disponibles para hoy (hora de Venezuela).' }, 409);
    }

    let telegramNotified = false;
    let telegramError = null;
    try {
      const telegram = await sendTelegram(context.env, fields, photo);
      telegramNotified = telegram.ok;
      telegramError = telegram.error ? `La orden se creó, pero ${telegram.error}` : null;
      if (telegram.fileId) {
        await sql`UPDATE orders SET telegram_file_id = ${telegram.fileId} WHERE order_code = ${orderCode}`;
      }
    } catch {
      telegramError = 'La orden se creó, pero no se pudo conectar con Telegram; revisa la conectividad del servidor.';
    }

    return json({
      order_created: true,
      order_code: orderCode,
      gift_email: fields.gift_email,
      expires_at: expiresAt,
      total_bs: fields.total_bs,
      telegram_notified: telegramNotified,
      telegram_error: telegramError,
    }, 201);
  } catch (error) {
    return json({ error: error.message || 'No se pudo crear la orden' }, error.status || 500);
  }
}

export async function onRequestGet(context) {
  try {
    const user = await getAuthenticatedUser(context.request, context.env);
    if (!user) return json({ error: 'Inicia sesión para consultar tus órdenes.' }, 401);

    const sql = getDb(context.env);
    const orders = await sql`
      SELECT order_code, game_title, gift_email, total_bs, expires_at, status, created_at
      FROM orders
      WHERE user_id = ${user.id}
      ORDER BY created_at DESC
      LIMIT 50
    `;
    return json({ orders });
  } catch (error) {
    return json({ error: error.message || 'No se pudieron cargar tus órdenes' }, error.status || 500);
  }
}
