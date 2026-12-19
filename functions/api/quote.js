import { calculateQuote, extractAppId, getCurrentExchangeRate, json } from '../_shared.js';

export async function onRequestGet(context) {
  try {
    const { searchParams } = new URL(context.request.url);
    const appId = extractAppId(searchParams.get('app') || searchParams.get('url') || searchParams.get('appid'));
    if (!appId) return json({ error: 'Proporciona AppID o URL válida de Steam' }, 400);

    const steamUrl = `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(appId)}&cc=ve&l=spanish`;
    const steamResponse = await fetch(steamUrl);
    if (!steamResponse.ok) throw new Error('Steam no respondió');
    const steamData = await steamResponse.json();
    const app = steamData?.[appId]?.data;
    if (!steamData?.[appId]?.success || !app) return json({ error: 'Juego no encontrado en Steam Venezuela' }, 404);

    let priceUsd = app.price_overview?.final ? app.price_overview.final / 100 : null;
    if (priceUsd == null) return json({ error: 'El juego no tiene precio público disponible' }, 404);

    const parsedRate = await getCurrentExchangeRate(context.env);
    const rateBs = parsedRate.rate_bs;
    const rateSource = parsedRate.source === 'override'
      ? 'override'
      : context.env.EXCHANGE_RATE_API_SOURCE || parsedRate.source || 'api';
    let rateAttribution = null;
    if (parsedRate.attribution_url) {
      rateAttribution = {
        url: parsedRate.attribution_url,
        license: parsedRate.license,
        license_url: parsedRate.license_url,
        captured_at: parsedRate.captured_at,
      };
    }
    if (!Number.isFinite(rateBs) || rateBs <= 0) return json({ error: 'No hay una tasa vigente configurada' }, 503);

    const quote = calculateQuote(priceUsd, rateBs);
    return json({
      app_id: appId,
      game_title: app.name,
      header_image: app.header_image,
      rate_bs: Number(rateBs),
      rate_source: rateSource,
      rate_attribution: rateAttribution,
      expires_in_seconds: 1200,
      ...quote,
    });
  } catch (error) {
    return json({ error: error.message || 'Error al cotizar' }, error.status || 502);
  }
}
