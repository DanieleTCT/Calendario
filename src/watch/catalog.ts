import { supabase } from '../lib/supabase'

export type CatalogType = 'all' | 'film' | 'serie'
export type CatalogSort = 'popularity' | 'rating' | 'recent'
export type CatalogMode = 'search' | 'trending' | 'new' | 'top' | 'discover'

export interface CatalogItem {
  id: number
  category: 'film' | 'serie'
  title: string
  original_title: string | null
  poster_path: string | null
  release_date: string | null
  genre_ids: number[]
  original_language: string | null
  vote_average: number | null
  overview: string
  anime: boolean
}

export interface CatalogFilters {
  type: CatalogType
  /** Id genere TMDb, oppure 'anime' / 'western-animation'. Vuoto = tutti. */
  genre: string
  year: string
  decade: string
  lang: string
  sort: CatalogSort
}

export const EMPTY_FILTERS: CatalogFilters = { type: 'all', genre: '', year: '', decade: '', lang: '', sort: 'popularity' }

export interface CatalogCollection {
  id: string
  label: string
  mode: Exclude<CatalogMode, 'search'>
  /** Filtri imposti dalla raccolta (es. Anime). */
  preset?: Partial<CatalogFilters>
  /** Se l'ordinamento scelto dall'utente ha effetto. */
  sortable: boolean
}

export const COLLECTIONS: CatalogCollection[] = [
  { id: 'trending', label: 'In tendenza', mode: 'trending', sortable: false },
  { id: 'new', label: 'Novità e in arrivo', mode: 'new', sortable: false },
  { id: 'top', label: 'Più votati', mode: 'top', sortable: false },
  { id: 'popular', label: 'Popolari', mode: 'discover', sortable: true },
  { id: 'anime', label: 'Anime', mode: 'discover', preset: { genre: 'anime' }, sortable: true },
  { id: 'animation', label: 'Animazione', mode: 'discover', preset: { genre: 'western-animation' }, sortable: true },
  { id: 'kdrama', label: 'K-drama', mode: 'discover', preset: { type: 'serie', lang: 'ko', genre: '18' }, sortable: true },
  { id: 'documentary', label: 'Documentari', mode: 'discover', preset: { genre: '99' }, sortable: true },
]

export const GENRES: { value: string; label: string; only?: 'film' | 'serie' }[] = [
  { value: 'anime', label: 'Anime (animazione giapponese)' },
  { value: 'western-animation', label: 'Animazione occidentale' },
  { value: '16', label: 'Animazione (tutta)' },
  { value: '28', label: 'Azione' },
  { value: '12', label: 'Avventura' },
  { value: '35', label: 'Commedia' },
  { value: '80', label: 'Crime' },
  { value: '99', label: 'Documentario' },
  { value: '18', label: 'Drammatico' },
  { value: '10751', label: 'Famiglia' },
  { value: '14', label: 'Fantasy' },
  { value: '878', label: 'Fantascienza' },
  { value: '10752', label: 'Guerra' },
  { value: '27', label: 'Horror', only: 'film' },
  { value: '9648', label: 'Mistero' },
  { value: '10402', label: 'Musica', only: 'film' },
  { value: '10749', label: 'Romantico', only: 'film' },
  { value: '36', label: 'Storico', only: 'film' },
  { value: '53', label: 'Thriller', only: 'film' },
  { value: '37', label: 'Western' },
  { value: '10762', label: 'Bambini', only: 'serie' },
  { value: '10764', label: 'Reality', only: 'serie' },
  { value: '10766', label: 'Soap', only: 'serie' },
  { value: '10767', label: 'Talk show', only: 'serie' },
]

export const LANGUAGES: { value: string; label: string }[] = [
  { value: 'ja', label: 'Giapponese' },
  { value: 'ko', label: 'Coreano' },
  { value: 'zh', label: 'Cinese' },
  { value: 'en', label: 'Inglese' },
  { value: 'it', label: 'Italiano' },
  { value: 'fr', label: 'Francese' },
  { value: 'es', label: 'Spagnolo' },
  { value: 'de', label: 'Tedesco' },
  { value: 'hi', label: 'Hindi' },
  { value: 'tr', label: 'Turco' },
]

export const DECADES = ['2020', '2010', '2000', '1990', '1980', '1970', '1960', '1950']

const GENRE_NAMES: Record<number, string> = {
  12: 'Avventura', 14: 'Fantasy', 16: 'Animazione', 18: 'Drammatico', 27: 'Horror', 28: 'Azione', 35: 'Commedia',
  36: 'Storico', 37: 'Western', 53: 'Thriller', 80: 'Crime', 99: 'Documentario', 878: 'Fantascienza', 9648: 'Mistero',
  10402: 'Musica', 10749: 'Romantico', 10751: 'Famiglia', 10752: 'Guerra', 10759: 'Azione e avventura', 10762: 'Bambini',
  10763: 'Notizie', 10764: 'Reality', 10765: 'Fantascienza e fantasy', 10766: 'Soap', 10767: 'Talk show',
  10768: 'Guerra e politica', 10770: 'Film TV',
}

export function genreNames(item: Pick<CatalogItem, 'genre_ids' | 'anime'>) {
  return item.genre_ids.flatMap((id) => {
    if (id === 16 && item.anime) return ['Anime']
    return GENRE_NAMES[id] ? [GENRE_NAMES[id]] : []
  })
}

export function posterUrl(path: string | null, size: 'w185' | 'w342' = 'w342') {
  return path && /^\/[A-Za-z0-9_.-]+$/.test(path) ? `https://image.tmdb.org/t/p/${size}${path}` : null
}

export interface CatalogPage {
  results: CatalogItem[]
  page: number
  totalPages: number
  labels: string[]
  text: string
}

export async function fetchCatalog(mode: CatalogMode, filters: CatalogFilters, page: number, query = '', signal?: AbortSignal): Promise<CatalogPage> {
  if (!supabase) throw new Error('Servizio non configurato.')
  const { data, error } = await supabase.auth.getSession()
  if (error) throw new Error(error.message)
  if (!data.session) throw new Error('Accedi per cercare nel catalogo.')
  const params = new URLSearchParams({ mode, type: filters.type, page: String(page) })
  if (mode === 'search') params.set('query', query.trim())
  if (filters.genre) params.set('genre', filters.genre)
  if (filters.year) params.set('year', filters.year)
  else if (filters.decade) params.set('decade', filters.decade)
  if (filters.lang) params.set('lang', filters.lang)
  if (filters.sort !== 'popularity') params.set('sort', filters.sort)
  const response = await fetch(`/api/catalog?${params}`, {
    headers: { Authorization: `Bearer ${data.session.access_token}` },
    signal,
  })
  const payload = await response.json()
  if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : 'Ricerca non riuscita.')
  if (!Array.isArray(payload.results)) throw new Error('Risposta del catalogo non valida.')
  return {
    results: payload.results as CatalogItem[],
    page: Number(payload.page) || page,
    totalPages: Number(payload.total_pages) || 0,
    labels: Array.isArray(payload.interpretation?.labels) ? payload.interpretation.labels : [],
    text: typeof payload.interpretation?.text === 'string' ? payload.interpretation.text : '',
  }
}
