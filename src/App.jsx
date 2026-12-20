import { useCallback, useEffect, useRef, useState } from 'react'
import AccountPanel from './AccountPanel'
import { authClient, getAuthorizationHeaders } from './auth'
import './App.css'

const ADMIN_EMAIL = 'blangel.code@gmail.com'

function isAdminAccount(user) {
  return user?.emailVerified === true
    && String(user.email || '').trim().toLowerCase() === ADMIN_EMAIL
}

const PAYMENT_BANKS = [
  { code: '0102', name: 'Banco de Venezuela' },
  { code: '0104', name: 'Banco Venezolano de Crédito' },
  { code: '0105', name: 'Mercantil' },
  { code: '0108', name: 'BBVA Provincial' },
  { code: '0114', name: 'Bancaribe' },
  { code: '0115', name: 'Banco Exterior' },
  { code: '0128', name: 'Banco Caroní' },
  { code: '0134', name: 'Banesco' },
  { code: '0137', name: 'Banco Sofitasa' },
  { code: '0138', name: 'Banco Plaza' },
  { code: '0146', name: 'Bangente' },
  { code: '0149', name: 'Banco del Pueblo Soberano' },
  { code: '0151', name: 'Banco Fondo Común' },
  { code: '0156', name: '100% Banco' },
  { code: '0157', name: 'Del Sur' },
  { code: '0163', name: 'Banco del Tesoro' },
  { code: '0166', name: 'Banco Agrícola de Venezuela' },
  { code: '0168', name: 'Bancrecer' },
  { code: '0169', name: 'Mi Banco' },
  { code: '0171', name: 'Banco Activo' },
  { code: '0172', name: 'Bancamiga' },
  { code: '0173', name: 'Banco Internacional de Desarrollo' },
  { code: '0174', name: 'Banplus' },
  { code: '0175', name: 'Banco Digital de los Trabajadores' },
  { code: '0177', name: 'Bancofanb' },
  { code: '0191', name: 'Banco Nacional de Crédito (BNC)' },
]

const MOBILE_PREFIXES = ['0412', '0414', '0416', '0424', '0426']

const initialPayment = {
  gift_email: '',
  payer_bank: '',
  payment_ref: '',
  payer_id_doc: 'V-',
  payer_phone: '',
}

function formatCountdown(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const remainingSeconds = (seconds % 60).toString().padStart(2, '0')
  return `${minutes}:${remainingSeconds}`
}

