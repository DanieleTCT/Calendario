import { useState } from 'react'
import type { FormEvent } from 'react'
import { CalendarDays, LoaderCircle, Sparkles } from 'lucide-react'

export function AuthScreen({
  onSubmit,
  error,
  notice,
}: {
  onSubmit: (mode: 'signin' | 'signup', email: string, password: string) => Promise<void>
  error: string
  notice: string
}) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    await onSubmit(mode, email, password)
    setSubmitting(false)
  }

  return (
    <main className="auth-screen">
      <div className="auth-decoration decoration-one" />
      <div className="auth-decoration decoration-two" />
      <section className="auth-card">
        <div className="auth-brand"><div className="brand-mark"><CalendarDays size={22} /></div><span>family<span className="brand-dot">.</span></span></div>
        <p className="eyebrow">LA VITA, INSIEME</p>
        <h1>{mode === 'signin' ? 'Bentornato.' : 'Inizia a organizzarti.'}</h1>
        <p className="auth-subtitle">Il tempo condiviso comincia da qui.</p>
        <div className="auth-tabs">
          <button className={mode === 'signin' ? 'auth-tab-active' : ''} onClick={() => setMode('signin')}>Accedi</button>
          <button className={mode === 'signup' ? 'auth-tab-active' : ''} onClick={() => setMode('signup')}>Crea account</button>
        </div>
        <form onSubmit={(event) => void submit(event)} className="auth-form">
          <label>Email<input type="email" autoComplete="email" placeholder="nome@esempio.it" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label>Password<input type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} placeholder="Almeno 6 caratteri" value={password} onChange={(event) => setPassword(event.target.value)} minLength={6} required /></label>
          {error && <p className="form-message form-error">{error}</p>}
          {notice && <p className="form-message form-notice">{notice}</p>}
          <button className="primary-button auth-submit" type="submit" disabled={submitting}>
            {submitting ? <LoaderCircle className="loading-icon" size={18} /> : mode === 'signin' ? 'Accedi al calendario' : 'Crea il tuo account'}
          </button>
        </form>
        <div className="auth-footnote"><Sparkles size={14} /> Privato, condiviso solo con chi inviti.</div>
      </section>
    </main>
  )
}
