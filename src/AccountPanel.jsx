import { useEffect, useState } from 'react'
import { authClient, authConfigurationError } from './auth'

export default function AccountPanel({ onUserChange, prompt }) {
  const [user, setUser] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [pendingEmail, setPendingEmail] = useState('')
  const [isSignUp, setIsSignUp] = useState(true)
  const [isForgotPassword, setIsForgotPassword] = useState(false)
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.search).get('token') || '')
  const [isResetPassword, setIsResetPassword] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('auth') === 'reset-password' || params.has('token') || params.get('error') === 'INVALID_TOKEN'
  })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  function clearResetParams() {
    const url = new URL(window.location.href)
    url.searchParams.delete('auth')
    url.searchParams.delete('token')
    url.searchParams.delete('error')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }

  useEffect(() => {
    let active = true
    async function restoreSession() {
      try {
        if (authClient) {
          const result = await authClient.getSession()
          if (result.error) throw result.error
          if (active) {
            const restoredUser = result.data?.user || null
            setUser(restoredUser)
            onUserChange?.(restoredUser)
          }
        }
      } catch {
        if (active) setError('No se pudo recuperar la sesión. Intenta de nuevo.')
      } finally {
        if (active) setLoading(false)
      }
    }
    restoreSession()
    return () => { active = false }
  }, [onUserChange])

  async function submitCredentials(event) {
    event.preventDefault()
    if (!authClient) return
    if ((isSignUp || isResetPassword) && password !== confirmPassword) {
      setError('Las contraseñas no coinciden.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (isResetPassword) {
        if (!resetToken) {
          throw new Error('El enlace de recuperación no es válido o ya venció. Solicita uno nuevo.')
        }
        const result = await authClient.resetPassword({ newPassword: password, token: resetToken })
        if (result.error) throw result.error
        setIsResetPassword(false)
        setIsSignUp(false)
        setResetToken('')
        setPassword('')
        setConfirmPassword('')
        clearResetParams()
        try {
          const sessionResult = await authClient.getSession()
          if (sessionResult.error) throw sessionResult.error
          const signedInUser = sessionResult.data?.user || null
          setUser(signedInUser)
          onUserChange?.(signedInUser)
          setNotice(signedInUser
            ? 'Contraseña actualizada y sesión iniciada.'
            : 'Contraseña actualizada. Ya puedes iniciar sesión con tu nueva contraseña.')
        } catch {
          setUser(null)
          onUserChange?.(null)
          setNotice('Contraseña actualizada. No se pudo comprobar la sesión; inicia sesión con tu nueva contraseña.')
        }
      } else if (isForgotPassword) {
        const result = await authClient.requestPasswordReset({
          email: email.trim().toLowerCase(),
          redirectTo: `${window.location.origin}/?auth=reset-password`,
        })
        if (result.error) throw result.error
        setNotice('Si existe una cuenta con ese correo, recibirás un enlace para restablecer la contraseña.')
      } else if (isSignUp) {
        const normalizedEmail = email.trim().toLowerCase()
        const result = await authClient.signUp.email({
          email: normalizedEmail,
          password,
          name: normalizedEmail.split('@')[0] || 'Jugador',
        })
        if (result.error) throw result.error
        setPendingEmail(normalizedEmail)
        setVerificationCode('')
        setNotice('Te enviamos un código de verificación. Revisa tu correo para activar la cuenta.')
      } else {
        const result = await authClient.signIn.email({ email: email.trim().toLowerCase(), password })
        if (result.error) throw result.error
        const signedInUser = result.data?.user || null
        setUser(signedInUser)
        onUserChange?.(signedInUser)
        setPassword('')
        setConfirmPassword('')
      }
    } catch (requestError) {
      setError(requestError.message || 'No se pudo completar la solicitud.')
    } finally {
      setBusy(false)
    }
  }

  async function verifyEmail(event) {
    event.preventDefault()
    if (!authClient) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const verificationResult = await authClient.emailOtp.verifyEmail({
        email: pendingEmail,
        otp: verificationCode.trim(),
      })
      if (verificationResult.error) throw verificationResult.error
      const sessionResult = await authClient.getSession()
      if (sessionResult.error) throw sessionResult.error
      if (sessionResult.data?.user) {
        setUser(sessionResult.data.user)
        onUserChange?.(sessionResult.data.user)
        setPendingEmail('')
        setPassword('')
        setNotice('Correo verificado y sesión iniciada.')
      } else {
        setUser(null)
        onUserChange?.(null)
        setPendingEmail('')
        setIsSignUp(false)
        setNotice('Correo verificado. Ya puedes iniciar sesión.')
      }
    } catch (requestError) {
      setError(requestError.message || 'No se pudo verificar el código.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    if (!authClient) return
    setBusy(true)
    setError('')
    try {
      const result = await authClient.signOut()
      if (result.error) throw result.error
      setUser(null)
      onUserChange?.(null)
      setNotice('Sesión cerrada.')
    } catch (requestError) {
      setError(requestError.message || 'No se pudo cerrar la sesión.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="track-page card account-panel">
      <p className="eyebrow">Tu cuenta</p>
      <h1>{isResetPassword
        ? 'Restablece tu contraseña'
        : user
        ? 'Sesión activa'
        : pendingEmail
          ? 'Verifica tu correo'
          : isForgotPassword
            ? 'Recupera tu cuenta'
            : isSignUp
              ? 'Crea tu cuenta'
              : 'Inicia sesión'}</h1>
      <p className="account-description">
        {isResetPassword
          ? 'Crea una contraseña nueva para volver a acceder a tu cuenta.'
          : user
          ? 'Tu cuenta está lista para acceder a las funciones de CajaGamer.'
          : pendingEmail
            ? `Ingresa el código enviado a ${pendingEmail}.`
            : isForgotPassword
              ? 'Te enviaremos instrucciones para recuperar el acceso a tu cuenta.'
              : 'Regístrate o inicia sesión con tu correo electrónico y una contraseña.'}
      </p>

      {authConfigurationError && <p className="error" role="alert">{authConfigurationError}</p>}
      {prompt && <p className="auth-notice" role="status">{prompt}</p>}
      {error && <p className="error" role="alert" aria-live="polite">{error}</p>}
      {notice && <p className="auth-notice" role="status" aria-live="polite">{notice}</p>}

      {loading ? (
        <p className="muted" role="status">Comprobando sesión…</p>
      ) : isResetPassword && !resetToken ? (
        <div className="form track-form">
          <p className="error" role="alert">El enlace de recuperación no es válido o ya venció.</p>
          <button
            className="text-button"
            type="button"
            onClick={() => {
              setIsResetPassword(false)
              setIsForgotPassword(true)
              setError('')
              setNotice('')
              clearResetParams()
            }}
          >
            Solicitar un enlace nuevo
          </button>
        </div>
      ) : user && !isResetPassword ? (
        <div className="account-session">
          <div className="account-user">
            <span className="account-avatar" aria-hidden="true">{(user.name || user.email || 'U').slice(0, 1).toUpperCase()}</span>
            <div>
              <strong>{user.name || 'Jugador'}</strong>
              <span>{user.email}</span>
              <small>{user.emailVerified ? 'Correo verificado' : 'Correo sin verificar'}</small>
            </div>
          </div>
          <button className="secondary-button" type="button" disabled={busy} onClick={signOut}>
            {busy ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </button>
        </div>
      ) : pendingEmail ? (
        <form className="form track-form" onSubmit={verifyEmail}>
          <label htmlFor="account-verification-code">Código de verificación
            <input
              id="account-verification-code"
              name="verification_code"
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={verificationCode}
              onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
          </label>
          <button className="primary" type="submit" disabled={busy || verificationCode.length !== 6}>
            {busy ? 'Verificando…' : 'Verificar correo'}
          </button>
          <button className="text-button" type="button" onClick={() => { setPendingEmail(''); setIsSignUp(true); setNotice('') }}>
            Volver al registro
          </button>
        </form>
      ) : (
        <form className="form track-form" onSubmit={submitCredentials}>
          {!isResetPassword && (
            <label htmlFor="account-email">Correo electrónico
              <input
                id="account-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
          )}
          {!isForgotPassword && (
            <>
              <label htmlFor="account-password">{isResetPassword ? 'Nueva contraseña' : 'Contraseña'}
                <input
                  id="account-password"
                  name="password"
                  type="password"
                  autoComplete={isSignUp || isResetPassword ? 'new-password' : 'current-password'}
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>
              {(isSignUp || isResetPassword) && (
                <label htmlFor="account-confirm-password">Verificar contraseña
                  <input
                    id="account-confirm-password"
                    name="confirm_password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                  />
                </label>
              )}
            </>
          )}
          <button className="primary" type="submit" disabled={busy || Boolean(authConfigurationError)}>
            {busy
              ? 'Procesando…'
              : isResetPassword
                ? 'Guardar contraseña'
                : isForgotPassword
                  ? 'Enviar enlace'
                  : isSignUp
                    ? 'Crear cuenta'
                    : 'Iniciar sesión'}
          </button>
          {!isResetPassword && (
            <p className="account-switch">
              {isForgotPassword
                ? '¿Recordaste la contraseña?'
                : isSignUp
                  ? '¿Ya tienes cuenta?'
                  : '¿Aún no tienes cuenta?'}{' '}
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  if (isForgotPassword) {
                    setIsForgotPassword(false)
                    setIsSignUp(false)
                  } else {
                    setIsSignUp(!isSignUp)
                  }
                  setPassword('')
                  setConfirmPassword('')
                  setError('')
                  setNotice('')
                }}
              >
                {isForgotPassword ? 'Inicia sesión' : isSignUp ? 'Inicia sesión' : 'Regístrate'}
              </button>
            </p>
          )}
          {!isSignUp && !isForgotPassword && !isResetPassword && (
            <button
              className="text-button"
              type="button"
              onClick={() => { setIsForgotPassword(true); setError(''); setNotice('') }}
            >
              ¿Olvidaste tu contraseña?
            </button>
          )}
        </form>
      )}
    </section>
  )
}
