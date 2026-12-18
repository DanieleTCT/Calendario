import { Check } from 'lucide-react'
import { MEMBER_COLORS, type CalendarViewPreferences, type CalendarItem, type CalendarMember } from '../types'
import { itemPalettes, defaultCategoryStyles, memberDisplayName } from './model'

export function CalendarItemChip({
  item,
  members,
  categoryStyles,
  canEditItem,
  onEdit,
  onToggleTask,
  compact = false,
}: {
  item: CalendarItem
  members: CalendarMember[]
  categoryStyles: CalendarViewPreferences['category_styles']
  canEditItem: (item: CalendarItem) => boolean
  onEdit: (item: CalendarItem) => void
  onToggleTask: (item: CalendarItem) => void
  compact?: boolean
}) {
  const person = members.find((member) => member.user_id === (item.assignee_id ?? item.created_by))
    ?? members.find((member) => member.user_id === item.created_by)
  const categoryStyle = categoryStyles?.[item.item_type] ?? defaultCategoryStyles[item.item_type]
  const palette = itemPalettes[categoryStyle.color]
  return (
    <div
      className={`item-chip event-${item.item_type} event-texture-${categoryStyle.texture} event-person-border-${person?.style_border ?? 'solid'} ${item.completed ? 'item-completed' : ''} ${compact ? 'item-chip-compact' : ''}`}
      style={{ backgroundColor: palette.background, color: palette.foreground, borderLeftColor: person ? MEMBER_COLORS[person.color] : palette.foreground }}
      title={`${item.title}${person ? ` · ${memberDisplayName(person)}` : ''}${item.tags?.length ? ` · ${item.tags.map((tag) => `#${tag}`).join(' ')}` : ''}`}
    >
      {item.item_type === 'task' ? (
        <button className="task-check" disabled={!canEditItem(item)} onClick={(event) => { event.stopPropagation(); void onToggleTask(item) }} aria-label={item.completed ? 'Segna come da fare' : 'Segna come completata'}>
          {item.completed && <Check size={11} />}
        </button>
      ) : <span className="item-time-dot" />}
      {person && <span className="assigned-color-dot" style={{ backgroundColor: MEMBER_COLORS[person.color] }} />}
      <button className="item-title" onClick={() => onEdit(item)} title={item.title}>{item.title}</button>
      {item.tags?.[0] && <span className="item-tag-label">#{item.tags[0]}</span>}
    </div>
  )
}
