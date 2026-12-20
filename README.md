# CajaGamer

MVP para comprar juegos de Steam Venezuela mediante Pago Móvil.
https://cajagamer.pages.dev/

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
- `VITE_NEON_AUTH_URL`: URL pública de Neon Auth para Vite. Neon CLI la deriva de `NEON_AUTH_BASE_URL` en `.env.local`; configúrala también como variable de build de Pages para publicación automática.

El esquema actual se crea con `migrations/001_initial.sql`. Para una base que ya tuvo el esquema antiguo de códigos, `migrations/002_remove_email_otp.sql` elimina la tabla y columna obsoletas; la migración se detiene si encuentra registros pendientes, para evitar borrarlos sin confirmación.
Aplica también `migrations/004_order_reviews.sql` para habilitar las reseñas públicas, una por código de orden existente.

### Cuentas con Neon Auth

El registro e inicio de sesión usan Neon Managed Better Auth (`@neon/neon-js`), con verificación de correo mediante código OTP obligatorio. Neon CLI enlaza el proyecto y obtiene la URL de Auth:

```powershell
npm install -g neon@latest
neon init -y --project-id holy-morning-32682808 --branch production --services postgres,auth
neon deploy
```

La URL pública de Auth se guarda como `VITE_NEON_AUTH_URL` en `.env.local` para builds locales. Si Pages compila desde Git, configura esa variable no secreta en el entorno de build de Cloudflare Pages. La identidad y sesiones pertenecen al esquema administrado `neon_auth`; no guardes contraseñas en las tablas de la aplicación.

Email y contraseña requieren verificación OTP en la rama `production`. El proveedor de correo compartido sirve para desarrollo y pruebas; configura SMTP propio y revisa la lista de dominios permitidos antes de lanzar el flujo públicamente.

El registro e inicio de sesión normalizan el correo a minúsculas; Neon mantiene un índice único para evitar cuentas duplicadas. El registro pide repetir la contraseña antes de enviarla. En **Inicia sesión** está disponible **¿Olvidaste tu contraseña?**: Neon envía un enlace de recuperación que vence en una hora. La recuperación funciona con el proveedor compartido o uno SMTP personalizado.

El botón **Admin** solo aparece para una sesión verificada de `blangel.code@gmail.com`; las Pages Functions vuelven a verificar la identidad antes de permitir listar o actualizar órdenes. Si alguien intenta crear una orden sin sesión, se abre **Cuenta** y, al iniciar sesión, vuelve al checkout.

### Gmail y acceso a la orden

**Requisito de producto:** el comprador debe iniciar sesión con una cuenta Neon Auth verificada para crear y consultar órdenes. Cada orden queda asociada al ID de usuario autenticado; no se usa un PIN ni se acepta un ID de usuario enviado por el navegador. El formulario de Gmail corresponde al destinatario del regalo, no a la identidad del comprador.

El formulario y el servidor validan que la dirección tenga formato Gmail. Esto es únicamente una verificación de escritura: no confirma que la cuenta exista, que pueda recibir mensajes ni que el comprador tenga acceso. No se envían códigos ni recibos por correo.

Pages Functions validan el JWT de Neon Auth en el servidor mediante `jose`. Configura `NEON_AUTH_BASE_URL` y `NEON_AUTH_JWKS_URL` como variables no secretas tanto en `.dev.vars` local como en el entorno de Cloudflare Pages. No confíes en datos de identidad enviados en el cuerpo de una petición.

Los secretos de Cloudflare Pages se configuran en el panel o con Wrangler ya autenticado; no se guardan en archivos del repositorio. Ejecuta `npx wrangler login` en una terminal propia para iniciar sesión. No uses las credenciales expuestas anteriormente: revócalas y rótalas primero.

## Cloudflare Pages

El proyecto Pages `cajagamer` está desplegado en producción en la rama `main`: <https://cajagamer.pages.dev>. Los secretos `DATABASE_URL`, `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` están configurados en Pages. La tasa se consulta de usdt.com.ve por defecto; no requiere variable adicional.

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
- `POST /api/orders` (requiere sesión verificada; asocia la orden al usuario)
- `GET /api/orders` (lista las órdenes de la sesión autenticada)
- `GET /api/orders/:code` (requiere ser propietario autenticado)
- `POST /api/orders/:code/messages` (requiere ser propietario autenticado)
- `GET /api/reviews`
- `POST /api/reviews` (requiere ser propietario autenticado; una reseña por orden)
- `GET /api/admin/orders` (requiere JWT de la cuenta verificada `blangel.code@gmail.com`)
- `PATCH /api/admin/orders` (mismo requisito de administrador)

Las órdenes expiran a los 20 minutos. Los comprobantes no se guardan en el repositorio ni en el frontend.

El límite de regalos es de 7 por día según la fecha de `America/Caracas`. Crear una orden reserva un cupo; cancelar una orden lo devuelve solo si se cancela durante el mismo día. El contador se reinicia a las 00:00 hora de Venezuela. Aplica la migración `migrations/003_daily_gift_quota.sql` antes de desplegar esta versión.
