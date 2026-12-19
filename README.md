# CajaGamer

MVP para comprar juegos de Steam Venezuela mediante Pago Móvil.

## Desarrollo

```powershell
npm install
npm run dev
npm test
npm run build
```

Cloudflare Pages Functions:

```powershell
npm run dev:pages
```

## Variables de entorno

Copia `.dev.vars.example` como `.dev.vars` para desarrollo local. `.dev.vars` y los archivos `.env` se excluyen de Git. No copies credenciales en el código ni en el chat; introduce localmente únicamente credenciales rotadas.

- `DATABASE_URL`: conexión PostgreSQL de Neon.
- `EXCHANGE_RATE_OVERRIDE`: tasa fija Bs/USD opcional; tiene prioridad sobre la API.
- `EXCHANGE_RATE_API_URL`: API configurable; por defecto se consulta `https://www.usdt.com.ve/api/v1/rates/current`.
- `EXCHANGE_RATE_API_SOURCE`: etiqueta opcional para una API personalizada.
- `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID`: integración de comprobantes.
- `ADMIN_PASSWORD`: contraseña usada como Bearer token en `/api/admin/orders`.

El esquema actual se crea con `migrations/001_initial.sql`. Para una base que ya tuvo el esquema antiguo de códigos, `migrations/002_remove_email_otp.sql` elimina la tabla y columna obsoletas; la migración se detiene si encuentra registros pendientes, para evitar borrarlos sin confirmación.
Aplica también `migrations/004_order_reviews.sql` para habilitar las reseñas públicas, una por código de orden existente.

### Gmail y acceso a la orden

**Requisito de producto:** el comprador debe introducir una dirección `@gmail.com`. Al crear la orden, la pantalla de confirmación muestra el código/token de orden y el PIN de acceso; el comprador debe guardarlos. No se debe enviar ese recibo por correo.

El formulario y el servidor validan que la dirección tenga formato Gmail. Esto es únicamente una verificación de escritura: no confirma que la cuenta exista, que pueda recibir mensajes ni que el comprador tenga acceso. No se envían códigos ni recibos por correo.

Los secretos de Cloudflare Pages se configuran en el panel o con Wrangler ya autenticado; no se guardan en archivos del repositorio. Ejecuta `npx wrangler login` en una terminal propia para iniciar sesión. No uses las credenciales expuestas anteriormente: revócalas y rótalas primero.

## Cloudflare Pages

El proyecto Pages `cajagamer` está desplegado en producción en la rama `main`: <https://cajagamer.pages.dev>. Los secretos `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `ADMIN_PASSWORD` están configurados en Pages. La tasa se consulta de usdt.com.ve por defecto; no requiere variable adicional.

`wrangler.toml` declara `EXCHANGE_RATE_API_URL` como variable no secreta del entorno de producción. Las credenciales y contraseñas se mantienen cifradas como Secrets de Pages; las variables locales vacías no se publican.

- Tasa: se usa usdt.com.ve por defecto; `EXCHANGE_RATE_OVERRIDE` permite fijar una tasa manual y `EXCHANGE_RATE_API_URL` permite sustituir la API.

Por defecto se usa `data.best.buy_rate` de usdt.com.ve (USDT/Bs); como respaldo dentro de esa respuesta se leen `data.binance.buy_rate` y `data.bybit.buy_rate`. La app muestra la fuente, fecha de captura y atribución con enlace a usdt.com.ve bajo licencia CC-BY-4.0. Una tasa configurada manualmente prevalece sobre la fuente remota y no muestra atribución del proveedor.

No copies valores de `.dev.vars` a Cloudflare sin autorización explícita. `.dev.vars` solo configura el desarrollo local.

Para publicar cambios futuros, ejecuta desde la raíz:

```powershell
npm run build
npx wrangler pages deploy dist --project-name cajagamer --branch main
```

`.dev.vars` solo configura el desarrollo local y no se sube automáticamente. No incluyas secretos en comandos versionados ni en Git.

## API

- `GET /api/search?q=portal` (busca juegos con precio en Steam Venezuela)
- `GET /api/gifts` (consulta cupos diarios de regalos, hora Venezuela)
- `GET /api/quote?app=730`
- `POST /api/orders` (muestra token/PIN en pantalla; no envía recibo por correo)
- `GET /api/orders/:code?pin=...`
- `POST /api/orders/:code/messages`
- `GET /api/reviews`
- `POST /api/reviews` (código de orden existente, una reseña por orden)
- `GET /api/admin/orders`
- `PATCH /api/admin/orders`

Las órdenes expiran a los 20 minutos. Una vez confirmado el Pago Móvil, el plazo máximo de entrega del juego es de 10 horas. Los comprobantes no se guardan en el repositorio ni en el frontend.

El límite de regalos es de 7 por día según la fecha de `America/Caracas`. Crear una orden reserva un cupo; cancelar una orden lo devuelve solo si se cancela durante el mismo día. El contador se reinicia a las 00:00 hora de Venezuela. Aplica la migración `migrations/003_daily_gift_quota.sql` antes de desplegar esta versión.
