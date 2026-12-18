import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, PointerEvent } from 'react'
import { format, isSameDay, isToday, parseISO } from 'date-fns'
import { it } from 'date-fns/locale'
import { MEMBER_COLORS, type CategoryAppearance, type CalendarViewPreferences, type CalendarItem, type CalendarMember } from '../types'
import { CalendarItemChip } from './CalendarItemChip'
import { HOURS, dateAtDayMinute, wallMinutesFromDay } from './dates'
import { itemPalettes, defaultCategoryStyles } from './model'

const DEFAULT_WEEK_HOUR_HEIGHT = 24
const MIN_WEEK_HOUR_HEIGHT = 20
const MAX_WEEK_HOUR_HEIGHT = 44

export function WeekCalendar({
  days,
  items,
  members,
  categoryStyles,
  canEditItem,
  onCreate,
  onCreateTimedDraft,
  onEdit,
  onToggleTask,
  onUpdateTime,
}: {
  days: Date[]
  items: CalendarItem[]
  members: CalendarMember[]
  categoryStyles: CalendarViewPreferences['category_styles']
  canEditItem: (item: CalendarItem) => boolean
  onCreate: (day: Date) => void
  onCreateTimedDraft: (day: Date, minuteOfDay: number) => void
  onEdit: (item: CalendarItem) => void
  onToggleTask: (item: CalendarItem) => void
  onUpdateTime: (item: CalendarItem, startsAt: Date, endsAt: Date) => Promise<void>
}) {
  const timedItems = items.filter((item) => !item.all_day && item.item_type !== 'task')
  const allDayItems = items.filter((item) => item.all_day || item.item_type === 'task')
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [hourHeight, setHourHeight] = useState(DEFAULT_WEEK_HOUR_HEIGHT)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const updateHourHeight = () => {
      const available = element.clientHeight - 16
      if (available <= 0) return
      const next = Math.max(MIN_WEEK_HOUR_HEIGHT, Math.min(MAX_WEEK_HOUR_HEIGHT, Math.floor(available / 24)))
      setHourHeight((current) => (current === next ? current : next))
    }
    updateHourHeight()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateHourHeight)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="week-calendar" style={{ '--week-hour-height': `${hourHeight}px` } as CSSProperties}>
      <div className="week-header">
        <div className="time-gutter-header">GMT{format(new Date(), 'xxx')}</div>
        {days.map((day) => <div key={day.toISOString()} className={`day-heading ${isToday(day) ? 'day-heading-today' : ''}`}><span>{format(day, 'EEE', { locale: it }).toLocaleUpperCase('it-IT')}</span><strong>{format(day, 'd')}</strong></div>)}
      </div>
      <div className="all-day-row">
        <div className="all-day-label">Tutto<br />il giorno</div>
        {days.map((day) => <div className="all-day-cell" key={day.toISOString()} onDoubleClick={() => onCreate(day)}>
          {allDayItems.filter((item) => isSameDay(parseISO(item.starts_at), day)).map((item) => <CalendarItemChip key={item.id} item={item} members={members} categoryStyles={categoryStyles} canEditItem={canEditItem} onEdit={onEdit} onToggleTask={onToggleTask} compact />)}
        </div>)}
      </div>
      <div className="week-scroll" ref={scrollRef}>
        <div className="time-column">
          {HOURS.map((hour) => <div className="time-label" key={hour}>{format(new Date(2020, 0, 1, hour), 'HH:mm')}</div>)}
          <div className="time-label time-label-end">24:00</div>
        </div>
        <div className="week-grid">
          {days.map((day) => {
            const dayStart = new Date(day)
            dayStart.setHours(0, 0, 0, 0)
            const dayEnd = new Date(dayStart)
            dayEnd.setDate(dayEnd.getDate() + 1)
            const isTodayColumn = isToday(day)
            const currentHour = now.getHours()
            const nowTop = (currentHour * 60 + now.getMinutes()) / 60 * hourHeight
            const dayItems = timedItems.filter((item) => {
              const startsAt = parseISO(item.starts_at)
              const endsAt = parseISO(item.ends_at)
              return startsAt < dayEnd && endsAt > dayStart
            })

            return <div
              className={`day-column ${isTodayColumn ? 'day-column-today' : ''}`}
              key={day.toISOString()}
              onDoubleClick={(event) => {
                if (event.target instanceof Element && event.target.closest('.week-event')) return
                const rect = event.currentTarget.getBoundingClientRect()
                const offset = Math.max(0, Math.min(rect.height, event.clientY - rect.top))
                const minuteOfDay = Math.min(23 * 60 + 45, Math.floor(offset / hourHeight * 4) * 15)
                onCreateTimedDraft(day, minuteOfDay)
              }}
            >
              {HOURS.map((hour) => <div className={`hour-cell ${isTodayColumn && hour === currentHour ? 'hour-cell-current' : ''}`} key={hour} />)}
              {isTodayColumn && (
                <div className="current-time-line" style={{ top: `${nowTop}px` }} aria-hidden="true">
                  <span className="current-time-dot" />
                </div>
              )}
              {dayItems.map((item) => {
                const startsAt = parseISO(item.starts_at)
                const endsAt = parseISO(item.ends_at)
                const startsToday = isSameDay(startsAt, day)
                const segmentStartMinute = startsToday ? startsAt.getHours() * 60 + startsAt.getMinutes() : 0
                const segmentEndMinute = endsAt >= dayEnd ? 1440 : endsAt.getHours() * 60 + endsAt.getMinutes()
                const startTime = startsToday ? startsAt : dayStart
                const endTime = endsAt >= dayEnd ? dayEnd : endsAt
                const height = Math.max(15, segmentEndMinute - segmentStartMinute) / 60 * hourHeight
                const person = members.find((member) => member.user_id === (item.assignee_id ?? item.created_by))
                  ?? members.find((member) => member.user_id === item.created_by)
                return <TimedCalendarEvent
                  key={item.id}
                  item={item}
                  day={day}
                  hourHeight={hourHeight}
                  top={segmentStartMinute / 60 * hourHeight}
                  height={height}
                  startLabel={format(startTime, 'HH:mm')}
                  endLabel={endsAt >= dayEnd ? '24:00' : format(endTime, 'HH:mm')}
                  categoryStyle={categoryStyles?.[item.item_type] ?? defaultCategoryStyles[item.item_type]}
                  borderColor={person ? MEMBER_COLORS[person.color] : undefined}
                  personBorder={person?.style_border ?? 'solid'}
                  canMove={startsToday && canEditItem(item)}
                  onEdit={onEdit}
                  onUpdateTime={onUpdateTime}
                />
              })}
            </div>
          })}
        </div>
      </div>
    </div>
  )
}

