import { useState } from 'react'
import type { FormEvent } from 'react'
import { parseISO } from 'date-fns'
import { BookOpen, CalendarDays, CheckSquare, Clock3, Eye, EyeOff, LoaderCircle, Trash2, X } from 'lucide-react'
import { type CalendarItem, type CalendarItemType, type CalendarMember } from '../types'
import { DateTime24Input } from './DateTime24Input'
import { localDateTime, getDefaultTimes } from './dates'
import { itemLabels, memberDisplayName } from './model'

export function ItemEditor({
  item,
  initialDate,
  members,
  currentUserId,
  canEdit,
  canManageSharing,
  isHidden,
  onClose,
  onToggleHidden,
  onSave,
  onDelete,
}: {
  item: CalendarItem | null
  initialDate: Date
  members: CalendarMember[]
  currentUserId: string
  canEdit: boolean
  canManageSharing: boolean
  isHidden: boolean
  onClose: () => void
  onToggleHidden: () => void
  onSave: (form: {
    title: string
    description: string
    item_type: CalendarItemType
    starts_at: string
    ends_at: string
    all_day: boolean
    assignee_id: string | null
    visibility: CalendarItem['visibility']
    visible_to: string[]
    editable_by: string[]
    tags: string[]
  }) => Promise<boolean>
  onDelete?: () => void
}) {
  const defaults = getDefaultTimes(initialDate)
  const isDraft = item?.id.startsWith('draft:') ?? false
  const [title, setTitle] = useState(isDraft ? '' : item?.title ?? '')
  const [description, setDescription] = useState(item?.description ?? '')
  const [itemType, setItemType] = useState<CalendarItemType>(item?.item_type ?? 'event')
  const [startsAt, setStartsAt] = useState(item ? localDateTime(parseISO(item.starts_at)) : defaults.starts_at)
  const [endsAt, setEndsAt] = useState(item ? localDateTime(parseISO(item.ends_at)) : defaults.ends_at)
  const [allDay, setAllDay] = useState(item?.all_day ?? false)
  const [assigneeId, setAssigneeId] = useState(item ? item.assignee_id ?? '' : currentUserId)
  const [visibility, setVisibility] = useState<CalendarItem['visibility']>(item?.visibility ?? 'everyone')
  const [visibleTo, setVisibleTo] = useState<string[]>(item?.visible_to ?? [])
  const [editableBy, setEditableBy] = useState<string[]>(item?.editable_by ?? [])
  const [tagText, setTagText] = useState((item?.tags ?? []).join(', '))
  const [validationError, setValidationError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) return
    if (new Date(endsAt) < new Date(startsAt)) {
      setValidationError('L’orario di fine deve essere successivo all’orario di inizio.')
      return
    }
    const tags = [...new Set(tagText.split(',').map((tag) => tag.trim()).filter(Boolean))]
    if (tags.length > 12 || tags.some((tag) => tag.length > 32)) {
      setValidationError('Inserisci al massimo 12 tag, ciascuno da 32 caratteri.')
      return
    }
    setValidationError('')
    setSaving(true)
    const recipients = visibility === 'selected' ? [...new Set([...visibleTo, currentUserId])] : []
    const saved = await onSave({
      title,
      description,
      item_type: itemType,
      starts_at: startsAt,
      ends_at: endsAt,
      all_day: allDay || itemType === 'task',
      assignee_id: assigneeId || null,
      visibility,
      visible_to: recipients,
      editable_by: canManageSharing ? editableBy : item?.editable_by ?? [],
      tags,
    })
    setSaving(false)
    if (saved) onClose()
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="item-modal" role="dialog" aria-modal="true" aria-labelledby="item-modal-title">
        <div className="modal-top"><span className="eyebrow">{item?.source_provider === 'google' ? 'GOOGLE CALENDAR · SOLA LETTURA' : item && !isDraft ? 'MODIFICA ELEMENTO' : 'NUOVO EVENTO'}</span><button className="icon-button" onClick={onClose} aria-label="Chiudi"><X size={19} /></button></div>
        <h2 id="item-modal-title">{item?.source_provider === 'google' ? 'Evento importato da Google' : item && !isDraft ? 'Aggiorna il calendario' : 'Completa il nuovo evento'}</h2>
        {item?.source_provider === 'google' && <p>Per modificare questo evento, aprilo in Google Calendar. Le modifiche verranno sincronizzate automaticamente.</p>}
        {item?.source_provider === 'google' && item.source_url && <p><a href={item.source_url} target="_blank" rel="noreferrer">Apri evento su Google Calendar</a></p>}
        {!canEdit && <p>Accesso in sola lettura</p>}
        <form onSubmit={(event) => void submit(event)}>
          <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0 }}>
          <input className="title-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Aggiungi un titolo" maxLength={120} required autoFocus />
          <div className="type-selector" role="group" aria-label="Tipo di elemento">
            {(['event', 'task', 'lesson'] as const).map((type) => <button type="button" className={`type-option ${itemType === type ? `type-active type-${type}` : ''}`} key={type} onClick={() => { setItemType(type); if (type === 'task') setAllDay(true) }}><span className={`type-icon type-icon-${type}`}>{type === 'event' ? <CalendarDays size={15} /> : type === 'task' ? <CheckSquare size={15} /> : <BookOpen size={15} />}</span>{itemLabels[type]}</button>)}
          </div>
          <label className="modal-field"><span><Clock3 size={16} /> Inizio</span><DateTime24Input value={startsAt} showTime={!allDay && itemType !== 'task'} onChange={(next) => { setStartsAt(next); setValidationError('') }} required /></label>
          {itemType !== 'task' && <label className="modal-field"><span><Clock3 size={16} /> Fine</span><DateTime24Input value={endsAt} showTime={!allDay} onChange={(next) => { setEndsAt(next); setValidationError('') }} required /></label>}
          {itemType !== 'task' && <label className="checkbox-field"><input type="checkbox" checked={allDay} onChange={(event) => setAllDay(event.target.checked)} /><span>Tutto il giorno</span></label>}
          <label className="description-field"><span>Assegnato a</span><select value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)}><option value="">Nessuno</option>{members.map((member) => <option key={member.user_id} value={member.user_id}>{memberDisplayName(member)}</option>)}</select></label>
          <label className="description-field"><span>Tag <small>Separati da virgola, max 12</small></span><input value={tagText} onChange={(event) => setTagText(event.target.value)} placeholder="es. famiglia, viaggio, urgente" maxLength={420} /></label>
          <label className="description-field"><span>Descrizione <small>Facoltativa</small></span><textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Aggiungi dettagli..." maxLength={1000} /></label>
          </fieldset>
          <fieldset className="sharing-fieldset" disabled={!canManageSharing || !canEdit}>
            <legend>Condivisione e autorizzazioni</legend>
            {!canManageSharing && <p>Solo il creatore può cambiare la condivisione e scegliere chi può modificare.</p>}
            <label className="description-field"><span>Chi può vedere?</span><select value={visibility} onChange={(event) => {
              const value = event.target.value
              if (value === 'private' || value === 'everyone' || value === 'selected') setVisibility(value)
            }}><option value="private">Personale: solo tu</option><option value="everyone">Condiviso con tutti i membri</option><option value="selected">Condiviso con persone selezionate</option></select></label>
            {visibility === 'selected' && <div>
              <p>Tu vedi sempre l’evento. Scegli gli altri destinatari:</p>
              {members.filter((member) => member.user_id !== currentUserId && member.user_id !== item?.created_by).map((member) => <label className="checkbox-field" key={member.user_id}><input type="checkbox" checked={visibleTo.includes(member.user_id)} onChange={(event) => setVisibleTo((current) => event.target.checked ? [...current, member.user_id] : current.filter((id) => id !== member.user_id))} /><span>{memberDisplayName(member)}</span></label>)}
            </div>}
            <div className="description-field"><span>Chi può modificare?</span><p>Tu puoi sempre modificare il tuo evento. Gli altri membri restano in sola lettura salvo autorizzazione esplicita:</p>
              {members.filter((member) => member.user_id !== currentUserId && member.user_id !== item?.created_by).map((member) => <label className="checkbox-field" key={member.user_id}><input type="checkbox" checked={editableBy.includes(member.user_id)} onChange={(event) => setEditableBy((current) => event.target.checked ? [...current, member.user_id] : current.filter((id) => id !== member.user_id))} /><span>{memberDisplayName(member)}</span></label>)}
            </div>
          </fieldset>
          {item && !isDraft && <button type="button" className="personal-event-toggle" onClick={onToggleHidden}>{isHidden ? <Eye size={15} /> : <EyeOff size={15} />}{isHidden ? 'Mostra nel mio calendario' : 'Nascondi solo nel mio calendario'}</button>}
          {validationError && <p className="form-message form-error">{validationError}</p>}
          <div className="modal-footer">{onDelete && canEdit ? <button type="button" className="delete-button" onClick={onDelete}><Trash2 size={16} /> Elimina</button> : <span />}
            <div><button type="button" className="cancel-button" onClick={onClose}>{canEdit ? 'Annulla' : 'Chiudi'}</button>{canEdit && <button className="primary-button save-button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="loading-icon" size={17} /> : item && !isDraft ? 'Salva modifiche' : 'Crea evento'}</button>}</div>
          </div>
        </form>
      </section>
    </div>
  )
}
