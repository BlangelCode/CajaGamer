import { useState } from 'react'
import './App.css'

const initialPayment = {
  gift_email: '',
  payer_bank: '',
  payment_ref: '',
  payer_id_doc: '',
  payer_phone: '',
  paid_amount_bs: '',
}

function App() {
  const [tab, setTab] = useState('buy')
  const [gameInput, setGameInput] = useState('')
  const [quote, setQuote] = useState(null)
  const [payment, setPayment] = useState(initialPayment)
  const [proof, setProof] = useState(null)
  const [order, setOrder] = useState(null)
  const [trackCode, setTrackCode] = useState('')
  const [trackPin, setTrackPin] = useState('')
  const [tracked, setTracked] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [adminOrders, setAdminOrders] = useState([])
  const isGmailFormatValid = /^[^@\s]+@gmail\.com$/i.test(payment.gift_email.trim())

  async function loadAdmin() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/admin/orders', {
        headers: { Authorization: `Bearer ${adminPassword}` },
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo cargar')
      setAdminOrders(data.orders)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function updateAdminOrder(orderCode, status) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/admin/orders', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminPassword}`,
        },
        body: JSON.stringify({ order_code: orderCode, status }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo actualizar')
      await loadAdmin()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function getQuote(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setQuote(null)
    try {
      const response = await fetch(`/api/quote?app=${encodeURIComponent(gameInput.trim())}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo cotizar')
      setQuote(data)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function createOrder(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const form = new FormData()
      Object.entries({
        app_id: quote.app_id,
        game_title: quote.game_title,
        game_url: gameInput,
        gift_email: payment.gift_email,
        price_usd: quote.price_usd,
        rate_bs: quote.rate_bs,
        ...payment,
      }).forEach(([key, value]) => form.set(key, value))
      if (proof) form.set('proof', proof)

      const response = await fetch('/api/orders', { method: 'POST', body: form })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo crear la orden')
      setOrder(data)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function trackOrder(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(trackCode)}?pin=${encodeURIComponent(trackPin)}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo consultar')
      setTracked(data)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function sendMessage(event) {
    event.preventDefault()
    if (!message.trim()) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(trackCode)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: trackPin, message }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo enviar')
      setTracked((current) => ({
        ...current,
        messages: [...current.messages, { sender: 'client', message, created_at: new Date().toISOString() }],
      }))
      setMessage('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main>
      <header className="topbar">
        <button className="brand" onClick={() => setTab('buy')}>
          <span className="brand-mark">CG</span>
          <span>CajaGamer</span>
        </button>
        <nav>
          <button className={tab === 'buy' ? 'active' : ''} onClick={() => setTab('buy')}>Comprar</button>
          <button className={tab === 'track' ? 'active' : ''} onClick={() => setTab('track')}>Consultar</button>
          <button className={tab === 'admin' ? 'active' : ''} onClick={() => setTab('admin')}>Admin</button>
        </nav>
      </header>

      {tab === 'buy' && (
        <div className="layout">
          <section className="hero-copy">
            <p className="eyebrow">Steam · Venezuela · Pago Móvil</p>
            <h1>Tu juego, sin complicaciones.</h1>
            <p className="lead">Cotiza en bolívares y recibe el regalo directamente en tu correo.</p>
            <div className="steps">
              <span>1. Cotiza</span><span>2. Paga</span><span>3. Recibe</span>
            </div>
          </section>

          <section className="card">
            {!order ? (
              <>
                <div className="card-head">
                  <span>Orden nueva</span>
                  {quote && <strong>20:00 min</strong>}
                </div>

                {!quote ? (
                  <form onSubmit={getQuote} className="form">
                    <label>
                      AppID o URL de Steam
                      <input value={gameInput} onChange={(event) => setGameInput(event.target.value)} placeholder="730 o https://store.steampowered.com/app/730/" required />
                    </label>
                    <button className="primary" disabled={busy}>
                      {busy ? 'Consultando...' : 'Cotizar juego'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={createOrder} className="form">
                    <div className="quote">
                      <div>
                        <small>Juego</small>
                        <strong>{quote.game_title}</strong>
                      </div>
                      <div className="price">
                        <small>Total estimado</small>
                        <strong>{quote.total_bs.toLocaleString('es-VE')} Bs</strong>
                      </div>
                    </div>
                    <div className="rule">
                      Tasa bloqueada: <strong>{quote.rate_bs} Bs por USD</strong>
                      {quote.rate_attribution && (
                        <small className="rate-attribution">
                          Fuente: <a href={quote.rate_attribution.url} target="_blank" rel="noreferrer">usdt.com.ve</a>
                          {' · '}licencia <a href={quote.rate_attribution.license_url} target="_blank" rel="noreferrer">CC-BY-4.0</a>
                          {quote.rate_attribution.captured_at
                            ? ` · actualización ${new Date(quote.rate_attribution.captured_at).toLocaleString('es-VE')}`
                            : ''}
                        </small>
                      )}
                    </div>

                    <label>Correo para el regalo de Steam
                      <input
                        type="email"
                        pattern="[A-Za-z0-9._%+-]+@[Gg][Mm][Aa][Ii][Ll]\.[Cc][Oo][Mm]"
                        title="Ingresa una dirección válida terminada en @gmail.com"
                        value={payment.gift_email}
                        onChange={(event) => setPayment({ ...payment, gift_email: event.target.value })}
                        required
                      />
                      {payment.gift_email && (
                        <small className={isGmailFormatValid ? 'valid-format' : 'email-format-error'}>
                          {isGmailFormatValid
                            ? 'Formato Gmail válido; no se comprueba que el buzón exista.'
                            : 'Escribe una dirección válida terminada en @gmail.com.'}
                        </small>
                      )}
                    </label>
                    <div className="grid">
                      <label>Banco
                        <input value={payment.payer_bank} onChange={(event) => setPayment({ ...payment, payer_bank: event.target.value })} required />
                      </label>
                      <label>Referencia
                        <input value={payment.payment_ref} onChange={(event) => setPayment({ ...payment, payment_ref: event.target.value })} required />
                      </label>
                      <label>Cédula
                        <input value={payment.payer_id_doc} onChange={(event) => setPayment({ ...payment, payer_id_doc: event.target.value })} required />
                      </label>
                      <label>Teléfono
                        <input value={payment.payer_phone} onChange={(event) => setPayment({ ...payment, payer_phone: event.target.value })} required />
                      </label>
                      <label>Monto pagado (Bs)
                        <input type="number" step="0.01" value={payment.paid_amount_bs} onChange={(event) => setPayment({ ...payment, paid_amount_bs: event.target.value })} required />
                      </label>
                      <label>Comprobante
                        <input type="file" accept="image/*" onChange={(event) => setProof(event.target.files[0])} required />
                      </label>
                    </div>
                    <button className="primary" disabled={busy}>
                      {busy ? 'Enviando...' : 'Crear orden y enviar comprobante'}
                    </button>
                  </form>
                )}
              </>
            ) : (
              <div className="success">
                <span className="success-mark">✓</span>
                <p className="eyebrow">Orden creada</p>
                <h2>Código/token: {order.order_code}</h2>
                <p>PIN de verificación: <strong>{order.access_pin}</strong></p>
                <p className="save-notice">Guarda el código y el PIN ahora. No enviaremos recibo por correo.</p>
                {!order.telegram_notified && <p className="error">{order.telegram_error || 'No se confirmó el envío del comprobante al equipo.'}</p>}
                <p>Gmail para el regalo: <strong>{order.gift_email}</strong></p>
                <p className="muted">Solo validamos que esté escrito con formato Gmail; no verificamos que el buzón exista o reciba mensajes.</p>
                <button className="primary" onClick={() => { setTracked(null); setTab('track'); setTrackCode(order.order_code); setTrackPin(order.access_pin) }}>Consultar esta orden</button>
              </div>
            )}
            {error && <p className="error">{error}</p>}
          </section>
        </div>
      )}

      {tab === 'track' && (
        <section className="track-page card">
          <h1>Consultar tu orden</h1>
          {!tracked ? (
            <form onSubmit={trackOrder} className="form track-form">
              <label>Código de orden
                <input value={trackCode} onChange={(event) => setTrackCode(event.target.value)} required />
              </label>
              <label>PIN
                <input value={trackPin} onChange={(event) => setTrackPin(event.target.value)} required />
              </label>
              <button className="primary" disabled={busy}>{busy ? 'Consultando...' : 'Consultar'}</button>
            </form>
          ) : (
            <div>
              <div className="status-row">
                <div><small>Estado</small><strong>{tracked.order.status}</strong></div>
                <div><small>Total</small><strong>{Number(tracked.order.total_bs).toLocaleString('es-VE')} Bs</strong></div>
              </div>
              <p>Gmail para el regalo: <strong>{tracked.order.gift_email}</strong></p>
              <h3>Mensaje de incidencia</h3>
              <div className="messages">
                {tracked.messages.length === 0 && <p className="muted">Aún no hay mensajes.</p>}
                {tracked.messages.map((item, index) => (
                  <div className={`message ${item.sender}`} key={index}>
                    <strong>{item.sender === 'admin' ? 'Administrador' : 'Tú'}</strong>
                    <span>{item.message}</span>
                  </div>
                ))}
              </div>
              <form onSubmit={sendMessage} className="form">
                <label>Mensaje
                  <textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={2000} />
                </label>
                <button className="primary" disabled={busy}>Enviar mensaje</button>
              </form>
            </div>
          )}
          {error && <p className="error">{error}</p>}
        </section>
      )}

      {tab === 'admin' && (
        <section className="track-page card">
          <h1>Administración</h1>
          <div className="form track-form">
            <label>Contraseña administrativa
              <input type="password" value={adminPassword} onChange={(event) => setAdminPassword(event.target.value)} />
            </label>
            <button className="primary" onClick={loadAdmin} disabled={busy || !adminPassword}>
              {busy ? 'Cargando...' : 'Abrir órdenes'}
            </button>
          </div>
          <div className="admin-list">
            {adminOrders.map((item) => (
              <article className="admin-order" key={item.order_code}>
                <div>
                  <strong>{item.order_code}</strong>
                  <small>{item.game_title}</small>
                  <small>{item.status} · {Number(item.total_bs).toLocaleString('es-VE')} Bs</small>
                </div>
                <select value={item.status} onChange={(event) => updateAdminOrder(item.order_code, event.target.value)}>
                  <option value="pending_payment">Pendiente de pago</option>
                  <option value="verifying">Verificando</option>
                  <option value="paid">Pagada</option>
                  <option value="delivered">Entregada</option>
                  <option value="cancelled">Cancelada</option>
                </select>
              </article>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
        </section>
      )}
    </main>
  )
}

export default App
