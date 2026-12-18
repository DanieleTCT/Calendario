import { HOURS, MINUTES } from './dates'

export function DateTime24Input({
  value,
  onChange,
  required = false,
  showTime = true,
}: {
  value: string
  onChange: (next: string) => void
  required?: boolean
  showTime?: boolean
}) {
  const datePart = value.slice(0, 10)
  const timePart = value.slice(11, 16) || '09:00'
  const hourPart = timePart.slice(0, 2)
  const minutePart = timePart.slice(3, 5)

  return (
    <div className="datetime-24-group">
      <input
        type="date"
        value={datePart}
        onChange={(event) => onChange(`${event.target.value}T${hourPart}:${minutePart}`)}
        required={required}
      />
      {showTime && (
        <div className="time-24-selects" aria-label="Orario (formato 24 ore)">
          <select
            aria-label="Ora"
            value={hourPart}
            onChange={(event) => onChange(`${datePart}T${event.target.value}:${minutePart}`)}
          >
            {HOURS.map((hour) => {
              const label = String(hour).padStart(2, '0')
              return <option key={label} value={label}>{label}</option>
            })}
          </select>
          <span>:</span>
          <select
            aria-label="Minuti"
            value={minutePart}
            onChange={(event) => onChange(`${datePart}T${hourPart}:${event.target.value}`)}
          >
            {MINUTES.map((minute) => <option key={minute} value={minute}>{minute}</option>)}
          </select>
        </div>
      )}
    </div>
  )
}
