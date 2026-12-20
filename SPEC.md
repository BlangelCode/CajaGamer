# SPEC.md — Especificación técnica de construcción (Steam por Pago Móvil)

## 0. Dirección visual del frontend

### Personalidad y público
Una tienda digital gamer para compradores de Venezuela: directa, confiable y enérgica, con el carácter de un pequeño comercio independiente y no el aspecto de un panel financiero ni de una plantilla genérica. La cotización y la creación de órdenes son el foco principal; seguimiento y administración conservan una jerarquía secundaria.

### Sistema visual
- **Paleta:** base azul grafito `#080D18`, superficies azul noche `#111A2B`, texto hielo `#F2F6FF` y secundarios azul grisáceo `#A9B5CB`; lima eléctrico `#C7FF4A` para acciones principales y cian `#52E0FF` para detalles. Los errores usan rojo de alto contraste con fondo oscuro. No comunicar estados solo mediante color.
- **Tipografía:** sans serif moderna y legible para navegación, formularios y datos, con titulares de fuerte jerarquía. Mantener etiquetas claras y tracking reservado para metadatos.
- **Composición:** cabecera compacta, portada a dos columnas en pantallas amplias y flujo apilado en móvil. El texto de marca y el proceso de tres pasos equilibran una tarjeta de cotización destacada. Superficies en capas, bordes definidos, sombras controladas y acentos gráficos ligeros aportan profundidad sin competir con el formulario.
- **Interacción:** navegación con estados activo/hover, foco visible, botones con respuesta breve al hover y controles con realce de foco. Respetar `prefers-reduced-motion`. Mantener estados de carga/deshabilitado y mensajes de error comprensibles.
- **Búsqueda de juegos:** el catálogo es el camino principal para encontrar un juego: búsqueda por nombre contra Steam Store, resultados con portada/precio regional y selección explícita antes de cotizar. El ingreso directo de AppID o URL sigue disponible como alternativa.
- **Pago Móvil:** la cotización muestra una cuenta regresiva real de 20 minutos; si vence, se bloquea el envío hasta cotizar de nuevo. El usuario puede volver a elegir juego; se reinician los datos de pago para no reutilizar referencia/comprobante. El banco se selecciona de un catálogo con código bancario, la cédula conserva el prefijo `V-`, y el teléfono combina uno de los prefijos móviles venezolanos con sus 7 dígitos. El monto pagado se deriva del total calculado en el servidor, no de un valor libre del navegador.
- En el checkout se muestra centrado el QR de Pago Móvil y se indica que el banco destino es Banesco; no se muestran datos bancarios de destino por separado.
- **Cupo diario:** máximo de 7 regalos por día en hora `America/Caracas`. Crear una orden reserva un cupo; cancelarla lo devuelve durante ese mismo día. El contador cambia de fecha y se reinicia a las 00:00 de Venezuela.
- **Accesibilidad y responsive:** controles etiquetados, foco por teclado perceptible y texto legible. Evitar desbordamientos de títulos y códigos largos; pasar de dos columnas a una, simplificar elementos decorativos y usar campos de una columna en móviles pequeños.

### Límites del diseño
La dirección visual no altera reglas de precios, expiración, acceso a órdenes, validación Gmail, envío de comprobantes ni autenticación administrativa. Solo la sesión verificada de `blangel.code@gmail.com` muestra Admin y autoriza sus rutas. No incluir datos sensibles en el frontend ni almacenar comprobantes en archivos públicos.

## 1. Propósito del producto
Plataforma web para que usuarios en Venezuela soliciten compras de juegos en Steam (región Venezuela, USD) pagando en bolívares mediante **Pago Móvil**, con entrega por **correo electrónico** (regalo de Steam) y una ventana de bloqueo de tasa de **20 minutos** al generar la orden.

---

## 2. Stack y arquitectura
* **Frontend + Backend serverless:** Cloudflare Pages + Cloudflare Pages Functions (`/api/...`).
* **Base de datos:** Neon (PostgreSQL serverless).
* **Comprobantes de pago:** Envío directo de la captura de pantalla a **Telegram** mediante Bot API (`sendPhoto`); en base de datos se guarda el identificador/referencia de Telegram (`telegram_photo_file_id` o mensaje), no el archivo binario.
* **Notificaciones:** Bot de Telegram para alertas de nuevas órdenes y verificación manual.
* **Acceso a la orden:** Solo una sesión verificada de Neon Auth puede crear órdenes. Cada orden pertenece al ID del usuario autenticado; la lista, el detalle, los mensajes y las reseñas se limitan a ese propietario. El código de orden no es un secreto ni sustituye la sesión.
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
   * Al procesar una orden vencida, el servidor compara la tasa congelada con la tasa vigente; si cambió, la orden se **cancela automáticamente**, se libera el cupo diario y el usuario debe crear una nueva orden. Si no se puede consultar la tasa, no se permite procesarla hasta poder validar.
