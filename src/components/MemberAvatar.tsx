import { MiiPortrait } from '../profile/mii'
import { MEMBER_COLORS, type CalendarMember, type MiiConfig } from '../types'
import { memberDisplayName, memberInitials } from '../calendar/model'

export function MemberAvatar({ member, mii, small = false }: { member: CalendarMember; mii?: MiiConfig | null; small?: boolean }) {
  const name = memberDisplayName(member)
  return (
    <span
      className={`person-avatar ${small ? 'person-avatar-small' : ''}`}
      style={mii ? undefined : { backgroundColor: MEMBER_COLORS[member.color] ?? MEMBER_COLORS.violet }}
      aria-label={name}
    >
      {mii ? <MiiPortrait config={mii} label={name} /> : memberInitials(name)}
    </span>
  )
}