function App() {
  const [tab, setTab] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('auth') === 'reset-password' || params.has('token') || params.get('error') === 'INVALID_TOKEN'
      ? 'account'
      : 'buy'
  })
  const [gameInput, setGameInput] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchPerformed, setSearchPerformed] = useState(false)
  const [selectedGame, setSelectedGame] = useState(null)
  const [quote, setQuote] = useState(null)
  const [payment, setPayment] = useState(initialPayment)
  const [showPaymentDetails, setShowPaymentDetails] = useState(false)
  const [phonePrefix, setPhonePrefix] = useState('0412')
  const [proof, setProof] = useState(null)
  const [order, setOrder] = useState(null)
  const [countdownEndsAt, setCountdownEndsAt] = useState(null)
  const [clockNow, setClockNow] = useState(0)
  const [customerOrders, setCustomerOrders] = useState([])
  const [tracked, setTracked] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [accountUser, setAccountUser] = useState(null)
  const [accountPrompt, setAccountPrompt] = useState('')
  const purchaseRedirectRef = useRef(false)
  const [adminOrders, setAdminOrders] = useState([])
  const [adminMessageDrafts, setAdminMessageDrafts] = useState({})
  const [giftQuota, setGiftQuota] = useState(null)
  const [giftQuotaError, setGiftQuotaError] = useState('')
  const [reviews, setReviews] = useState([])
  const [reviewSummary, setReviewSummary] = useState({ average_rating: 0, total_reviews: 0 })
  const [reviewOrderCode, setReviewOrderCode] = useState('')
  const [reviewRating, setReviewRating] = useState(0)
  const [reviewText, setReviewText] = useState('')
  const [reviewError, setReviewError] = useState('')
  const [reviewSuccess, setReviewSuccess] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)
  const isAdminUser = isAdminAccount(accountUser)
  const isGmailFormatValid = /^[^@\s]+@gmail\.com$/i.test(payment.gift_email.trim())

  const handleAccountUserChange = useCallback((user) => {
    setAccountUser(user)
    if (user && purchaseRedirectRef.current) {
      purchaseRedirectRef.current = false
      setAccountPrompt('')
      setTab('buy')
    }
    if (!isAdminAccount(user)) {
      setTab((currentTab) => (currentTab === 'admin' ? 'account' : currentTab))
    }
  }, [])

  useEffect(() => {
    let active = true
    async function restoreAccount() {
      if (!authClient) return
      try {
        const result = await authClient.getSession()
        if (result.error) throw result.error
        if (active) setAccountUser(result.data?.user || null)
      } catch {
        if (active) setAccountUser(null)
      }
    }
    restoreAccount()
    return () => { active = false }
  }, [])

  async function refreshGiftQuota() {
    try {
      const response = await fetch('/api/gifts', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo consultar la disponibilidad')
      setGiftQuota(data)
      setGiftQuotaError('')
    } catch (requestError) {
      setGiftQuotaError(requestError.message)
    }
  }

  async function refreshReviews() {
    try {
      const response = await fetch('/api/reviews', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudieron cargar las reseñas')
      setReviews(data.reviews)
      setReviewSummary({
        average_rating: data.average_rating,
        total_reviews: data.total_reviews,
      })
    } catch (requestError) {
      setReviewError(requestError.message)
    }
  }

  useEffect(() => {
    const initialLoadId = window.setTimeout(() => { refreshGiftQuota() }, 0)
    const intervalId = window.setInterval(refreshGiftQuota, 30_000)
    return () => {
      window.clearTimeout(initialLoadId)
      window.clearInterval(intervalId)
    }
  }, [])

  useEffect(() => {
    const initialLoadId = window.setTimeout(() => { refreshReviews() }, 0)
    return () => window.clearTimeout(initialLoadId)
  }, [])

  useEffect(() => {
    if (!countdownEndsAt) return undefined
    const intervalId = window.setInterval(() => {
      const now = Date.now()
      setClockNow(now)
      if (now >= countdownEndsAt) window.clearInterval(intervalId)
    }, 1000)
    return () => window.clearInterval(intervalId)
  }, [countdownEndsAt])

  const secondsRemaining = countdownEndsAt
    ? Math.max(0, Math.ceil((countdownEndsAt - clockNow) / 1000))
    : 0

  async function loadAdmin() {
    setBusy(true)
    setError('')
    try {
      const headers = await getAuthorizationHeaders()
      if (!headers) {
        setAccountUser(null)
        setAccountPrompt('Inicia sesión con tu cuenta de administración para continuar.')
        setTab('account')
        return
      }
      const response = await fetch('/api/admin/orders', {
        headers,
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
      const headers = await getAuthorizationHeaders()
      if (!headers) throw new Error('Tu sesión expiró. Inicia sesión de nuevo para administrar órdenes.')
      const response = await fetch('/api/admin/orders', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({ order_code: orderCode, status }),
      })
      const data = await response.json()
      if (!response.ok) {
        if (data.status === 'cancelled') {
          await Promise.all([loadAdmin(), refreshGiftQuota()])
        }
        throw new Error(data.error || 'No se pudo actualizar')
      }
      await refreshGiftQuota()
      await loadAdmin()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function sendAdminMessage(event, orderCode) {
    event.preventDefault()
    const text = (adminMessageDrafts[orderCode] || '').trim()
    if (!text) return
    setBusy(true)
    setError('')
    try {
      const headers = await getAuthorizationHeaders()
      if (!headers) throw new Error('Tu sesión expiró. Inicia sesión de nuevo para administrar órdenes.')
      const response = await fetch('/api/admin/orders', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({ order_code: orderCode, message: text }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo enviar la respuesta')
      setAdminMessageDrafts((drafts) => ({ ...drafts, [orderCode]: '' }))
      await loadAdmin()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function getQuote(event, app = gameInput) {
    event?.preventDefault()
    const appId = String(app).trim()
    if (!appId) return
    setBusy(true)
    setError('')
    setQuote(null)
    setCountdownEndsAt(null)
    try {
      const response = await fetch(`/api/quote?app=${encodeURIComponent(appId)}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo cotizar')
      setQuote(data)
      setGameInput(String(data.app_id))
      setSelectedGame({ id: String(data.app_id), name: data.game_title })
      const quoteCreatedAt = Date.now()
      setClockNow(quoteCreatedAt)
      setCountdownEndsAt(quoteCreatedAt + (Number(data.expires_in_seconds) || 1200) * 1000)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  function returnToGameSelection() {
    setQuote(null)
    setCountdownEndsAt(null)
    setSelectedGame(null)
    setGameInput('')
    setPayment({ ...initialPayment })
    setPhonePrefix('0412')
    setProof(null)
    setError('')
    setClockNow(Date.now())
  }

  async function searchGames(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setSearchResults([])
    setSelectedGame(null)
    setSearchPerformed(false)
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(searchTerm.trim())}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo buscar en Steam')
      setSearchResults(data.items)
      setSearchPerformed(true)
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
        payer_phone: `${phonePrefix}${payment.payer_phone}`,
      }).forEach(([key, value]) => form.set(key, value))
      if (proof) form.set('proof', proof)

      const headers = await getAuthorizationHeaders()
      if (!headers) {
        setAccountUser(null)
        purchaseRedirectRef.current = true
        setAccountPrompt('Inicia sesión o crea una cuenta para comprar. Al terminar, volverás a tu compra.')
        setTab('account')
        return
      }
      const response = await fetch('/api/orders', { method: 'POST', headers, body: form })
      const data = await response.json()
      if (!response.ok) {
        await refreshGiftQuota()
        throw new Error(data.error || 'No se pudo crear la orden')
      }
      setOrder(data)
      await refreshGiftQuota()
      setClockNow(Date.now())
      setCountdownEndsAt(Date.parse(data.expires_at))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function loadCustomerOrders() {
    setBusy(true)
    setError('')
    try {
      const headers = await getAuthorizationHeaders()
      if (!headers) {
        setCustomerOrders([])
        setTracked(null)
        setError('Inicia sesión en Cuenta para consultar tus órdenes.')
        return
      }
      const response = await fetch('/api/orders', { headers })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudieron cargar tus órdenes')
      setCustomerOrders(data.orders)
      setTracked(null)
      await refreshGiftQuota()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function openOrder(orderCode) {
    setBusy(true)
    setError('')
    try {
      const headers = await getAuthorizationHeaders()
      if (!headers) throw new Error('Inicia sesión en Cuenta para consultar tus órdenes.')
      const response = await fetch(`/api/orders/${encodeURIComponent(orderCode)}`, { headers })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo consultar')
      setTracked(data)
      await refreshGiftQuota()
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
      const headers = await getAuthorizationHeaders()
      if (!headers) throw new Error('Inicia sesión en Cuenta para enviar mensajes.')
      const response = await fetch(`/api/orders/${encodeURIComponent(tracked.order.order_code)}/messages`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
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

  async function submitReview(event) {
    event.preventDefault()
    setReviewBusy(true)
    setReviewError('')
    setReviewSuccess('')
    try {
      const headers = await getAuthorizationHeaders()
      if (!headers) throw new Error('Inicia sesión con la cuenta propietaria de la orden para publicar una reseña.')
      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_code: reviewOrderCode,
          rating: reviewRating,
          review_text: reviewText,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo guardar la reseña')
      setReviewOrderCode('')
      setReviewRating(0)
      setReviewText('')
      setReviewSuccess('Gracias por compartir tu opinión.')
      await refreshReviews()
    } catch (requestError) {
      setReviewError(requestError.message)
    } finally {
      setReviewBusy(false)
    }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Saltar al contenido</a>
      <header className="topbar">
        <button className="brand" onClick={() => setTab('buy')}>
          <span className="brand-mark">CG</span>
          <span>CajaGamer</span>
        </button>
        <nav aria-label="Navegación principal">
          <button className={tab === 'buy' ? 'active' : ''} aria-pressed={tab === 'buy'} onClick={() => setTab('buy')}>Comprar</button>
          <button className={tab === 'track' ? 'active' : ''} aria-pressed={tab === 'track'} onClick={() => { setTab('track'); loadCustomerOrders() }}>Consultar</button>
          <button className={tab === 'account' ? 'active' : ''} aria-pressed={tab === 'account'} onClick={() => setTab('account')}>Cuenta</button>
          {isAdminUser && (
            <button className={tab === 'admin' ? 'active' : ''} aria-pressed={tab === 'admin'} onClick={() => setTab('admin')}>Admin</button>
          )}
        </nav>
      </header>

      <main id="main-content" tabIndex="-1">
      {tab === 'buy' && (
        <>
        <div className="layout">
          <section className="hero-copy">
            <p className="eyebrow"><span className="live-dot" /> Steam · Venezuela · Pago Móvil</p>
            <h1>El próximo juego <span>es tuyo.</span></h1>
            <p className="lead">Encuentra tu próxima aventura. Nosotros hacemos fácil pagarla en bolívares y recibirla por regalo de Steam.</p>
            <div className={`daily-quota${giftQuota?.remaining === 0 ? ' exhausted' : ''}`} role="status" aria-live="polite">
              <span>Regalos disponibles hoy</span>
              <strong>{giftQuotaError ? 'No disponible' : giftQuota ? `${giftQuota.remaining} de ${giftQuota.limit}` : 'Consultando…'}</strong>
              <small>{giftQuotaError ? 'No se pudo actualizar la disponibilidad.' : 'Se reinicia a las 00:00, hora de Venezuela.'}</small>
            </div>
            <p className="independent-note">CajaGamer es un servicio independiente; no está afiliado ni respaldado por Valve Corporation o Steam.</p>
            <div className="steps">
              <span><b>01</b> Cotiza</span><span><b>02</b> Paga</span><span><b>03</b> Recibe</span>
            </div>
            <div className="hero-stamp" aria-hidden="true">
              <span className="stamp-label">TU PRÓXIMA PARTIDA</span>
              <strong>GAME<br />ON<span>↗</span></strong>
              <span className="stamp-footer">STEAM GIFT · VE</span>
              <span className="stamp-seal">CG</span>
            </div>
          </section>

          <section className="card">
            {!order ? (
              <>
                <div className="card-head">
                  <span>{quote ? 'Cotización' : 'Encuentra tu juego'}</span>
                  {!quote && <strong>STEAM · VE</strong>}
                </div>

                {!quote ? (
                  <>
                    <form onSubmit={searchGames} className="form catalog-search">
                      <label htmlFor="game-search">Busca por nombre en la tienda de Steam</label>
                      <div className="search-control">
                        <input
                          id="game-search"
                          name="game-search"
                          type="search"
                          autoComplete="off"
                          value={searchTerm}
                          onChange={(event) => setSearchTerm(event.target.value)}
                          placeholder="Ej.: Cyberpunk 2077…"
                          minLength={2}
                          maxLength={80}
                          required
                        />
                        <button className="search-button" disabled={busy}>
                          {busy ? 'Buscando…' : 'Buscar'}
                        </button>
                      </div>
                    </form>

                    {searchResults.length > 0 && (
                      <div className="game-results" role="group" aria-label="Resultados de búsqueda" aria-live="polite" aria-busy={busy}>
                        {searchResults.map((game) => (
                          <button
                            className={`game-result${selectedGame?.id === game.id ? ' selected' : ''}`}
                            type="button"
                            key={game.id}
                            aria-pressed={selectedGame?.id === game.id}
                            onClick={() => { setSelectedGame(game); setError('') }}
                          >
                            {game.image_url
                              ? <img src={game.image_url} width="120" height="45" loading="lazy" alt="" />
                              : <span className="game-result-placeholder" aria-hidden="true" />}
                            <span className="game-result-name">{game.name}</span>
                            <span className="game-result-price">{game.price_label}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {searchPerformed && searchResults.length === 0 && (
                      <p className="search-empty" role="status">No encontramos juegos con precio disponible en Steam Venezuela. Prueba otro nombre o usa el AppID.</p>
                    )}

                    {selectedGame && (
                      <div className="selected-game" aria-live="polite">
                        <div>
                          <small>Juego seleccionado</small>
                          <strong>{selectedGame.name}</strong>
                        </div>
                        <button className="primary" type="button" disabled={busy} onClick={() => getQuote(null, selectedGame.id)}>
                          {busy ? 'Cotizando…' : 'Ver precio en Bs'}
                        </button>
                      </div>
                    )}

                    <details className="manual-search">
                      <summary>¿No aparece? Buscar con AppID o enlace</summary>
                      <form onSubmit={getQuote} className="form">
                        <label htmlFor="steam-app-id">AppID o URL de Steam
                          <input
                            id="steam-app-id"
                            name="steam-app"
                            autoComplete="off"
                            value={gameInput}
                            onChange={(event) => setGameInput(event.target.value)}
                            placeholder="730 o enlace de Steam…"
                            required
                          />
                        </label>
                        <button className="primary" disabled={busy}>
                          {busy ? 'Cotizando…' : 'Cotizar AppID'}
                        </button>
                      </form>
                    </details>
                  </>
                ) : (
                  <form onSubmit={createOrder} className="form">
                    <div className="checkout-top">
                      <button className="back-button" type="button" onClick={returnToGameSelection}>← Elegir otro juego</button>
                      <strong className={secondsRemaining < 60 ? 'timer-warning' : ''} role="timer" aria-label="Tiempo restante para pagar">
                        {formatCountdown(secondsRemaining)}
                      </strong>
                    </div>
                    <div className="payment-instructions">
                      <div className="rule payment-method">Método de pago: <strong>Pago Móvil</strong></div>
                      <button
                        className="payment-details-toggle"
                        type="button"
                        aria-expanded={showPaymentDetails}
                        aria-controls="mobile-payment-details"
                        onClick={() => setShowPaymentDetails(!showPaymentDetails)}
                      >
                        {showPaymentDetails ? 'Ocultar datos de Pago Móvil' : 'Ver datos de Pago Móvil'}
                      </button>
                      <div
                        className="payment-details"
                        id="mobile-payment-details"
                        role="region"
                        aria-label="Datos para realizar el Pago Móvil"
                        hidden={!showPaymentDetails}
                      >
                        <dl>
                          <div><dt>Cédula</dt><dd>V-12922727</dd></div>
                          <div><dt>Banco</dt><dd>Banco de Banesco</dd></div>
                          <div><dt>Teléfono</dt><dd>04124155553</dd></div>
                        </dl>
                      </div>
                    </div>
                    {giftQuota?.remaining === 0 && (
                      <p className="timer-expired" role="alert">Se agotaron los 7 regalos disponibles para hoy. La disponibilidad se reinicia a las 00:00, hora de Venezuela.</p>
                    )}
                    {secondsRemaining === 0 && (
                      <p className="timer-expired" role="alert">La cotización venció. Vuelve a elegir el juego para obtener un nuevo precio y plazo.</p>
                    )}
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
                        name="gift_email"
                        autoComplete="email"
                        spellCheck={false}
                        pattern="[A-Za-z0-9._%+\x2d]+@[Gg][Mm][Aa][Ii][Ll]\.[Cc][Oo][Mm]"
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
                      <label>Banco emisor
                        <select
                          name="payer_bank"
                          autoComplete="off"
                          value={payment.payer_bank}
                          onChange={(event) => setPayment({ ...payment, payer_bank: event.target.value })}
                          required
                        >
                          <option value="" disabled>Selecciona tu banco…</option>
                          {PAYMENT_BANKS.map((bank) => (
                            <option key={bank.code} value={`${bank.code} - ${bank.name}`}>
                              {bank.code} · {bank.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>Referencia
                        <input name="payment_ref" autoComplete="off" value={payment.payment_ref} onChange={(event) => setPayment({ ...payment, payment_ref: event.target.value })} required />
                      </label>
                      <label>Cédula
                        <input
                          name="payer_id_doc"
                          autoComplete="off"
                          inputMode="numeric"
                          maxLength={12}
                          pattern="V-[0-9]{5,10}"
                          title="Ingresa la cédula venezolana después del prefijo V-"
                          value={payment.payer_id_doc}
                          onChange={(event) => {
                            const digits = event.target.value.replace(/^[Vv]-?/, '').replace(/\D/g, '')
                            setPayment({ ...payment, payer_id_doc: `V-${digits}` })
                          }}
                          required
                        />
                      </label>
                      <label className="phone-label">Teléfono móvil
                        <span className="phone-control">
                          <select
                            name="phone_prefix"
                            aria-label="Prefijo de teléfono venezolano"
                            value={phonePrefix}
                            onChange={(event) => setPhonePrefix(event.target.value)}
                          >
                            {MOBILE_PREFIXES.map((prefix) => <option key={prefix} value={prefix}>{prefix}</option>)}
                          </select>
                          <input
                            type="tel"
                            name="payer_phone_number"
                            autoComplete="tel-national"
                            inputMode="numeric"
                            pattern="[0-9]{7}"
                            maxLength={7}
                            placeholder="1234567"
                            value={payment.payer_phone}
                            onChange={(event) => setPayment({ ...payment, payer_phone: event.target.value.replace(/\D/g, '').slice(0, 7) })}
                            required
                          />
                        </span>
                      </label>
                      <label>Comprobante
                        <input type="file" name="proof" accept="image/*" onChange={(event) => setProof(event.target.files[0])} required />
                      </label>
                    </div>
                    <button className="primary" disabled={busy || secondsRemaining === 0 || giftQuota?.remaining === 0}>
                      {busy ? 'Enviando…' : 'Crear orden y enviar comprobante'}
                    </button>
                  </form>
                )}
              </>
            ) : (
              <div className="success">
                <span className="success-mark">✓</span>
                <p className="eyebrow">Orden creada</p>
                <h2>Orden {order.order_code}</h2>
                <p>La orden quedó vinculada a tu cuenta.</p>
                <p className="order-countdown" role="timer" aria-label="Tiempo restante para completar el pago móvil">
                  {secondsRemaining > 0
                    ? <>Tiempo para completar el Pago Móvil: <strong>{formatCountdown(secondsRemaining)}</strong></>
                    : 'El plazo de pago de esta orden venció.'}
                </p>
                <p className="save-notice">Consulta el estado y los mensajes desde “Consultar” al iniciar sesión.</p>
                {!order.telegram_notified && <p className="error">{order.telegram_error || 'No se confirmó el envío del comprobante al equipo.'}</p>}
                <p>Gmail para el regalo: <strong>{order.gift_email}</strong></p>
                <p className="muted">Solo validamos que esté escrito con formato Gmail; no verificamos que el buzón exista o reciba mensajes.</p>
                <button className="primary" onClick={() => { setTab('track'); loadCustomerOrders() }}>Ver mis órdenes</button>
              </div>
            )}
            {error && <p className="error" role="alert" aria-live="polite">{error}</p>}
          </section>
        </div>
        <section className="reviews-section" aria-labelledby="reviews-title">
          <div className="reviews-heading">
            <div>
              <p className="eyebrow">Después de tu partida</p>
              <h2 id="reviews-title">Opiniones de la comunidad</h2>
              <p>¿Ya compraste con CajaGamer? Comparte cómo te fue.</p>
            </div>
            <div className="review-average" aria-label={`${reviewSummary.average_rating} de 5 estrellas, ${reviewSummary.total_reviews} reseñas`}>
              <strong>{reviewSummary.average_rating.toFixed(1)}</strong>
              <span className="review-stars" aria-hidden="true">★★★★★</span>
              <small>{reviewSummary.total_reviews} {reviewSummary.total_reviews === 1 ? 'opinión' : 'opiniones'}</small>
            </div>
          </div>

          <div className="reviews-content">
            <form className="review-form" onSubmit={submitReview}>
              <h3>Deja tu opinión</h3>
              <p>Inicia sesión con la cuenta propietaria de la orden. Solo se permite una reseña por orden.</p>
              <label htmlFor="review-order-code">Código de orden
                <input
                  id="review-order-code"
                  name="review-order-code"
                  autoComplete="off"
                  spellCheck={false}
                  value={reviewOrderCode}
                  onChange={(event) => {
                    setReviewOrderCode(event.target.value)
                    setReviewError('')
                    setReviewSuccess('')
                  }}
                  placeholder="CG-XXXXXXXXXXXX"
                  required
                />
              </label>
              <fieldset className="review-rating">
                <legend>Tu calificación</legend>
                {[1, 2, 3, 4, 5].map((rating) => (
                  <label
                    className={rating <= reviewRating ? 'review-star-option selected' : 'review-star-option'}
                    key={rating}
                    title={`${rating} ${rating === 1 ? 'estrella' : 'estrellas'}`}
                  >
                    <input
                      type="radio"
                      name="review-rating"
                      value={rating}
                      checked={reviewRating === rating}
                      onChange={() => {
                        setReviewRating(rating)
                        setReviewError('')
                        setReviewSuccess('')
                      }}
                      required
                    />
                    <span aria-hidden="true">★</span>
                  </label>
                ))}
              </fieldset>
              <label htmlFor="review-text">Tu opinión
                <textarea
                  id="review-text"
                  name="review-text"
                  value={reviewText}
                  onChange={(event) => {
                    setReviewText(event.target.value)
                    setReviewError('')
                    setReviewSuccess('')
                  }}
                  maxLength={1000}
                  rows={4}
                  required
                />
              </label>
              {reviewError && <p className="error" role="alert">{reviewError}</p>}
              {reviewSuccess && <p className="review-success" role="status">{reviewSuccess}</p>}
              <button className="primary" type="submit" disabled={reviewBusy || reviewRating === 0}>
                {reviewBusy ? 'Guardando…' : 'Publicar reseña'}
              </button>
            </form>

            <div className="review-list" aria-live="polite">
              {reviews.length === 0 ? (
                <p className="review-empty">{reviewError ? 'No se pudieron mostrar las opiniones.' : 'Todavía no hay opiniones. La tuya puede ser la primera.'}</p>
              ) : reviews.map((review, index) => (
                <article className="review-card" key={`${review.created_at}-${index}`}>
                  <div className="review-card-top">
                    <span className="review-stars" aria-label={`${review.rating} de 5 estrellas`}>
                      {'★'.repeat(review.rating)}<span>{'★'.repeat(5 - review.rating)}</span>
                    </span>
                    <time dateTime={review.created_at}>
                      {new Date(review.created_at).toLocaleDateString('es-VE')}
                    </time>
                  </div>
                  <p>{review.review_text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <footer className="contact-footer">
          <p className="eyebrow">¿Te ayudamos?</p>
          <p>Para cualquier duda, escríbeme a <a href="mailto:blangel.code@gmail.com">blangel.code@gmail.com</a>.</p>
        </footer>
        </>
      )}

      {tab === 'track' && (
        <section className="track-page card">
          <p className="eyebrow">Seguimiento</p>
          <h1>Mis órdenes</h1>
          {!tracked ? (
            <div className="customer-orders">
              <button className="secondary-button" type="button" onClick={loadCustomerOrders} disabled={busy}>
                {busy ? 'Cargando…' : 'Actualizar órdenes'}
              </button>
              {error && <p className="error" role="alert">{error}</p>}
              {error.includes('Inicia sesión') && (
                <button className="primary" type="button" onClick={() => setTab('account')}>Ir a Cuenta</button>
              )}
              {customerOrders.length === 0 && !error && <p className="muted">No hay órdenes en tu cuenta.</p>}
              {customerOrders.map((item) => (
                <button
                  className="customer-order"
                  type="button"
                  key={item.order_code}
                  onClick={() => openOrder(item.order_code)}
                >
                  <span><strong>{item.game_title}</strong><small>{item.order_code} · {new Date(item.created_at).toLocaleDateString('es-VE')}</small></span>
                  <span><strong>{Number(item.total_bs).toLocaleString('es-VE')} Bs</strong><small>{item.status}</small></span>
                </button>
              ))}
            </div>
          ) : (
            <div>
              <button className="secondary-button" type="button" onClick={() => setTracked(null)}>Volver a mis órdenes</button>
              <h2>{tracked.order.game_title}</h2>
              <div className="status-row">
                <div><small>Estado</small><strong>{tracked.order.status}</strong></div>
                <div><small>Total</small><strong>{Number(tracked.order.total_bs).toLocaleString('es-VE')} Bs</strong></div>
              </div>
              <p>Gmail para el regalo: <strong>{tracked.order.gift_email}</strong></p>
              <h2 className="section-title">Mensaje de incidencia</h2>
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
                  <textarea name="message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={2000} />
                </label>
                <button className="primary" disabled={busy}>Enviar mensaje</button>
              </form>
            </div>
          )}
          {error && tracked && <p className="error" role="alert" aria-live="polite">{error}</p>}
        </section>
      )}

      {tab === 'account' && (
        <AccountPanel
          onUserChange={handleAccountUserChange}
          prompt={accountPrompt}
        />
      )}

      {tab === 'admin' && isAdminUser && (
        <section className="track-page card">
          <p className="eyebrow">Panel interno</p>
          <h1>Administración</h1>
          <p className="account-description">Sesión autorizada para {accountUser.email}.</p>
          <button className="primary" onClick={loadAdmin} disabled={busy}>
            {busy ? 'Cargando…' : 'Actualizar órdenes'}
          </button>
          <div className="admin-list">
            {adminOrders.map((item) => (
              <article className="admin-order" key={item.order_code}>
                <div className="admin-order-details">
                  <strong>{item.order_code}</strong>
                  <small>{item.game_title}</small>
                  <small>{item.status} · {Number(item.total_bs).toLocaleString('es-VE')} Bs</small>
                  {item.messages?.length > 0 && (
                    <div className="messages admin-messages" aria-label="Mensajes de la orden">
                      {item.messages.map((entry, index) => (
                        <div className={`message ${entry.sender}`} key={`${entry.created_at}-${index}`}>
                          <strong>{entry.sender === 'admin' ? 'Administrador' : 'Cliente'}</strong>
                          <span>{entry.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <form className="admin-reply" onSubmit={(event) => sendAdminMessage(event, item.order_code)}>
                    <label htmlFor={`admin-message-${item.order_code}`}>Responder en la incidencia
                      <textarea
                        id={`admin-message-${item.order_code}`}
                        value={adminMessageDrafts[item.order_code] || ''}
                        onChange={(event) => setAdminMessageDrafts({
                          ...adminMessageDrafts,
                          [item.order_code]: event.target.value,
                        })}
                        maxLength={2000}
                        rows={3}
                        required
                      />
                    </label>
                    <button className="primary" type="submit" disabled={busy || !(adminMessageDrafts[item.order_code] || '').trim()}>
                      {busy ? 'Enviando…' : 'Enviar respuesta'}
                    </button>
                  </form>
                </div>
                <select
                  name="order_status"
                  aria-label={`Estado de la orden ${item.order_code}`}
                  value={item.status}
                  onChange={(event) => updateAdminOrder(item.order_code, event.target.value)}
                >
                  <option value="pending_payment">Pendiente de pago</option>
                  <option value="verifying">Verificando</option>
                  <option value="paid">Pagada</option>
                  <option value="delivered">Entregada</option>
                  <option value="cancelled">Cancelada</option>
                </select>
              </article>
            ))}
          </div>
          {error && <p className="error" role="alert" aria-live="polite">{error}</p>}
        </section>
      )}
      </main>
    </div>
  )
}

export default App
