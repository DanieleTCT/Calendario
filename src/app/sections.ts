import { useCallback, useEffect, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { CalendarDays, Clock3, Eye, Music2, Settings2 } from 'lucide-react'

export type SectionId = 'calendar' | 'schedules' | 'google-calendar' | 'media' | 'watch' | 'profile'

export type SectionGroup = 'main' | 'organize' | 'leisure' | 'account'

export interface SectionDefinition {
  id: SectionId
  /** Segmento usato nell'URL: `#/<slug>`. */
  slug: string
  label: string
  /** Breve descrizione mostrata sotto il titolo della pagina. */
  description: string
  icon: LucideIcon
  group: SectionGroup
}

export const SECTIONS: readonly SectionDefinition[] = [
  {
    id: 'calendar',
    slug: 'calendario',
    label: 'Calendario',
    description: 'Eventi, task e lezioni condivisi.',
    icon: CalendarDays,
    group: 'main',
  },
  {
    id: 'schedules',
    slug: 'orari',
    label: 'Orari universitari',
    description: 'Collega i feed iCalendar dei tuoi corsi e importa le lezioni.',
    icon: Clock3,
    group: 'organize',
  },
  {
    id: 'google-calendar',
    slug: 'google-calendar',
    label: 'Google Calendar',
    description: 'Mostra i tuoi calendari Google in sola lettura, visibili solo a te.',
    icon: CalendarDays,
    group: 'organize',
  },
  {
    id: 'media',
    slug: 'audio',
    label: 'Audio player',
    description: 'Musica, file, dirette e chiamate con le persone dello spazio.',
    icon: Music2,
    group: 'leisure',
  },
  {
    id: 'watch',
    slug: 'watch',
    label: 'Watch-decider',
    description: 'Scegliete insieme cosa guardare votando i titoli.',
    icon: Eye,
    group: 'leisure',
  },
  {
    id: 'profile',
    slug: 'profilo',
    label: 'Profilo',
    description: 'Il tuo nome, il tuo Mii, l’aspetto dell’app e le persone dei tuoi calendari.',
    icon: Settings2,
    group: 'account',
  },
]

export const SECTION_GROUP_LABELS: Record<Exclude<SectionGroup, 'main' | 'account'>, string> = {
  organize: 'Organizza',
  leisure: 'Tempo libero',
}

const DEFAULT_SECTION: SectionId = 'calendar'

export function getSection(id: SectionId): SectionDefinition {
  return SECTIONS.find((section) => section.id === id) ?? SECTIONS[0]
}

export function sectionFromHash(hash: string): SectionId {
  const slug = hash.replace(/^#\/?/, '').split(/[/?]/)[0]
  return SECTIONS.find((section) => section.slug === slug)?.id ?? DEFAULT_SECTION
}

export function sectionHash(id: SectionId) {
  return `#/${getSection(id).slug}`
}

/**
 * Sezione attiva sincronizzata con l'hash dell'URL, così il ricaricamento
 * mantiene la pagina e i pulsanti avanti/indietro del browser funzionano.
 */
export function useHashSection() {
  const [section, setSectionState] = useState<SectionId>(() => sectionFromHash(window.location.hash))

  useEffect(() => {
    const onHashChange = () => setSectionState(sectionFromHash(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const setSection = useCallback((id: SectionId) => {
    const hash = sectionHash(id)
    if (window.location.hash !== hash) window.location.hash = hash
    setSectionState(id)
  }, [])

  return [section, setSection] as const
}