5. **Entrega:** Regalo de Steam enviado al **correo electrónico** indicado por el usuario.
6. **Incidencias (pago incompleto, pago no encontrado o cambio de precio):** Habilitar chat interno ligado a la orden para acordar si envía la diferencia o solicita reembolso.
7. **Formato Gmail:** Aceptar únicamente direcciones con formato válido y dominio `gmail.com`. La validación no prueba existencia ni acceso al buzón; no enviar códigos ni recibos por correo.
8. **Sesión y propiedad:** Exigir un JWT vigente de Neon Auth para crear o consultar órdenes. Verificarlo en Pages Functions usando el JWKS y el emisor configurados; tomar `user_id` únicamente del `sub` verificado y no del cliente.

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
  user_id UUID NOT NULL REFERENCES neon_auth."user"(id) ON DELETE RESTRICT,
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

CREATE INDEX IF NOT EXISTS orders_user_id_created_at_idx ON orders(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS order_messages (
  id SERIAL PRIMARY KEY,
  order_code VARCHAR(24) NOT NULL REFERENCES orders(order_code) ON DELETE CASCADE,
  sender VARCHAR(16) NOT NULL, -- 'client' | 'admin'
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

```

Las reseñas públicas guardan el código de una orden existente, una calificación de 1 a 5 y texto de hasta 1000 caracteres. Una restricción `UNIQUE` por código impide más de una reseña por orden.

## 5. Rutas / Endpoints esperados (Pages Functions)

GET /api/search?q=portal — Busca hasta 10 juegos con precio disponible en Steam Venezuela para seleccionar en el catálogo.

GET /api/gifts — Devuelve los regalos restantes del día y la hora local del próximo reinicio. El servidor aplica el límite de 7 al crear órdenes.

GET /api/quote — Devuelve precio del juego por AppID/URL, cálculo con regla < $3 (+1000 Bs) o >= $3 (+15%) y tasa vigente.

POST /api/orders — Crea orden con expiración de 20 minutos, envía captura directamente a Telegram (sendPhoto) y notifica al admin en Telegram.

GET /api/orders — Lista las órdenes del usuario autenticado.

GET /api/orders/:code — Consulta estado y datos permitidos solo si la sesión es propietaria de la orden.

POST /api/orders/:code/messages — Envía mensaje en el chat de incidencia solo a una orden propia.

GET /api/admin/orders — Lista órdenes y mensajes; exige un JWT de Neon Auth vigente con correo verificado `blangel.code@gmail.com`.

PATCH /api/admin/orders — Mismo requisito de identidad; cambia el estado solo a `pending_payment`, `verifying`, `paid`, `delivered` o `cancelled`, o responde una incidencia con un mensaje de hasta 2000 caracteres.

GET /api/reviews — Devuelve el promedio y las últimas reseñas sin exponer códigos de orden.

POST /api/reviews — Acepta `order_code`, `rating` y `review_text`; requiere sesión propietaria de una orden y permite una sola reseña por orden.

Al cambiar el estado de una orden vencida, el servidor compara la tasa vigente con la tasa congelada antes de procesarla; si cambió, la cancela y devuelve conflicto para solicitar una orden nueva.

## 6. Orden de construcción para la IA
Configurar estructura de proyecto para Cloudflare Pages + Pages Functions y conexión a Neon.

Crear tablas en Neon y capa de acceso a datos (db).

Implementar cotizador (GET /api/quote) y regla de < $3 (+1000 Bs) vs >= $3 (+15%) + bloqueo de 20 minutos.

Implementar creación de orden (POST /api/orders), envío directo de foto a Telegram y alerta al bot.

Mostrar la confirmación de creación y permitir consultar la orden desde la cuenta autenticada.

Validar el formato `@gmail.com` al escribir y también en el servidor al crear la orden. No afirmar que la dirección existe o que se comprobó acceso al buzón.

Implementar vista de administrador simple para actualizar estados y responder incidencias.