function TimedCalendarEvent({
  item,
  day,
  hourHeight,
  top,
  height,
  categoryStyle,
  startLabel,
  endLabel,
  borderColor,
  personBorder,
  canMove,
  onEdit,
  onUpdateTime,
}: {
  item: CalendarItem
  day: Date
  hourHeight: number
  top: number
  height: number
  categoryStyle: CategoryAppearance
  startLabel: string
  endLabel: string
  borderColor?: string
  personBorder: CalendarMember['style_border']
  canMove: boolean
  onEdit: (item: CalendarItem) => void
  onUpdateTime: (item: CalendarItem, startsAt: Date, endsAt: Date) => Promise<void>
}) {
  const [preview, setPreview] = useState<{ startsAt: Date; endsAt: Date } | null>(null)
  const gesture = useRef<{
    pointerId: number
    mode: 'move' | 'start' | 'end'
    clientY: number
    startMinute: number
    endMinute: number
    moved: boolean
  } | null>(null)
  const suppressClick = useRef(false)
  const startsAt = preview?.startsAt ?? parseISO(item.starts_at)
  const endsAt = preview?.endsAt ?? parseISO(item.ends_at)

  const beginGesture = (event: PointerEvent<HTMLElement>, mode: 'move' | 'start' | 'end') => {
    if (!canMove || event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = {
      pointerId: event.pointerId,
      mode,
      clientY: event.clientY,
      startMinute: wallMinutesFromDay(day, startsAt),
      endMinute: wallMinutesFromDay(day, endsAt),
      moved: false,
    }
  }

  const moveGesture = (event: PointerEvent<HTMLDivElement>) => {
    const active = gesture.current
    if (!active || active.pointerId !== event.pointerId) return
    const delta = Math.round((event.clientY - active.clientY) / hourHeight * 4) * 15
    if (delta === 0) return
    active.moved = true
    let startMinute = active.startMinute
    let endMinute = active.endMinute
    if (active.mode === 'move') {
      const duration = active.endMinute - active.startMinute
      startMinute = Math.max(0, Math.min(1425, active.startMinute + delta))
      endMinute = startMinute + duration
    } else if (active.mode === 'start') {
      startMinute = Math.max(0, Math.min(1425, active.endMinute - 15, active.startMinute + delta))
    } else {
      endMinute = Math.max(active.startMinute + 15, Math.min(1440, active.endMinute + delta))
    }
    setPreview({ startsAt: dateAtDayMinute(day, startMinute), endsAt: dateAtDayMinute(day, endMinute) })
  }

  const endGesture = (event: PointerEvent<HTMLDivElement>) => {
    const active = gesture.current
    if (!active || active.pointerId !== event.pointerId) return
    gesture.current = null
    if (!active.moved || !preview) {
      setPreview(null)
      return
    }
    suppressClick.current = true
    const next = preview
    setPreview(null)
    void onUpdateTime(item, next.startsAt, next.endsAt).finally(() => setPreview(null))
  }

  const selectEvent = () => {
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    onEdit(item)
  }
  const adjustEdge = (edge: 'start' | 'end', event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    const startMinute = wallMinutesFromDay(day, startsAt)
    const endMinute = wallMinutesFromDay(day, endsAt)
    if (edge === 'start' && startMinute >= 15) {
      void onUpdateTime(item, dateAtDayMinute(day, startMinute - 15), endsAt)
    } else if (edge === 'end' && endMinute < 1440) {
      void onUpdateTime(item, startsAt, dateAtDayMinute(day, endMinute + 15))
    }
  }
  const timeLabel = preview
    ? `${format(startsAt, 'HH:mm')} – ${wallMinutesFromDay(day, endsAt) >= 1440 ? '24:00' : format(endsAt, 'HH:mm')}`
    : `${startLabel} – ${endLabel}`
  const palette = itemPalettes[categoryStyle.color]

  return <div
    className={`week-event event-${item.item_type} event-texture-${categoryStyle.texture} event-person-border-${personBorder} ${item.id.startsWith('draft:') ? 'week-event-draft' : ''} ${preview ? 'week-event-dragging' : ''}`}
    style={{
      top: `${preview ? wallMinutesFromDay(day, preview.startsAt) / 60 * hourHeight : top}px`,
      height: `${preview ? (wallMinutesFromDay(day, preview.endsAt) - wallMinutesFromDay(day, preview.startsAt)) / 60 * hourHeight : height}px`,
      borderLeftColor: borderColor ?? palette.foreground,
      backgroundColor: palette.background,
      color: palette.foreground,
      borderLeftStyle: personBorder,
    }}
    title={`${item.title}${item.tags?.length ? ` · ${item.tags.map((tag) => `#${tag}`).join(' ')}` : ''}, ${startLabel}–${endLabel}.`}
    role="group"
    aria-label={`${item.title}, ${startLabel}–${endLabel}`}
    onPointerDown={(event) => beginGesture(event, 'move')}
    onPointerMove={moveGesture}
    onPointerUp={endGesture}
    onPointerCancel={() => { gesture.current = null; setPreview(null) }}
    onClick={selectEvent}
  >
    <button type="button" className="event-resize-handle event-resize-start" aria-label="Bordo superiore: anticipa di 15 minuti; trascina per ridimensionare" onPointerDown={(event) => beginGesture(event, 'start')} onClick={(event) => adjustEdge('start', event)} />
    <button type="button" className="week-event-title" onClick={(event) => { event.stopPropagation(); selectEvent() }}>{item.title}</button>
    <span className="week-event-time">{timeLabel}{item.id.startsWith('draft:') ? ' · bozza' : ''}</span>
    {item.tags?.length > 0 && <span className="week-event-tags">{item.tags.slice(0, 2).map((tag) => `#${tag}`).join(' ')}</span>}
    <button type="button" className="event-resize-handle event-resize-end" aria-label="Bordo inferiore: allunga di 15 minuti; trascina per ridimensionare" onPointerDown={(event) => beginGesture(event, 'end')} onClick={(event) => adjustEdge('end', event)} />
  </div>
}
