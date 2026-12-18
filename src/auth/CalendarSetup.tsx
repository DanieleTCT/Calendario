import { useState } from 'react'
import type { FormEvent } from 'react'
import { CalendarDays, LoaderCircle, LogOut, Plus, Settings2, UsersRound } from 'lucide-react'

export function CalendarSetup({
  email,
  error,
  loading,
  onCreate,
  onJoin,
  onSignOut,
  onCancel,
}: {
  email: string
  error: string
  loading: boolean
  onCreate: (name: string) => Promise<void>
  onJoin: (code: string) => Promise<void>
  onSignOut: () => Promise<void>
  onCancel?: () => void
}) {
  const [mode, setMode] = useState<'create' | 'join'>('create')
  const [name, setName] = useState('Calendario di famiglia')
  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    if (mode === 'create') await onCreate(name.trim())
    else await onJoin(code.trim())
    setSubmitting(false)
  }

  return (
    <main className="setup-screen">
      <section className="setup-card">
        <div className="setup-topline"><div className="auth-brand"><div className="brand-mark"><CalendarDays size={22} /></div><span>family<span className="brand-dot">.</span></span></div><button className="text-button" onClick={() => void onSignOut()}><LogOut size={15} /> Esci</button></div>
        <p className="eyebrow">QUASI PRONTO</p>
        <h1>Il vostro spazio, insieme.</h1>
        <p className="auth-subtitle">Crea un nuovo calendario condiviso oppure unisciti a uno già esistente.</p>
        <div className="account-chip"><div className="avatar">{(email[0] ?? 'F').toLocaleUpperCase('it-IT')}</div>{email}</div>
        <div className="setup-tabs">
          <button className={mode === 'create' ? 'setup-tab-active' : ''} onClick={() => setMode('create')}><Plus size={16} /> Crea nuovo</button>
          <button className={mode === 'join' ? 'setup-tab-active' : ''} onClick={() => setMode('join')}><UsersRound size={16} /> Ho un codice</button>
        </div>
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          {mode === 'create' ? (
            <label>Nome del calendario<input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required /></label>
          ) : (
            <label>Codice invito<input className="invite-input" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="ES. FAMIGLIA-AB12CD" required /></label>
          )}
          {error && <p className="form-message form-error">{error}</p>}
          <button className="primary-button auth-submit" type="submit" disabled={submitting || loading}>
            {submitting || loading ? <LoaderCircle className="loading-icon" size={18} /> : mode === 'create' ? 'Crea calendario' : 'Unisciti al calendario'}
          </button>
        </form>
        <p className="privacy-note"><Settings2 size={15} /> Puoi invitare altre persone condividendo il codice del calendario.</p>
        {onCancel && <button className="text-button" type="button" onClick={onCancel}>Torna al calendario</button>}
      </section>
    </main>
  )
}
