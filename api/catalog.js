// Catalogo film e serie (TMDb) per Watch-decider.
//
// Modalità:
//   trending  tendenze della settimana
//   new       novità e prossime uscite
//   top       i più votati
//   discover  esplorazione con filtri e ordinamento
//   search    ricerca "intelligente": la frase viene interpretata (tipo, genere,
//             anime, lingua/paese, anno, decennio) e il testo restante viene
//             cercato sia nei titoli sia tra le parole chiave TMDb.
//
// Filtri comuni: type (all|film|serie), genre (id TMDb, "anime" o "western-animation"),
// year, decade (es. 1990), lang (lingua originale ISO 639-1), sort (popularity|rating|recent).

const MOVIE_GENRES = new Set([12, 14, 16, 18, 27, 28, 35, 36, 37, 53, 80, 99, 878, 9648, 10402, 10749, 10751, 10752, 10770])
const TV_GENRES = new Set([16, 18, 35, 37, 80, 99, 9648, 10751, 10759, 10762, 10763, 10764, 10765, 10766, 10767, 10768])
const ANIMATION = 16
const SPECIAL_GENRES = new Set(['anime', 'western-animation'])
const MODES = ['search', 'trending', 'new', 'top', 'discover']
const SORTS = ['popularity', 'rating', 'recent']

// Generi equivalenti tra film e serie: TMDb usa id diversi per alcune categorie TV.
const TV_GENRE_EQUIVALENT = { 28: 10759, 12: 10759, 878: 10765, 14: 10765, 10752: 10768 }
const MOVIE_GENRE_EQUIVALENT = { 10759: 28, 10765: 878, 10768: 10752 }

const normalize = (value) => value.toLocaleLowerCase('it-IT').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Vocabolario della ricerca: frasi (normalizzate) → filtri. Le frasi più lunghe vincono.
const VOCABULARY_GROUPS = [
  [['film', 'films', 'movie', 'movies', 'pellicola', 'pellicole', 'lungometraggio'], { type: 'film', label: 'Film' }],
  [['serie', 'series', 'serie tv', 'telefilm', 'tv show', 'show', 'serial', 'sitcom'], { type: 'serie', label: 'Serie TV' }],
  [['anime', 'animes', 'animu', 'cartoni giapponesi', 'animazione giapponese'], { genre: 'anime', label: 'Anime' }],
  [['cartoni', 'cartone', 'cartoni animati', 'cartone animato', 'animazione', 'animati', 'animato', 'cartoon', 'cartoons', 'animation'], { genre: ANIMATION, label: 'Animazione' }],
  [['azione', 'action', 'combattimenti'], { genre: 28, label: 'Azione' }],
  [['avventura', 'avventure', 'adventure'], { genre: 12, label: 'Avventura' }],
  [['commedia', 'commedie', 'comico', 'comici', 'comedy', 'divertente', 'divertenti'], { genre: 35, label: 'Commedia' }],
  [['drammatico', 'drammatici', 'dramma', 'drama', 'drammi'], { genre: 18, label: 'Drammatico' }],
  [['horror', 'paura', 'spaventoso', 'terrore', 'orrore'], { genre: 27, label: 'Horror' }],
  [['thriller', 'suspense'], { genre: 53, label: 'Thriller' }],
  [['fantascienza', 'sci-fi', 'scifi', 'science fiction', 'fantascientifico'], { genre: 878, label: 'Fantascienza' }],
  [['fantasy', 'fantastico'], { genre: 14, label: 'Fantasy' }],
  [['romantico', 'romantica', 'romantici', 'romance', 'sentimentale', 'amore'], { genre: 10749, label: 'Romantico' }],
  [['crime', 'crimine', 'poliziesco', 'polizieschi', 'giallo', 'gialli', 'mafia', 'gangster'], { genre: 80, label: 'Crime' }],
  [['documentario', 'documentari', 'documentary', 'docuserie'], { genre: 99, label: 'Documentario' }],
  [['mistero', 'misteri', 'mystery', 'investigativo'], { genre: 9648, label: 'Mistero' }],
  [['famiglia', 'family', 'per famiglie', 'per bambini', 'bambini'], { genre: 10751, label: 'Famiglia' }],
  [['guerra', 'war', 'bellico'], { genre: 10752, label: 'Guerra' }],
  [['western', 'cowboy'], { genre: 37, label: 'Western' }],
  [['storico', 'storici', 'storia', 'history', 'in costume'], { genre: 36, label: 'Storico' }],
  [['musical', 'musica', 'music', 'musicale'], { genre: 10402, label: 'Musica' }],
  [['reality', 'reality show'], { genre: 10764, label: 'Reality' }],
  [['giapponese', 'giapponesi', 'japanese', 'giappone', 'jdrama', 'j-drama'], { lang: 'ja', label: 'Giapponese' }],
  [['coreano', 'coreana', 'coreani', 'coreane', 'korean', 'corea', 'kdrama', 'k-drama'], { lang: 'ko', label: 'Coreano' }],
  [['cinese', 'cinesi', 'chinese', 'cdrama', 'c-drama'], { lang: 'zh', label: 'Cinese' }],
  [['italiano', 'italiana', 'italiani', 'italiane', 'italian'], { lang: 'it', label: 'Italiano' }],
  [['francese', 'francesi', 'french'], { lang: 'fr', label: 'Francese' }],
  [['spagnolo', 'spagnola', 'spagnoli', 'spanish'], { lang: 'es', label: 'Spagnolo' }],
  [['tedesco', 'tedesca', 'tedeschi', 'german'], { lang: 'de', label: 'Tedesco' }],
  [['indiano', 'indiana', 'indiani', 'bollywood'], { lang: 'hi', label: 'Hindi' }],
  [['turco', 'turca', 'turchi', 'turkish'], { lang: 'tr', label: 'Turco' }],
  [['inglese', 'english', 'americano', 'americana', 'americani', 'britannico', 'british'], { lang: 'en', label: 'Inglese' }],
]
const VOCABULARY = VOCABULARY_GROUPS
  .flatMap(([phrases, filter]) => phrases.map((phrase) => [normalize(phrase), filter]))
  .sort((a, b) => b[0].split(' ').length - a[0].split(' ').length)

