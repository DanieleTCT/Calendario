import { type CategoryAppearance, type CalendarViewPreferences, type CalendarItem, type CalendarItemType, type CalendarMember, type InterfaceTheme, type MemberColor, type EventTexture } from '../types'

export type ItemFilter = 'all' | CalendarItemType
export type GoogleCalendarEventRow = {
  id: string
  user_id: string
  calendar_id: string
  title: string
  description: string
  starts_at: string
  ends_at: string
  start_date: string | null
  end_date: string | null
  all_day: boolean
  tags: string[]
  source_url: string | null
}

export function googleEventAsCalendarItem(row: GoogleCalendarEventRow): CalendarItem {
  const localDateStart = (value: string | null) => {
    if (!value) return row.starts_at
    const [year, month, day] = value.slice(0, 10).split('-').map(Number)
    return new Date(year, month - 1, day).toISOString()
  }
  return {
    id: row.id,
    calendar_id: row.calendar_id,
    title: row.title,
    description: row.description,
    item_type: 'event',
    starts_at: row.all_day ? localDateStart(row.start_date) : row.starts_at,
    ends_at: row.all_day ? localDateStart(row.end_date) : row.ends_at,
    all_day: row.all_day,
    completed: false,
    assignee_id: row.user_id,
    created_by: row.user_id,
    visibility: 'private',
    visible_to: [],
    editable_by: [],
    tags: row.tags,
    source_provider: 'google',
    source_url: row.source_url,
  }
}

export const itemLabels: Record<CalendarItemType, string> = {
  event: 'Evento',
  task: 'Task',
  lesson: 'Lezione',
}

export const itemTypes: CalendarItemType[] = ['event', 'task', 'lesson']
export const memberColorOptions: Array<[MemberColor, string]> = [
  ['violet', 'Viola'], ['blue', 'Blu'], ['coral', 'Corallo'],
  ['green', 'Verde'], ['amber', 'Ambra'], ['pink', 'Rosa'],
]

export const eventTextures: Array<[EventTexture, string]> = [
  ['plain', 'Tinta unita'], ['stripes', 'Righe'], ['dots', 'Punti'], ['grid', 'Griglia'],
]

export const itemPalettes: Record<MemberColor, { background: string; foreground: string }> = {
  violet: { background: '#f0efff', foreground: '#514bb1' },
  blue: { background: '#eef2ff', foreground: '#43569b' },
  coral: { background: '#fff0ed', foreground: '#9b5146' },
  green: { background: '#e9f7f2', foreground: '#327b69' },
  amber: { background: '#fff5e8', foreground: '#946126' },
  pink: { background: '#fff0f8', foreground: '#984d7e' },
}

export const defaultCategoryStyles: Record<CalendarItemType, CategoryAppearance> = {
  event: { color: 'blue', texture: 'plain' },
  task: { color: 'green', texture: 'dots' },
  lesson: { color: 'amber', texture: 'stripes' },
}

export const defaultInterfaceTheme: InterfaceTheme = { mode: 'light', accent: 'violet', density: 'comfortable' }

export function isMemberColor(value: unknown): value is MemberColor {
  return typeof value === 'string' && memberColorOptions.some(([color]) => color === value)
}

export function isEventTexture(value: unknown): value is EventTexture {
  return typeof value === 'string' && eventTextures.some(([texture]) => texture === value)
}

export function normalizeInterfaceTheme(value: unknown): InterfaceTheme {
  if (!value || typeof value !== 'object') return defaultInterfaceTheme
  const theme = value as Partial<InterfaceTheme>
  return {
    mode: theme.mode === 'dark' ? 'dark' : 'light',
    accent: isMemberColor(theme.accent) ? theme.accent : defaultInterfaceTheme.accent,
    density: theme.density === 'compact' ? 'compact' : 'comfortable',
  }
}

export function defaultViewPreferences(calendarId: string, userId: string): CalendarViewPreferences {
  return { calendar_id: calendarId, user_id: userId, hidden_item_ids: [], hidden_member_ids: [], category_styles: defaultCategoryStyles }
}

export function normalizeViewPreferences(value: unknown, calendarId: string, userId: string): CalendarViewPreferences {
  const defaults = defaultViewPreferences(calendarId, userId)
  if (!value || typeof value !== 'object') return defaults
  const row = value as Partial<CalendarViewPreferences>
  const styles: CalendarViewPreferences['category_styles'] = { ...defaultCategoryStyles }
  for (const type of itemTypes) {
    const style = row.category_styles?.[type]
    if (style && isMemberColor(style.color) && isEventTexture(style.texture)) {
      styles[type] = { color: style.color, texture: style.texture }
    }
  }
  return {
    ...defaults,
    hidden_item_ids: Array.isArray(row.hidden_item_ids) ? row.hidden_item_ids.filter((id): id is string => typeof id === 'string') : [],
    hidden_member_ids: Array.isArray(row.hidden_member_ids) ? row.hidden_member_ids.filter((id): id is string => typeof id === 'string') : [],
    category_styles: styles,
  }
}

export function memberDisplayName(member: CalendarMember) {
  return member.display_name.trim() || 'Membro'
}

export function memberInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toLocaleUpperCase('it-IT')
}
