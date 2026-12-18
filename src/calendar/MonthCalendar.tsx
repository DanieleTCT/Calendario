import { format, isSameDay, isSameMonth, isToday, parseISO } from 'date-fns'
import { it } from 'date-fns/locale'
import { Plus } from 'lucide-react'
import { type CalendarViewPreferences, type CalendarItem, type CalendarMember } from '../types'
import { CalendarItemChip } from './CalendarItemChip'

export function MonthCalendar({
  days,
  date,
  items,
  members,
  categoryStyles,
  canEditItem,
  onCreate,
  onEdit,
  onToggleTask,
}: {
  days: Date[]
  date: Date
  items: CalendarItem[]
  members: CalendarMember[]
  categoryStyles: CalendarViewPreferences['category_styles']
  canEditItem: (item: CalendarItem) => boolean
  onCreate: (day: Date) => void
  onEdit: (item: CalendarItem) => void
  onToggleTask: (item: CalendarItem) => void
}) {
  return (
    <div className="month-calendar">
      <div className="month-weekdays">{['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'].map((day) => <div key={day}>{day}</div>)}</div>
      <div className="month-grid">
        {days.map((day) => (
          <div key={day.toISOString()} className={`month-cell ${!isSameMonth(day, date) ? 'month-cell-muted' : ''} ${isToday(day) ? 'month-cell-today' : ''}`} onDoubleClick={() => onCreate(day)}>
            <div className="month-cell-top"><button className={`month-date ${isToday(day) ? 'month-date-today' : ''}`} onClick={() => onCreate(day)}>{format(day, 'd')}</button><button className="month-add" onClick={() => onCreate(day)} aria-label={`Aggiungi il ${format(day, 'd MMMM', { locale: it })}`}><Plus size={14} /></button></div>
            <div className="month-items">
              {items.filter((item) => isSameDay(parseISO(item.starts_at), day)).slice(0, 4).map((item) => <CalendarItemChip key={item.id} item={item} members={members} categoryStyles={categoryStyles} canEditItem={canEditItem} onEdit={onEdit} onToggleTask={onToggleTask} compact />)}
              {items.filter((item) => isSameDay(parseISO(item.starts_at), day)).length > 4 && <span className="more-items">+ altri</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