const STOP_WORDS = new Set(['di', 'del', 'della', 'dei', 'degli', 'delle', 'da', 'un', 'una', 'uno', 'il', 'lo', 'la', 'i', 'gli', 'le',
  'con', 'e', 'ed', 'su', 'per', 'in', 'tipo', 'genere', 'the', 'a', 'an', 'of', 'and', 'anni', 'years'])

/** Interpreta una frase di ricerca in filtri e testo libero. */
export function interpretQuery(query) {
  const original = query.toLocaleLowerCase('it-IT').replace(/[^\p{L}\p{N}'\s-]/gu, ' ').split(/\s+/).filter(Boolean)
  const words = original.map(normalize)
  const filters = {}
  const labels = {}
  const rest = []
  for (let index = 0; index < words.length;) {
    const word = words[index]
    const shortDecade = word.match(/^'?(\d0)s?$/)
    const longDecade = word.match(/^(1[89]\d0|20\d0)s$/) ?? (words[index - 1] === 'anni' ? word.match(/^(1[89]\d0|20\d0)$/) : null)
    if (filters.decade === undefined && ((shortDecade && words[index - 1] === 'anni') || (shortDecade && word.endsWith('s')) || longDecade)) {
      const value = longDecade ? Number(longDecade[1]) : Number(shortDecade[1])
      filters.decade = value >= 100 ? value : value >= 20 ? 1900 + value : 2000 + value
      labels.decade = `Anni ${filters.decade >= 2000 ? filters.decade : String(filters.decade).slice(2)}`
      index += 1
      continue
    }
    if (filters.year === undefined && /^(18[7-9]\d|19\d\d|20\d\d|2100)$/.test(word)) {
      filters.year = Number(word)
      labels.year = word
      index += 1
      continue
    }
    const match = VOCABULARY.find(([phrase]) => phrase.split(' ').every((part, offset) => words[index + offset] === part))
    if (match) {
      const [phrase, filter] = match
      const key = Object.keys(filter).find((name) => name !== 'label')
      // Il primo filtro di ogni tipo vince, ma "anime" è più specifico di "animazione".
      if (filters[key] === undefined || (key === 'genre' && filter.genre === 'anime')) {
        filters[key] = filter[key]
        labels[key] = filter.label
      }
      index += phrase.split(' ').length
      continue
    }
    rest.push(index)
    index += 1
  }
  // Il testo libero conserva parole e accenti originali; le parole vuote ai bordi
  // ("film di zombie" → "zombie") vengono tolte.
  while (rest.length && STOP_WORDS.has(words[rest[0]])) rest.shift()
  while (rest.length && STOP_WORDS.has(words[rest[rest.length - 1]])) rest.pop()
  return { filters, labels: Object.values(labels), text: rest.map((position) => original[position]).join(' ') }
}

function sanitizeResult(entry, kind) {
  if (kind !== 'movie' && kind !== 'tv') return null
  if (typeof entry.media_type === 'string' && entry.media_type !== kind) return null
  if (!Number.isSafeInteger(entry.id) || entry.id <= 0) return null
  const genreIds = Array.isArray(entry.genre_ids) ? entry.genre_ids.filter((id) => Number.isSafeInteger(id) && id > 0) : []
  const language = typeof entry.original_language === 'string' && /^[a-z]{2}$/.test(entry.original_language) ? entry.original_language : null
  const title = String(entry.title || entry.name || '').trim().slice(0, 120)
  if (!title) return null
  const date = entry.release_date || entry.first_air_date
  return {
    id: entry.id,
    category: kind === 'movie' ? 'film' : 'serie',
    title,
    original_title: String(entry.original_title || entry.original_name || '').trim().slice(0, 120) || null,
    poster_path: typeof entry.poster_path === 'string' && /^\/[A-Za-z0-9_.-]+$/.test(entry.poster_path) ? entry.poster_path : null,
    release_date: typeof date === 'string' && date ? date.slice(0, 10) : null,
    genre_ids: genreIds,
    original_language: language,
    vote_average: typeof entry.vote_average === 'number' && Number.isFinite(entry.vote_average) ? Math.round(entry.vote_average * 10) / 10 : null,
    overview: typeof entry.overview === 'string' ? entry.overview.trim().slice(0, 400) : '',
    anime: genreIds.includes(ANIMATION) && language === 'ja',
  }
}

function matchesFilters(item, filters) {
  if (filters.type && filters.type !== 'all' && item.category !== filters.type) return false
  const year = item.release_date ? Number(item.release_date.slice(0, 4)) : null
  if (filters.year && year !== filters.year) return false
  if (filters.decade && (year === null || year < filters.decade || year > filters.decade + 9)) return false
  if (filters.lang && item.original_language !== filters.lang) return false
  if (filters.genre === 'anime' && !item.anime) return false
  if (filters.genre === 'western-animation' && (!item.genre_ids.includes(ANIMATION) || item.original_language === 'ja')) return false
  if (typeof filters.genre === 'number') {
    const equivalent = item.category === 'serie' ? TV_GENRE_EQUIVALENT[filters.genre] : MOVIE_GENRE_EQUIVALENT[filters.genre]
    if (!item.genre_ids.includes(filters.genre) && !(equivalent && item.genre_ids.includes(equivalent))) return false
  }
  return true
}

function genreParamFor(kind, genre) {
  if (genre === 'anime' || genre === 'western-animation') return String(ANIMATION)
  if (typeof genre !== 'number') return null
  const valid = kind === 'movie' ? MOVIE_GENRES : TV_GENRES
  if (valid.has(genre)) return String(genre)
  const equivalent = kind === 'movie' ? MOVIE_GENRE_EQUIVALENT[genre] : TV_GENRE_EQUIVALENT[genre]
  return equivalent ? String(equivalent) : 'skip'
}

export async function catalogHandler(req, res, config, fetcher = fetch) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  const respond = (status, data) => {
    res.statusCode = status
    res.end(JSON.stringify(data))
  }
  if (req.method !== 'GET') return respond(405, { error: 'Metodo non supportato.' })
  if (!config.token || !config.supabaseUrl || !config.supabaseKey) return respond(503, { error: 'Catalogo non configurato sul server.' })
  const authorization = req.headers?.authorization
  if (typeof authorization !== 'string' || !/^Bearer \S+$/.test(authorization)) {
    return respond(401, { error: 'Accedi per cercare nel catalogo.' })
  }
  const url = new URL(req.url || '', 'http://localhost')
  const query = url.searchParams.get('query')?.trim() || ''
  const page = Number(url.searchParams.get('page') || 1)
  const mode = url.searchParams.get('mode') || (query ? 'search' : 'discover')
  const mediaType = url.searchParams.get('type') || 'all'
  const yearValue = url.searchParams.get('year') || ''
  const decadeValue = url.searchParams.get('decade') || ''
  const genreValue = url.searchParams.get('genre') || ''
  const lang = url.searchParams.get('lang') || ''
  const sort = url.searchParams.get('sort') || 'popularity'
  const year = yearValue ? Number(yearValue) : null
  const decade = decadeValue ? Number(decadeValue) : null
  const genre = !genreValue ? null : SPECIAL_GENRES.has(genreValue) ? genreValue : Number(genreValue)
  const genreValid = genre === null || SPECIAL_GENRES.has(genre)
    || (Number.isSafeInteger(genre) && (MOVIE_GENRES.has(genre) || TV_GENRES.has(genre)))
  if (!MODES.includes(mode)
    || (mode === 'search' && (query.length < 2 || query.length > 100))
    || (mode !== 'search' && query.length > 0)
    || !['all', 'film', 'serie'].includes(mediaType)
    || !SORTS.includes(sort)
    || (lang && !/^[a-z]{2}$/.test(lang))
    || (yearValue && (!Number.isInteger(year) || year < 1870 || year > 2100))
    || (decadeValue && (!Number.isInteger(decade) || decade < 1870 || decade > 2100 || decade % 10 !== 0))
    || !genreValid || !Number.isInteger(page) || page < 1 || page > 500) {
    return respond(400, { error: 'Ricerca, filtri o pagina non validi.' })
  }

  // Filtri espliciti (dai controlli dell'interfaccia) prevalgono su quelli dedotti dalla frase.
  const interpretation = mode === 'search' ? interpretQuery(query) : { filters: {}, labels: [], text: '' }
  const filters = {
    type: mediaType !== 'all' ? mediaType : interpretation.filters.type ?? 'all',
    genre: genre ?? interpretation.filters.genre ?? null,
    year: year ?? interpretation.filters.year ?? null,
    decade: year ? null : decade ?? interpretation.filters.decade ?? null,
    lang: lang || interpretation.filters.lang || null,
  }
  if (filters.genre === 'anime' && !filters.lang) filters.lang = 'ja'

  try {
    const auth = await fetcher(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { Authorization: authorization, apikey: config.supabaseKey },
      signal: AbortSignal.timeout(8000),
    })
    if (auth.status === 401 || auth.status === 403) return respond(401, { error: 'Sessione non valida o scaduta.' })
    if (!auth.ok) return respond(502, { error: 'Impossibile verificare la sessione.' })

    const requestEndpoint = async (endpoint, extra = {}, requestPage = page) => {
      const params = new URLSearchParams({ page: String(requestPage), language: 'it-IT', include_adult: 'false', ...extra })
      const upstream = new URL(`https://api.themoviedb.org/3${endpoint}?${params}`)
      const response = await fetcher(upstream, {
        headers: { Authorization: `Bearer ${config.token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) throw new Error(`TMDb non disponibile (HTTP ${response.status}).`)
      const payload = await response.json()
      if (!Array.isArray(payload.results)) throw new Error('Risposta TMDb non valida.')
      return payload
    }

    const kinds = filters.type === 'film' ? ['movie'] : filters.type === 'serie' ? ['tv'] : ['movie', 'tv']
    const today = new Date()
    const dateString = (value) => value.toISOString().slice(0, 10)

    /** Interroga /discover per ogni tipo con i filtri correnti. */
    const discover = (discoverMode, extra = {}, requestPage = page) => Promise.all(kinds.map(async (kind) => {
      const isMovie = kind === 'movie'
      const dateField = isMovie ? 'primary_release_date' : 'first_air_date'
      const params = { ...extra }
      const genreParam = genreParamFor(kind, filters.genre)
      if (genreParam === 'skip') return { kind, payload: { results: [], total_pages: 0 } }
      if (genreParam) params.with_genres = genreParam
      if (filters.lang) params.with_original_language = filters.lang
      if (filters.year) params[isMovie ? 'primary_release_year' : 'first_air_date_year'] = String(filters.year)
      if (filters.decade) {
        params[`${dateField}.gte`] = `${filters.decade}-01-01`
        params[`${dateField}.lte`] = `${filters.decade + 9}-12-31`
      }
      if (discoverMode === 'new') {
        params.sort_by = `${dateField}.desc`
        if (!filters.year && !filters.decade) {
          params[`${dateField}.gte`] = dateString(new Date(today.getTime() - 365 * 86_400_000))
          params[`${dateField}.lte`] = dateString(new Date(today.getTime() + 180 * 86_400_000))
        }
      } else if (discoverMode === 'top' || sort === 'rating') {
        params.sort_by = 'vote_average.desc'
        params['vote_count.gte'] = isMovie ? '300' : '150'
      } else if (sort === 'recent') {
        params.sort_by = `${dateField}.desc`
        if (!params[`${dateField}.lte`]) params[`${dateField}.lte`] = dateString(today)
        params['vote_count.gte'] = '20'
      } else {
        params.sort_by = 'popularity.desc'
      }
      return { kind, payload: await requestEndpoint(`/discover/${kind}`, params, requestPage) }
    }))

    const collect = (responses) => responses.flatMap(({ kind, payload }) => payload.results
      .map((entry) => sanitizeResult(entry, kind ?? entry.media_type)))
      .filter((entry) => entry && matchesFilters(entry, filters))
    const pagesOf = (responses) => Math.max(0, ...responses.map(({ payload }) => Number(payload.total_pages) || 0))

    let results = []
    let totalPages = 0
    if (mode === 'trending') {
      const responses = await Promise.all(kinds.map(async (kind) => ({ kind, payload: await requestEndpoint(`/trending/${kind}/week`) })))
      results = collect(responses)
      totalPages = pagesOf(responses)
    } else if (mode === 'search' && !interpretation.text) {
      // La frase è fatta solo di filtri ("anime", "horror coreano 2023"): esplora il catalogo.
      const responses = await discover('discover')
      results = collect(responses)
      totalPages = pagesOf(responses)
    } else if (mode === 'search') {
      const text = interpretation.text
      const searchTitles = async (search, applyYear) => {
        if (filters.type === 'all' && !(applyYear && filters.year)) {
          const payload = await requestEndpoint('/search/multi', { query: search })
          return [{ kind: null, payload }]
        }
        return Promise.all(kinds.map(async (kind) => ({
          kind,
          payload: await requestEndpoint(`/search/${kind}`, {
            query: search,
            ...(applyYear && filters.year ? kind === 'movie' ? { year: String(filters.year) } : { first_air_date_year: String(filters.year) } : {}),
          }),
        })))
      }
      const hasFilters = interpretation.labels.length > 0
      const [byText, byFullQuery, byKeyword] = await Promise.all([
        searchTitles(text, true),
        // Se la frase conteneva parole-filtro, cerca anche il titolo letterale
        // (es. "American Horror Story") senza applicare i filtri dedotti.
        hasFilters ? searchTitles(query, false) : Promise.resolve([]),
        // Parole chiave TMDb ("zombie", "viaggi nel tempo", "samurai"…).
        text.length >= 3
          ? requestEndpoint('/search/keyword', { query: text }, 1).then(async (payload) => {
            const ids = payload.results.filter((entry) => Number.isSafeInteger(entry.id)).slice(0, 3).map((entry) => entry.id)
            return ids.length ? discover('discover', { with_keywords: ids.join('|') }) : []
          }).catch(() => [])
          : Promise.resolve([]),
      ])
      const literal = byFullQuery.flatMap(({ kind, payload }) => payload.results.map((entry) => sanitizeResult(entry, kind ?? entry.media_type)))
        .filter((entry) => entry && (filters.type === 'all' || entry.category === filters.type))
      results = [...collect(byText), ...literal, ...collect(byKeyword)]
      totalPages = Math.max(pagesOf(byText), pagesOf(byFullQuery), pagesOf(byKeyword))
    } else {
      const responses = await discover(mode)
      results = collect(responses)
      totalPages = pagesOf(responses)
    }

    const seen = new Set()
    results = results.filter((entry) => {
      const key = `${entry.category}-${entry.id}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    if (mode === 'search') {
      // Prima i titoli che contengono la frase cercata (o il testo libero), poi il resto
      // nell'ordine di rilevanza di TMDb.
      const fullQuery = normalize(query)
      const freeText = normalize(interpretation.text)
      const rank = (entry) => {
        const titles = [entry.title, entry.original_title ?? ''].map(normalize)
        if (titles.some((title) => title === fullQuery)) return 0
        if (titles.some((title) => title.includes(fullQuery))) return 1
        if (freeText && titles.some((title) => title.includes(freeText))) return 2
        return 3
      }
      results = results.map((entry, index) => ({ entry, index, rank: rank(entry) }))
        .sort((a, b) => a.rank - b.rank || a.index - b.index)
        .map(({ entry }) => entry)
    }
    return respond(200, {
      results,
      page,
      total_pages: Math.min(totalPages, 500),
      ...(mode === 'search' ? { interpretation: { text: interpretation.text, labels: interpretation.labels } } : {}),
    })
  } catch (error) {
    console.error('Errore nella ricerca TMDb:', error instanceof Error ? error.message : 'errore sconosciuto')
    return respond(502, { error: error instanceof Error ? error.message : 'Impossibile contattare TMDb. Riprova.' })
  }
}

export default function handler(req, res) {
  return catalogHandler(req, res, {
    token: process.env.TMDB_READ_ACCESS_TOKEN,
    supabaseUrl: process.env.VITE_SUPABASE_URL,
    supabaseKey: process.env.VITE_SUPABASE_ANON_KEY,
  })
}
