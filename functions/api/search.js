import { json } from '../_shared.js';

const STEAM_SEARCH_URL = 'https://store.steampowered.com/api/storesearch/';

export async function onRequestGet(context) {
  const searchParams = new URL(context.request.url).searchParams;
  const query = String(searchParams.get('q') || '').trim();
  if (query.length < 2) return json({ error: 'Escribe al menos 2 caracteres para buscar' }, 400);
  if (query.length > 80) return json({ error: 'La búsqueda no puede superar 80 caracteres' }, 400);

  try {
    const url = new URL(STEAM_SEARCH_URL);
    url.searchParams.set('term', query);
    url.searchParams.set('l', 'spanish');
    url.searchParams.set('cc', 've');

    const response = await fetch(url);
    if (!response.ok) return json({ error: 'Steam Store no está disponible. Intenta de nuevo en unos segundos' }, 502);

    const data = await response.json();
    const items = (Array.isArray(data.items) ? data.items : [])
      .filter((item) => {
        const priceCents = Number(item?.price?.final);
        return item?.type === 'app'
          && /^\d+$/.test(String(item.id))
          && typeof item.name === 'string'
          && item.name.length > 0
          && Number.isFinite(priceCents)
          && priceCents > 0;
      })
      .slice(0, 10)
      .map((item) => {
        const currency = String(item.price.currency || 'USD').toUpperCase();
        const currencyCode = /^[A-Z]{3}$/.test(currency) ? currency : 'USD';
        const price = new Intl.NumberFormat('es-VE', {
          style: 'currency',
          currency: currencyCode,
        }).format(Number(item.price.final) / 100);

        return {
          id: String(item.id),
          name: item.name,
          image_url: typeof item.tiny_image === 'string' ? item.tiny_image : '',
          price_label: price,
        };
      });

    return json({ items });
  } catch {
    return json({ error: 'No se pudo completar la búsqueda en Steam. Intenta de nuevo' }, 502);
  }
}
