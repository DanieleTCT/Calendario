import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, PointerEvent } from 'react'
import { Check, Pencil, Trash2, UserMinus, UserPlus, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { CalendarMember } from '../types'
import { MemberAvatar } from '../components/MemberAvatar'
import { memberDisplayName } from '../calendar/model'
import { CatalogBrowser } from './CatalogBrowser'
import { Cover } from './Cover'
import type { CatalogItem } from './catalog'

type Category = 'film' | 'serie' | 'gioco' | 'altro'
type Status = 'draft' | 'voting' | 'finished'
type WatchSession = { id: string; name: string; status: Status }
type Participant = { session_id: string; user_id: string }
type WatchItem = { id: string; title: string; category: Category; tags: string[]; tmdb_id: number | null; poster_path: string | null; release_date: string | null }
type Vote = { item_id: string; user_id: string; liked: boolean; rating: number | null }
type Tab = 'catalog' | 'list' | 'people' | 'vote' | 'report'

const STATUS_LABELS: Record<Status, string> = { draft: 'In preparazione', voting: 'Votazione in corso', finished: 'Conclusa' }
const CATEGORY_LABELS: Record<Category, string> = { film: 'Film', serie: 'Serie TV', gioco: 'Gioco', altro: 'Altro' }

function shuffleKey(value: string) {
  let hash = 2166136261
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return hash >>> 0
}

function defaultTab(status: Status, canEdit: boolean, joined: boolean): Tab {
  if (status === 'finished') return 'report'
  if (status === 'voting') return joined ? 'vote' : 'people'
  return canEdit ? 'catalog' : 'list'
}

const sessionStorageKey = (calendarId: string) => `watch-decider:session:${calendarId}`

export function WatchDecider({ calendarId, userId, canEdit, members }: {
  calendarId: string; userId: string; canEdit: boolean; members: CalendarMember[]
}) {
  const [sessions, setSessions] = useState<WatchSession[]>([])
  const [sessionsLoaded, setSessionsLoaded] = useState(false)
  const [sessionId, setSessionIdState] = useState(() => localStorage.getItem(sessionStorageKey(calendarId)) ?? '')
  const [participants, setParticipants] = useState<Participant[]>([])
  const [items, setItems] = useState<WatchItem[]>([])
  const [votes, setVotes] = useState<Vote[]>([])
  const [progress, setProgress] = useState<Record<string, number>>({})
  const [tab, setTab] = useState<Tab>('list')
  const [newSessionName, setNewSessionName] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>('film')
  const [tags, setTags] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const pointerStart = useRef<number | null>(null)
  const sequence = useRef(0)

  const setSessionId = useCallback((id: string) => {
    setSessionIdState(id)
    if (id) localStorage.setItem(sessionStorageKey(calendarId), id)
    else localStorage.removeItem(sessionStorageKey(calendarId))
  }, [calendarId])

  const load = useCallback(async () => {
    if (!supabase) return
    const request = ++sequence.current
    const list = await supabase.from('watch_sessions').select('id, name, status')
      .eq('calendar_id', calendarId).order('created_at', { ascending: false })
    if (request !== sequence.current) return
    if (list.error) { setError(`Impossibile caricare le sessioni: ${list.error.message}`); return }
    let rows: WatchSession[] = list.data ?? []
    const current = rows.find((entry) => entry.id === sessionId)
    if (current?.status === 'voting') {
      const { data: finished, error: finishError } = await supabase.rpc('finish_watch_round_if_complete', { p_session_id: sessionId })
      if (request !== sequence.current) return
      if (finishError) { setError(`Impossibile verificare il report: ${finishError.message}`); return }
      if (finished) rows = rows.map((entry) => entry.id === sessionId ? { ...entry, status: 'finished' } : entry)
    }
    if (!current) {
      setSessions(rows); setSessionsLoaded(true); setParticipants([]); setItems([]); setVotes([]); setProgress({})
      return
    }
    const [people, choices, responses, counts] = await Promise.all([
      supabase.from('watch_participants').select('session_id, user_id').eq('session_id', sessionId),
      supabase.from('watch_items').select('id, title, category, tags, tmdb_id, poster_path, release_date').eq('session_id', sessionId).order('created_at'),
      supabase.from('watch_votes').select('item_id, user_id, liked, rating').eq('session_id', sessionId),
      supabase.rpc('get_watch_vote_progress', { p_session_id: sessionId }),
    ])
    if (request !== sequence.current) return
    const failure = people.error ?? choices.error ?? responses.error
    if (failure) { setError(`Impossibile caricare la sessione: ${failure.message}`); return }
    setSessions(rows)
    setSessionsLoaded(true)
    setParticipants(people.data ?? [])
    setItems(choices.data ?? [])
    setVotes(responses.data ?? [])
    // L'avanzamento è un'aggiunta: se lo schema non è ancora aggiornato, si ignora.
    setProgress(counts.error ? {} : Object.fromEntries((counts.data as { user_id: string; voted: number }[] ?? []).map((row) => [row.user_id, row.voted])))
  }, [calendarId, sessionId])

  useEffect(() => {
    if (!supabase) return
    void load()
    const client = supabase
    const channel = client.channel(`watch-${calendarId}-${sessionId || 'list'}`)
    for (const table of ['watch_sessions', 'watch_participants', 'watch_items', 'watch_votes']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => { void load() })
    }
    channel.subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setError('Connessione in tempo reale interrotta; i dati vengono aggiornati periodicamente.')
    })
    const timer = window.setInterval(() => { void load() }, 10000)
    return () => { ++sequence.current; window.clearInterval(timer); void client.removeChannel(channel) }
  }, [calendarId, sessionId, load])

  // Sessione ricordata non più esistente: torna alla più recente ancora aperta.
  useEffect(() => {
    if (!sessionsLoaded) return
    if (sessionId && sessions.some((entry) => entry.id === sessionId)) return
    const fallback = sessions.find((entry) => entry.status !== 'finished') ?? sessions[0]
    setSessionId(fallback?.id ?? '')
  }, [sessionsLoaded, sessions, sessionId, setSessionId])

  const session = sessions.find((entry) => entry.id === sessionId)
  const joined = participants.some((person) => person.user_id === userId)
  const memberName = useCallback((id: string) => {
    const member = members.find((entry) => entry.user_id === id)
    return member ? memberDisplayName(member) : 'Membro'
  }, [members])

  // Scheda predefinita quando cambia la sessione o il suo stato.
  const lastStatusKey = useRef('')
  useEffect(() => {
    if (!session) return
    const key = `${session.id}:${session.status}`
    if (lastStatusKey.current === key) return
    lastStatusKey.current = key
    setTab(defaultTab(session.status, canEdit, joined))
  }, [session, canEdit, joined])

  const myVotes = useMemo(() => new Map(votes.filter((vote) => vote.user_id === userId).map((vote) => [vote.item_id, vote])), [votes, userId])
  const deck = useMemo(() => items.filter((item) => !myVotes.has(item.id))
    .sort((a, b) => shuffleKey(`${sessionId}:${userId}:${a.id}`) - shuffleKey(`${sessionId}:${userId}:${b.id}`)), [items, myVotes, sessionId, userId])
  const report = useMemo(() => items.map((item) => {
    const itemVotes = votes.filter((vote) => vote.item_id === item.id)
    const likes = itemVotes.filter((vote) => vote.liked).length
    const score = participants.length ? itemVotes.reduce((sum, vote) => sum + (vote.liked ? vote.rating ?? 0 : 0), 0) / participants.length : 0
    return { item, itemVotes, likes, score }
  }).sort((a, b) => b.score - a.score || b.likes - a.likes || a.item.title.localeCompare(b.item.title, 'it')), [items, participants, votes])

  const run = async (action: () => PromiseLike<{ error: { message: string } | null }>, failurePrefix: string, success?: string) => {
    if (!supabase) return false
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: failure } = await action()
      if (failure) { setError(`${failurePrefix}: ${failure.message}`); return false }
      if (success) setNotice(success)
      await load()
      return true
    } finally {
      setBusy(false)
    }
  }

  // ---------------------------------------------------------------- sessioni
  const createSession = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase || !newSessionName.trim()) return
    const client = supabase
    const id = crypto.randomUUID()
    const created = await run(() => client.from('watch_sessions').insert({ id, calendar_id: calendarId, name: newSessionName.trim(), created_by: userId }), 'Impossibile creare la sessione')
    if (!created) return
    // Chi crea la sessione partecipa subito: può uscire in qualsiasi momento.
    await client.from('watch_participants').insert({ session_id: id, calendar_id: calendarId, user_id: userId })
    setNewSessionName('')
    setSessionId(id)
  }

  const renameSession = async () => {
    if (!supabase || !session || renaming === null) return
    const name = renaming.trim()
    if (!name || name === session.name) { setRenaming(null); return }
    const client = supabase
    if (await run(() => client.from('watch_sessions').update({ name }).eq('id', session.id), 'Impossibile rinominare la sessione')) setRenaming(null)
  }

  const setStatus = (status: Status, message: string) => {
    if (!supabase || !session) return
    const client = supabase
    void run(() => client.rpc('set_watch_session_status', { p_session_id: session.id, p_status: status }), 'Impossibile cambiare lo stato', message)
  }

  const removeSession = async () => {
    if (!supabase || !session || !window.confirm(`Eliminare la sessione “${session.name}” con tutti i titoli e i voti?`)) return
    const client = supabase
    if (await run(() => client.from('watch_sessions').delete().eq('id', session.id), 'Impossibile eliminare la sessione')) setSessionId('')
  }

  // ---------------------------------------------------------------- partecipanti
  const addParticipant = (memberId: string) => {
    if (!supabase || !session) return
    const client = supabase
    void run(() => client.from('watch_participants').insert({ session_id: session.id, calendar_id: calendarId, user_id: memberId }),
      'Impossibile aggiungere il partecipante',
      memberId === userId ? 'Ora partecipi alla sessione.' : `${memberName(memberId)} partecipa alla sessione.`)
  }

  const removeParticipant = (memberId: string) => {
    if (!supabase || !session) return
    const self = memberId === userId
    const hasVotes = (progress[memberId] ?? 0) > 0 || votes.some((vote) => vote.user_id === memberId)
    if (hasVotes && !window.confirm(self ? 'Uscendo, i tuoi voti in questa sessione vengono eliminati. Continuare?' : `Rimuovere ${memberName(memberId)}? I suoi voti in questa sessione vengono eliminati.`)) return
    const client = supabase
    void run(() => client.from('watch_participants').delete().eq('session_id', session.id).eq('user_id', memberId),
      'Impossibile rimuovere il partecipante',
      self ? 'Non partecipi più alla sessione.' : `${memberName(memberId)} è stato rimosso dalla sessione.`)
  }

  // ---------------------------------------------------------------- titoli
  const insertItem = async (values: { title: string; category: Category; tags: string[]; tmdb_id?: number; poster_path?: string | null; release_date?: string | null }) => {
    if (!supabase || !session) return false
    const client = supabase
    return run(() => client.from('watch_items').insert({ ...values, session_id: session.id, calendar_id: calendarId, created_by: userId }), 'Impossibile aggiungere il titolo')
  }

  const removeItem = (item: WatchItem, ask = true) => {
    if (!supabase) return
    const voted = votes.some((vote) => vote.item_id === item.id) || session?.status !== 'draft'
    if (ask && voted && !window.confirm(`Togliere “${item.title}” dalla lista? Gli eventuali voti su questo titolo vengono eliminati.`)) return
    const client = supabase
    void run(() => client.from('watch_items').delete().eq('id', item.id), 'Impossibile togliere il titolo')
  }

  const catalogItemInList = useCallback((entry: CatalogItem) => items.find((item) => item.tmdb_id === entry.id && item.category === entry.category), [items])

  const addManual = async (event: FormEvent) => {
    event.preventDefault()
    const parsedTags = [...new Set(tags.split(',').map((tag) => tag.trim()).filter(Boolean))]
    if (parsedTags.length > 10 || parsedTags.some((tag) => tag.length > 40)) { setError('Inserisci al massimo 10 tag di 40 caratteri.'); return }
    if (title.trim() && await insertItem({ title: title.trim(), category, tags: parsedTags })) { setTitle(''); setTags('') }
  }

  // ---------------------------------------------------------------- voti
  const vote = async (item: WatchItem, rating: number | null) => {
    if (!supabase || !joined || busy || session?.status !== 'voting') return
    const client = supabase
    const existing = myVotes.get(item.id)
    await run(() => existing
      ? client.from('watch_votes').update({ liked: rating !== null, rating }).eq('session_id', sessionId).eq('item_id', item.id).eq('user_id', userId)
      : client.from('watch_votes').insert({ session_id: sessionId, item_id: item.id, user_id: userId, liked: rating !== null, rating }),
    'Impossibile registrare il voto')
  }

  const swipe = (event: PointerEvent<HTMLDivElement>, item: WatchItem) => {
    if (pointerStart.current === null) return
    const delta = event.clientX - pointerStart.current
    pointerStart.current = null
    if (Math.abs(delta) >= 70) void vote(item, delta > 0 ? 4 : null)
  }

  // ---------------------------------------------------------------- render
  const startBlockers = [
    participants.length < 2 ? 'almeno due partecipanti' : '',
    items.length === 0 ? 'almeno un titolo' : '',
  ].filter(Boolean)
  const tabs: { id: Tab; label: string; visible: boolean }[] = session ? [
    { id: 'catalog', label: 'Scopri titoli', visible: canEdit },
    { id: 'list', label: `Lista · ${items.length}`, visible: true },
    { id: 'people', label: `Partecipanti · ${participants.length}`, visible: true },
    { id: 'vote', label: 'Vota', visible: session.status === 'voting' },
    { id: 'report', label: 'Report', visible: session.status === 'finished' },
  ] : []
  const activeTab = tabs.find((entry) => entry.id === tab && entry.visible)?.id ?? tabs.find((entry) => entry.visible)?.id

  return <section className="feature-page watch-page">
    <header className="feature-hero"><span className="feature-kicker">DA SCEGLIERE INSIEME</span><h2>Watch-decider</h2><p>Esplora il catalogo, componi la lista con il gruppo e votate insieme cosa guardare.</p></header>
    {error && <p className="form-message form-error feature-alert" role="alert">{error}</p>}
    {notice && !error && <p className="form-message form-notice feature-alert" role="status">{notice}</p>}

    <div className="watch-session-bar">
      <label className="feature-field">Sessione<select disabled={busy} value={sessionId} onChange={(event) => { setSessionId(event.target.value); setError(''); setNotice('') }}>
        <option value="">Seleziona una sessione</option>
        {sessions.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {STATUS_LABELS[entry.status].toLowerCase()}</option>)}
      </select></label>
      {canEdit && <form className="feature-row" onSubmit={(event) => void createSession(event)}>
        <input aria-label="Nome nuova sessione" value={newSessionName} onChange={(event) => setNewSessionName(event.target.value)} placeholder="Nuova sessione, es. Venerdì sera" maxLength={80} required />
        <button className="primary-button" disabled={busy}>Crea sessione</button>
      </form>}
    </div>

    {!session && sessionsLoaded && <div className="feature-card watch-empty">
      <h3>{sessions.length ? 'Scegli una sessione' : 'Nessuna sessione'}</h3>
      <p>{canEdit ? 'Crea una sessione per iniziare a comporre la lista della serata.' : 'Quando un editor dello spazio crea una sessione, la trovi qui.'}</p>
    </div>}

    {session && <>
      <div className="feature-card watch-session-header">
        <div className="watch-session-title">
          {renaming !== null
            ? <form className="feature-row" onSubmit={(event) => { event.preventDefault(); void renameSession() }}>
              <input aria-label="Nome della sessione" value={renaming} onChange={(event) => setRenaming(event.target.value)} maxLength={80} autoFocus required />
              <button className="icon-button" disabled={busy} aria-label="Salva nome"><Check size={16} /></button>
              <button type="button" className="icon-button" onClick={() => setRenaming(null)} aria-label="Annulla"><X size={16} /></button>
            </form>
            : <h3>{session.name}{canEdit && <button className="icon-button" onClick={() => setRenaming(session.name)} aria-label="Rinomina sessione" title="Rinomina"><Pencil size={14} /></button>}</h3>}
          <span className={`watch-status watch-status-${session.status}`}>{STATUS_LABELS[session.status]}</span>
        </div>
        <p className="watch-session-meta">{items.length} {items.length === 1 ? 'titolo' : 'titoli'} · {participants.length} {participants.length === 1 ? 'partecipante' : 'partecipanti'}
          {session.status === 'voting' && participants.length > 0 && items.length > 0 && <> · {participants.filter((person) => (progress[person.user_id] ?? 0) >= items.length).length} su {participants.length} hanno finito di votare</>}
        </p>
        <div className="watch-session-actions">
          {joined
            ? <button className="text-button" disabled={busy} onClick={() => removeParticipant(userId)}><UserMinus size={15} /> Esci dalla sessione</button>
            : <button className="primary-button" disabled={busy} onClick={() => addParticipant(userId)}><UserPlus size={15} /> Partecipa</button>}
          {canEdit && session.status === 'draft' && <button className="primary-button" disabled={busy || startBlockers.length > 0} title={startBlockers.length ? `Servono ${startBlockers.join(' e ')}` : undefined} onClick={() => setStatus('voting', 'Votazione avviata: ognuno vota al proprio ritmo.')}>Avvia la votazione</button>}
          {canEdit && session.status === 'voting' && <>
            <button className="cancel-button" disabled={busy} onClick={() => setStatus('finished', 'Sessione conclusa con i voti raccolti finora.')}>Concludi ora</button>
            <button className="cancel-button" disabled={busy} onClick={() => setStatus('draft', 'Sessione tornata in preparazione: i voti già dati restano.')}>Torna in preparazione</button>
          </>}
          {canEdit && session.status === 'finished' && <>
            <button className="cancel-button" disabled={busy || startBlockers.length > 0} onClick={() => setStatus('voting', 'Votazione riaperta.')}>Riapri la votazione</button>
            <button className="cancel-button" disabled={busy} onClick={() => setStatus('draft', 'Sessione tornata in preparazione: i voti già dati restano.')}>Torna in preparazione</button>
          </>}
          {canEdit && <button className="delete-button" disabled={busy} onClick={() => void removeSession()}><Trash2 size={14} /> Elimina</button>}
        </div>
        {canEdit && session.status === 'draft' && startBlockers.length > 0 && <p className="watch-session-hint">Per avviare servono {startBlockers.join(' e ')}. Puoi aggiungere persone e titoli anche dopo l’avvio.</p>}
        {!joined && session.status !== 'draft' && <p className="watch-session-hint">Non partecipi a questa sessione: puoi unirti quando vuoi e votare tutti i titoli.</p>}
      </div>

      <div className="media-tabs watch-tabs" role="tablist" aria-label="Sezioni della sessione">
        {tabs.filter((entry) => entry.visible).map((entry) => <button
          key={entry.id}
          role="tab"
          aria-selected={activeTab === entry.id}
          className={activeTab === entry.id ? 'media-tab-active' : ''}
          onClick={() => setTab(entry.id)}
        >{entry.label}</button>)}
      </div>

      {activeTab === 'catalog' && <div className="feature-card watch-panel" role="tabpanel">
        <CatalogBrowser
          isInList={(entry) => Boolean(catalogItemInList(entry))}
          canAdd={canEdit}
          busy={busy}
          onAdd={(entry) => void insertItem({ title: entry.title, category: entry.category, tags: [], tmdb_id: entry.id, poster_path: entry.poster_path, release_date: entry.release_date })}
          onRemove={(entry) => { const item = catalogItemInList(entry); if (item) removeItem(item) }}
        />
      </div>}

      {activeTab === 'list' && <div className="feature-card watch-panel" role="tabpanel">
        {session.status !== 'draft' && <p className="watch-session-hint">I titoli aggiunti ora entrano nel mazzo di tutti i partecipanti{session.status === 'finished' ? ' e riaprono la votazione' : ''}.</p>}
        {items.length === 0 ? <p>La lista è ancora vuota.{canEdit ? ' Aggiungi titoli dalla scheda “Scopri titoli” o qui sotto.' : ''}</p>
          : <div className="watch-list">{items.map((item) => <div className="watch-list-item" key={item.id}>
            <Cover path={item.poster_path} title={item.title} size="w185" />
            <div><strong>{item.title}</strong><p>{CATEGORY_LABELS[item.category]}{item.release_date ? ` · ${item.release_date.slice(0, 4)}` : ''} {item.tags.map((tag) => `#${tag}`).join(' ')}</p></div>
            {canEdit && <button className="icon-button" disabled={busy} onClick={() => removeItem(item)} aria-label={`Togli ${item.title}`} title="Togli dalla lista"><Trash2 size={15} /></button>}
          </div>)}</div>}
        {canEdit && <details className="watch-manual">
          <summary>Aggiungi un titolo a mano (giochi, film non in catalogo…)</summary>
          <form className="feature-form" onSubmit={(event) => void addManual(event)}>
            <label>Titolo<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required /></label>
            <label>Tipo<select value={category} onChange={(event) => { const value = event.target.value; if (value === 'film' || value === 'serie' || value === 'gioco' || value === 'altro') setCategory(value) }}>
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <label>Tag, separati da virgole<input value={tags} onChange={(event) => setTags(event.target.value)} maxLength={410} /></label>
            <button className="primary-button" disabled={busy}>Aggiungi</button>
          </form>
        </details>}
      </div>}

      {activeTab === 'people' && <div className="feature-card watch-panel" role="tabpanel">
        <p className="watch-session-hint">{canEdit ? 'Aggiungi o togli chiunque, in qualsiasi momento.' : 'Puoi unirti o uscire in qualsiasi momento.'} Chi esce perde i voti dati in questa sessione.</p>
        <ul className="watch-people">{members.map((member) => {
          const participating = participants.some((person) => person.user_id === member.user_id)
          const self = member.user_id === userId
          const voted = progress[member.user_id] ?? 0
          return <li key={member.user_id} className={participating ? 'watch-person-in' : ''}>
            <MemberAvatar member={member} small />
            <div><strong>{memberDisplayName(member)}{self && ' (tu)'}</strong>
              <span>{!participating ? 'Non partecipa' : session.status === 'draft' ? 'Partecipa' : `Ha votato ${Math.min(voted, items.length)} di ${items.length}`}</span>
            </div>
            {(canEdit || self) && (participating
              ? <button className="cancel-button" disabled={busy} onClick={() => removeParticipant(member.user_id)}><UserMinus size={14} /> {self ? 'Esci' : 'Togli'}</button>
              : <button className="primary-button" disabled={busy} onClick={() => addParticipant(member.user_id)}><UserPlus size={14} /> {self ? 'Partecipa' : 'Aggiungi'}</button>)}
          </li>
        })}</ul>
      </div>}

      {activeTab === 'vote' && <div className="feature-card round-card" role="tabpanel">
        {!joined ? <><h3>Non partecipi</h3><p>Unisciti per votare i titoli della lista.</p><button className="primary-button" disabled={busy} onClick={() => addParticipant(userId)}><UserPlus size={15} /> Partecipa</button></>
          : deck[0] ? <>
            <h3>Hai votato {myVotes.size} di {items.length}</h3>
            <p>Scorri a sinistra per passare, a destra per dare 4 stelle, oppure scegli un voto.</p>
            <div className="swipe-card" onPointerDown={(event) => {
              if (event.target instanceof Element && event.target.closest('button')) return
              pointerStart.current = event.clientX
              event.currentTarget.setPointerCapture(event.pointerId)
            }} onPointerUp={(event) => swipe(event, deck[0])} onPointerCancel={() => { pointerStart.current = null }}>
              <Cover path={deck[0].poster_path} title={deck[0].title} /><div><strong>{deck[0].title}</strong><p>{CATEGORY_LABELS[deck[0].category]}{deck[0].release_date ? ` · ${deck[0].release_date.slice(0, 4)}` : ''} {deck[0].tags.map((tag) => `#${tag}`).join(' ')}</p></div>
            </div>
            <div className="vote-actions"><button disabled={busy} onClick={() => void vote(deck[0], null)}>✕ Passo</button><div className="rating-buttons" role="group" aria-label="Valuta da 1 a 5 stelle">{[1, 2, 3, 4, 5].map((rating) => <button key={rating} disabled={busy} aria-label={`${rating} ${rating === 1 ? 'stella' : 'stelle'}`} onClick={() => void vote(deck[0], rating)}>{rating} ★</button>)}</div></div>
          </> : <><h3>Hai votato tutto!</h3><p>Il report appare quando tutti avranno finito{canEdit ? ', oppure puoi concludere ora la sessione' : ''}.</p></>}
        {joined && myVotes.size > 0 && <details className="watch-my-votes">
          <summary>I tuoi voti ({myVotes.size}) — puoi cambiarli finché la votazione è aperta</summary>
          <ul>{items.filter((item) => myVotes.has(item.id)).map((item) => {
            const current = myVotes.get(item.id)
            return <li key={item.id}><span>{item.title}</span><div className="rating-buttons" role="group" aria-label={`Cambia voto per ${item.title}`}>
              <button disabled={busy} className={current && !current.liked ? 'rating-active' : ''} onClick={() => void vote(item, null)}>✕</button>
              {[1, 2, 3, 4, 5].map((rating) => <button key={rating} disabled={busy} className={current?.liked && current.rating === rating ? 'rating-active' : ''} onClick={() => void vote(item, rating)}>{rating}★</button>)}
            </div></li>
          })}</ul>
        </details>}
      </div>}

      {activeTab === 'report' && <div className="feature-card watch-panel" role="tabpanel">
        <p>Classifica per media su tutti i partecipanti: “passo” e i voti mancanti valgono 0, i voti da 1 a 5 mantengono il valore scelto.</p>
        <div className="report-list">{report.map(({ item, itemVotes, likes, score }, index) => <article className="report-item" key={item.id}>
          <span className="report-rank">{index + 1}</span><Cover path={item.poster_path} title={item.title} size="w185" /><div><strong>{item.title}</strong><p>{score.toFixed(1)} / 5 · piace a {likes} su {participants.length}</p><ul>{participants.map((person) => {
            const voteValue = itemVotes.find((entry) => entry.user_id === person.user_id)
            return <li key={person.user_id}>{memberName(person.user_id)}: {!voteValue ? 'non ha votato' : voteValue.liked ? `${voteValue.rating ?? '–'} / 5` : 'passo'}</li>
          })}</ul></div>
        </article>)}</div>
      </div>}
    </>}
    <aside className="tmdb-credit"><a href="https://www.themoviedb.org" target="_blank" rel="noreferrer"><img src="https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg" alt="TMDB" /></a><p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p></aside>
  </section>
}
