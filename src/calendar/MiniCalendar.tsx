import { addDays, format, isSameDay, isSameMonth, isToday, startOfMonth, startOfWeek } from 'date-fns'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { formatMonthHeading } from './dates'

export function MiniCalendar({
  date,
  onDateChange,
  onMonthChange,
}: {
  date: Date
  onDateChange: (date: Date) => void
  onMonthChange: (direction: -1 | 1) => void
}) {
  const first = startOfWeek(startOfMonth(date), { weekStartsOn: 1 })
  const days = Array.from({ length: 42 }, (_, index) => addDays(first, index))
  return (
    <div className="mini-calendar">
      <div className="mini-heading"><strong>{formatMonthHeading(date)}</strong><div><button className="icon-button" onClick={() => onMonthChange(-1)} aria-label="Mese precedente"><ArrowLeft size={15} /></button><button className="icon-button" onClick={() => onMonthChange(1)} aria-label="Mese successivo"><ArrowRight size={15} /></button></div></div>
      <div className="mini-grid mini-weekdays">{['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}</div>
      <div className="mini-grid">{days.map((day) => <button key={day.toISOString()} className={`mini-day ${!isSameMonth(day, date) ? 'mini-muted' : ''} ${isSameDay(day, date) ? 'mini-selected' : ''} ${isToday(day) ? 'mini-today' : ''}`} onClick={() => onDateChange(day)}>{format(day, 'd')}</button>)}</div>
    </div>
  )
}
