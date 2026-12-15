# Steam por Pago Móvil (MVP)

Plataforma web para que jugadores en Venezuela puedan comprar juegos de Steam (región Venezuela, precios en USD) pagando en bolívares mediante **Pago Móvil**, recibiendo el juego como regalo de Steam directamente en su **correo electrónico** en un plazo máximo de **12 horas**.

---

## Características principales

* **Cotizador en tiempo real:** Consulta el precio del juego en Steam Venezuela (`cc=ve`) y calcula el total en bolívares según la tasa vigente.
  * Compras `< $3 USD`: tarifa fija de **1.000 Bs**.
  * Compras `>= $3 USD`: **15%** de margen sobre el precio base.
* **Bloqueo de tasa por 20 minutos:** Al generar una orden, la tasa y el monto en bolívares quedan congelados durante 20 minutos para realizar el Pago Móvil. Si expira y la tasa cambia, la orden se cancela automáticamente.
* **Verificación manual ágil:** El comprador reporta banco emisor, referencia, cédula, teléfono, monto, fecha/hora y captura del comprobante, el cual se envía directamente a **Telegram** para validación.
* **Seguimiento y chat de incidencias:** Cada orden genera un `ID de orden` y un `PIN de acceso` (enviados al correo del usuario) para consultar el estado o resolver incidencias (pago incompleto, pago no localizado o cambio de precio) mediante un chat interno.
* **Panel de administración simple:** Vista protegida para revisar órdenes, actualizar estados y responder mensajes de incidencias.

---

## Stack tecnológico

* **Frontend y Backend Serverless:** Cloudflare Pages + Cloudflare Pages Functions
* **Base de datos:** Neon (PostgreSQL serverless)
* **Notificaciones y comprobantes:** Telegram Bot API (`sendPhoto` / mensajes de alerta)
* **Correo de recibos:** Servicio de envío de correo transaccional para entregar `order_code` y `access_pin`

---

## Estructura sugerida del repositorio

```text
├── public/                 # Interfaz web estática (HTML, CSS, JS)
├── functions/              # Cloudflare Pages Functions (/api/...)
│   └── api/
│       ├── quote.js        # Cálculo de precios y tasa
│       ├── orders.js       # Creación y consulta de órdenes
│       └── admin/          # Endpoints protegidos de administración
├── SPEC.md                 # Especificación técnica y esquema SQL
├── agent.md                # Directrices y reglas del agente de desarrollo
├── memory.md               # Memoria persistente de sesión (máx. 70 líneas)
└── README.md               # Documentación general del proyecto