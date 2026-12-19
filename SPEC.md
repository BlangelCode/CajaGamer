# SPEC.md — Especificación técnica de construcción (Steam por Pago Móvil)

## 1. Propósito del producto
Plataforma web para que usuarios en Venezuela soliciten compras de juegos en Steam (región Venezuela, USD) pagando en bolívares mediante **Pago Móvil**, con entrega por **correo electrónico** (regalo de Steam) en un plazo máximo de **12 horas** (con ventana de bloqueo de tasa de **20 minutos** al generar la orden).

---

## 2. Stack y arquitectura
* **Frontend + Backend serverless:** Cloudflare Pages + Cloudflare Pages Functions (`/api/...`).
* **Base de datos:** Neon (PostgreSQL serverless).
* **Comprobantes de pago:** Envío directo de la captura de pantalla a **Telegram** mediante Bot API (`sendPhoto`); en base de datos se guarda el identificador/referencia de Telegram (`telegram_photo_file_id` o mensaje), no el archivo binario.
* **Notificaciones:** Bot de Telegram para alertas de nuevas órdenes y verificación manual.
* **Acceso a la orden:** No enviar recibos con el token y PIN por correo. Mostrar el código/token de orden y el PIN en la pantalla de confirmación, indicando al comprador que los guarde.
* **Gmail para el regalo:** El comprador debe proporcionar una dirección con formato `@gmail.com`. El cliente y el servidor validan la escritura del formato. Esto no confirma que el buzón exista, reciba mensajes o pertenezca al comprador. No se implementa OTP ni se envía correo.

---

## 3. Reglas de negocio y precios
1. **Región:** Steam Venezuela (`cc=ve`, USD).
2. **Entrada de juego:** Buscador integrado en la web como opción principal; si resulta complejo/lento en el MVP, fallback a ingresar URL o `AppID` de Steam.
3. **Cálculo en USD:**
   * Si `precio_steam_usd < 3`: `total_usd = precio_steam_usd` y `comision_bs = 1000`.
   * Si `precio_steam_usd >= 3`: `total_usd = precio_steam_usd * 1.15` (15% de ganancia).
4. **Tasa de cambio y bloqueo de 20 minutos:**
   * Usar por defecto `https://www.usdt.com.ve/api/v1/rates/current`, leyendo `data.best.buy_rate` en Bs por USDT y usando `data.binance.buy_rate`/`data.bybit.buy_rate` como respaldo si falta el valor preferido.
   * Consultar la fuente pública al cotizar; usdt.com.ve publica su caché de tasa cada 60 segundos.
   * `EXCHANGE_RATE_OVERRIDE` manual prevalece sobre la API; `EXCHANGE_RATE_API_URL` puede reemplazar el endpoint.
   * Mostrar atribución a usdt.com.ve, enlace de licencia CC-BY-4.0 y fecha `data.captured_at` cuando esté disponible.
   * Al crear la orden, se congela `tasa_bs` y `total_bs` durante **20 minutos**.
   * Si pasan más de 20 minutos sin completar/validar y la tasa cambió, la orden se **cancela automáticamente**, se actualiza la tasa vigente y el usuario debe crear una nueva orden.
5. **Entrega:** Regalo de Steam enviado al **correo electrónico** indicado por el usuario en un máximo de **12 horas**.
6. **Incidencias (pago incompleto, pago no encontrado o cambio de precio):** Habilitar chat interno ligado a la orden para acordar si envía la diferencia o solicita reembolso.
7. **Formato Gmail:** Aceptar únicamente direcciones con formato válido y dominio `gmail.com`. La validación no prueba existencia ni acceso al buzón; no enviar códigos ni recibos por correo.
8. **Token y PIN:** Después de crear una orden, mostrar `order_code` (token de orden) y `access_pin` en la pantalla de confirmación; no enviarlos como recibo por correo. El comprador es responsable de guardarlos.

---

## 4. Esquema sugerido para Neon (PostgreSQL)

```sql
CREATE TABLE IF NOT EXISTS exchange_rates (
  id SERIAL PRIMARY KEY,
  rate_bs NUMERIC(14, 4) NOT NULL,
  source VARCHAR(64) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_code VARCHAR(24) UNIQUE NOT NULL,
  access_pin VARCHAR(16) NOT NULL,
  steam_app_id VARCHAR(20),
  game_title VARCHAR(255) NOT NULL,
  game_url TEXT,
  gift_email VARCHAR(255) NOT NULL,
  price_usd NUMERIC(10, 2) NOT NULL,
  markup_percent NUMERIC(5, 2) NOT NULL DEFAULT 15.00,
  fixed_fee_bs NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  rate_bs NUMERIC(14, 4) NOT NULL,
  total_bs NUMERIC(14, 2) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  payer_bank VARCHAR(80),
  payment_ref VARCHAR(80),
  payer_id_doc VARCHAR(32),
  payer_phone VARCHAR(32),
  paid_amount_bs NUMERIC(14, 2),
  payment_datetime TIMESTAMPTZ,
  telegram_file_id TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'pending_payment',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_messages (
  id SERIAL PRIMARY KEY,
  order_code VARCHAR(24) NOT NULL REFERENCES orders(order_code) ON DELETE CASCADE,
  sender VARCHAR(16) NOT NULL, -- 'client' | 'admin'
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

```

## 5. Rutas / Endpoints esperados (Pages Functions)

GET /api/quote — Devuelve precio del juego (por búsqueda o AppID/URL), cálculo con regla < $3 (+1000 Bs) o >= $3 (+15%) y tasa vigente.

POST /api/orders — Crea orden con expiración de 20 minutos, envía captura directamente a Telegram (sendPhoto) y notifica al admin en Telegram.

GET /api/orders/:code — Consulta estado y datos permitidos usando order_code + access_pin.

POST /api/orders/:code/messages — Envía mensaje en el chat de incidencia de la orden.

GET / POST / PATCH /api/admin/orders — Listado simple, cambio de estado y respuesta en incidencias protegida por autenticación de administrador.

## 6. Orden de construcción para la IA
Configurar estructura de proyecto para Cloudflare Pages + Pages Functions y conexión a Neon.

Crear tablas en Neon y capa de acceso a datos (db).

Implementar cotizador (GET /api/quote) y regla de < $3 (+1000 Bs) vs >= $3 (+15%) + bloqueo de 20 minutos.

Implementar creación de orden (POST /api/orders), envío directo de foto a Telegram y alerta al bot.

Mostrar order_code y access_pin en pantalla tras crear la orden; no enviarlos por correo.

Validar el formato `@gmail.com` al escribir y también en el servidor al crear la orden. No afirmar que la dirección existe o que se comprobó acceso al buzón.

Implementar vista de administrador simple para actualizar estados y responder incidencias.