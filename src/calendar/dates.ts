import { format } from 'date-fns'
import { it } from 'date-fns/locale'

export const HOURS = Array.from({ length: 24 }, (_, index) => index)
export const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'))

export function localDateTime(value: Date) {
  const offset = value.getTimezoneOffset() * 60_000
  return new Date(value.getTime() - offset).toISOString().slice(0, 16)
}

export function getDefaultTimes(day: Date) {
  const start = new Date(day)
  start.setHours(9, 0, 0, 0)
  const end = new Date(day)
  end.setHours(10, 0, 0, 0)
  return { starts_at: localDateTime(start), ends_at: localDateTime(end) }
}

export function formatMonthHeading(date: Date) {
  const value = format(date, 'MMMM yyyy', { locale: it })
  return value.charAt(0).toLocaleUpperCase('it-IT') + value.slice(1)
}

export function dateAtDayMinute(day: Date, minuteOfDay: number) {
  const result = new Date(day)
  result.setHours(0, 0, 0, 0)
  result.setMinutes(minuteOfDay)
  return result
}

export function wallMinutesFromDay(day: Date, value: Date) {
  const dateDelta = Math.round((new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
    - new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()) / 86_400_000)
  return dateDelta * 1440 + value.getHours() * 60 + value.getMinutes()
}
