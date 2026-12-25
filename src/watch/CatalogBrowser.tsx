import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, LoaderCircle, Plus, Search, SlidersHorizontal, Star, X } from 'lucide-react'
import { Cover } from './Cover'
import {
  COLLECTIONS,
  DECADES,
  EMPTY_FILTERS,
  GENRES,
  LANGUAGES,
  fetchCatalog,
  genreNames,
  type CatalogFilters,
  type CatalogItem,
  type CatalogSort,
  type CatalogType,
} from './catalog'

const SEARCH_DELAY = 450
const SEARCH_EXAMPLES = ['anime', 'horror coreano', 'zombie anni 80', 'commedie italiane', 'serie fantasy 2024']

interface CatalogState {
  items: CatalogItem[]
  page: number
  totalPages: number
  loading: boolean
  labels: string[]
  text: string
  error: string
}

const INITIAL_STATE: CatalogState = { items: [], page: 0, totalPages: 0, loading: false, labels: [], text: '', error: '' }

export function CatalogBrowser({ isInList, canAdd, busy, onAdd, onRemove }: {
  isInList: (entry: CatalogItem) => boolean
  canAdd: boolean
  busy: boolean
  onAdd: (entry: CatalogItem) => void
  onRemove: (entry: CatalogItem) => void
}) {
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [collectionId, setCollectionId] = useState('trending')
  const [filters, setFilters] = useState<CatalogFilters>(EMPTY_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [state, setState] = useState<CatalogState>(INITIAL_STATE)
  const [expanded, setExpanded] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), SEARCH_DELAY)
    return () => window.clearTimeout(timer)
  }, [query])

  const searching = debouncedQuery.length >= 2
  const collection = COLLECTIONS.find((entry) => entry.id === collectionId) ?? COLLECTIONS[0]
  // I filtri della raccolta valgono solo se l'utente non ha scelto diversamente.
  const effectiveFilters = useMemo<CatalogFilters>(() => searching ? filters : {
    ...filters,
    type: filters.type !== 'all' ? filters.type : collection.preset?.type ?? 'all',
    genre: filters.genre || collection.preset?.genre || '',
    lang: filters.lang || collection.preset?.lang || '',
  }, [collection, filters, searching])
  const filterKey = JSON.stringify([searching ? 'search' : collection.mode, searching ? debouncedQuery : collection.id, effectiveFilters])

  const load = async (page: number, append: boolean) => {
    controller.current?.abort()
    const current = new AbortController()
    controller.current = current
    setState((previous) => ({ ...(append ? previous : INITIAL_STATE), loading: true, error: '' }))
    try {
      const result = await fetchCatalog(searching ? 'search' : collection.mode, effectiveFilters, page, debouncedQuery, current.signal)
      if (current.signal.aborted) return
      setState((previous) => {
        const existing = append ? previous.items : []
        const known = new Set(existing.map((item) => `${item.category}-${item.id}`))
        return {
          items: [...existing, ...result.results.filter((item) => !known.has(`${item.category}-${item.id}`))],
          page: result.page,
          totalPages: result.totalPages,
          loading: false,
          labels: result.labels,
          text: result.text,
          error: '',
        }
      })
    } catch (failure) {
      if (current.signal.aborted) return
      setState((previous) => ({ ...previous, loading: false, error: failure instanceof Error ? failure.message : 'Errore inatteso.' }))
    }
  }

  useEffect(() => {
    void load(1, false)
    return () => controller.current?.abort()
    // filterKey riassume modalità, testo e filtri effettivi.
  }, [filterKey])

  const updateFilter = <K extends keyof CatalogFilters>(key: K, value: CatalogFilters[K]) => {
    setFilters((current) => {
      const next = { ...current, [key]: value }
      if (key === 'year' && value) next.decade = ''
      if (key === 'decade' && value) next.year = ''
      if (key === 'type' && value !== 'all') {
        const genre = GENRES.find((entry) => entry.value === next.genre)
        if (genre?.only && genre.only !== value) next.genre = ''
      }
      return next
    })
  }
  const activeFilterCount = [filters.type !== 'all', filters.genre, filters.year || filters.decade, filters.lang, filters.sort !== 'popularity']
    .filter(Boolean).length
  const visibleGenres = GENRES.filter((genre) => !genre.only || filters.type === 'all' || genre.only === filters.type)

  return <div className="catalog-browser">
    <form className="catalog-searchbar" role="search" onSubmit={(event) => { event.preventDefault(); setDebouncedQuery(query.trim()) }}>
      <Search size={18} aria-hidden="true" />
      <input
        type="search"
        aria-label="Cerca nel catalogo"
        value={query}
        maxLength={100}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Cerca un titolo o descrivi cosa ti va: “anime”, “horror coreano”, “zombie anni 80”…"
      />
      {query && <button type="button" className="catalog-clear" aria-label="Cancella ricerca" onClick={() => { setQuery(''); setDebouncedQuery('') }}><X size={16} /></button>}
    </form>

    {!searching && <div className="catalog-collections" role="tablist" aria-label="Raccolte">
      {COLLECTIONS.map((entry) => <button
        key={entry.id}
        type="button"
        role="tab"
        aria-selected={entry.id === collection.id}
        className={`catalog-chip ${entry.id === collection.id ? 'catalog-chip-active' : ''}`}
        onClick={() => { setCollectionId(entry.id); setExpanded(null) }}
      >{entry.label}</button>)}
    </div>}

    <div className="catalog-toolbar">
      <button type="button" className={`catalog-filter-toggle ${filtersOpen ? 'catalog-chip-active' : ''}`} aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>
        <SlidersHorizontal size={15} /> Filtri{activeFilterCount ? ` · ${activeFilterCount}` : ''}
      </button>
      <div className="catalog-type-switch" role="group" aria-label="Tipo">
        {([['all', 'Tutto'], ['film', 'Film'], ['serie', 'Serie TV']] as [CatalogType, string][]).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filters.type === value} className={filters.type === value ? 'catalog-chip-active' : ''} onClick={() => updateFilter('type', value)}>{label}</button>
        ))}
      </div>
      {activeFilterCount > 0 && <button type="button" className="text-button" onClick={() => setFilters(EMPTY_FILTERS)}>Azzera filtri</button>}
    </div>

    {filtersOpen && <div className="catalog-filter-panel">
      <label className="feature-field">Genere
        <select value={filters.genre} onChange={(event) => updateFilter('genre', event.target.value)}>
          <option value="">Tutti i generi</option>
          {visibleGenres.map((genre) => <option key={genre.value} value={genre.value}>{genre.label}</option>)}
        </select>
      </label>
      <label className="feature-field">Lingua originale
        <select value={filters.lang} onChange={(event) => updateFilter('lang', event.target.value)}>
          <option value="">Qualsiasi</option>
          {LANGUAGES.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
        </select>
      </label>
      <label className="feature-field">Periodo
        <select value={filters.decade} onChange={(event) => updateFilter('decade', event.target.value)}>
          <option value="">Qualsiasi</option>
          {DECADES.map((decade) => <option key={decade} value={decade}>Anni {Number(decade) >= 2000 ? decade : decade.slice(2)}</option>)}
        </select>
      </label>
      <label className="feature-field">Anno
        <input type="number" min="1870" max="2100" step="1" value={filters.year} placeholder="Es. 2024" onChange={(event) => updateFilter('year', event.target.value)} />
      </label>
      <label className="feature-field">Ordina per
        <select value={filters.sort} disabled={!searching && !collection.sortable} onChange={(event) => updateFilter('sort', event.target.value as CatalogSort)}>
          <option value="popularity">Popolarità</option>
          <option value="rating">Voto medio</option>
          <option value="recent">Uscita più recente</option>
        </select>
      </label>
    </div>}

    {searching && <p className="catalog-interpretation">
      {state.labels.length > 0
        ? <>Cerco {state.labels.map((label) => <span className="catalog-tag" key={label}>{label}</span>)}{state.text && <> con “{state.text}” nel titolo o nei temi</>}</>
        : <>Risultati per “{debouncedQuery}” nei titoli e nei temi</>}
    </p>}
    {!searching && !state.items.length && !state.loading && !state.error && <p className="catalog-hint">
      Prova a scrivere {SEARCH_EXAMPLES.map((example, index) => <span key={example}>{index > 0 && ', '}<button type="button" className="catalog-example" onClick={() => setQuery(example)}>{example}</button></span>)}.
    </p>}
    {state.error && <p className="form-message form-error" role="alert">Catalogo: {state.error}</p>}

    <div className="catalog-results" aria-busy={state.loading} aria-live="polite">
      {state.items.map((entry) => {
        const key = `${entry.category}-${entry.id}`
        const added = isInList(entry)
        const genres = genreNames(entry)
        const isOpen = expanded === key
        return <article className={`catalog-card ${added ? 'catalog-card-added' : ''}`} key={key}>
          <button type="button" className="catalog-card-cover" onClick={() => setExpanded(isOpen ? null : key)} aria-expanded={isOpen} aria-label={`Dettagli di ${entry.title}`}>
            <Cover path={entry.poster_path} title={entry.title} />
            <span className="catalog-badges">
              {entry.anime && <span className="catalog-badge catalog-badge-anime">Anime</span>}
              <span className="catalog-badge">{entry.category === 'film' ? 'Film' : 'Serie'}</span>
            </span>
            {entry.vote_average ? <span className="catalog-rating"><Star size={11} fill="currentColor" /> {entry.vote_average.toFixed(1)}</span> : null}
          </button>
          <div className="catalog-card-copy">
            <strong title={entry.original_title && entry.original_title !== entry.title ? entry.original_title : undefined}>{entry.title}</strong>
            <p>{[entry.release_date?.slice(0, 4), genres.slice(0, 2).join(' · ')].filter(Boolean).join(' · ')}</p>
            {isOpen && entry.overview && <p className="catalog-overview">{entry.overview}</p>}
            {canAdd && <button
              type="button"
              className={added ? 'catalog-added-button' : 'catalog-add-button'}
              disabled={busy}
              onClick={() => added ? onRemove(entry) : onAdd(entry)}
              title={added ? 'Togli dalla lista' : 'Aggiungi alla lista'}
            >{added ? <><Check size={14} /> Nella lista</> : <><Plus size={14} /> Aggiungi</>}</button>}
          </div>
        </article>
      })}
    </div>

    {state.loading && <p className="catalog-loading"><LoaderCircle className="loading-icon" size={16} /> Caricamento…</p>}
    {!state.loading && state.page > 0 && state.items.length === 0 && !state.error && <p className="catalog-empty">
      Nessun titolo trovato. {searching ? 'Prova con parole diverse o togli qualche filtro.' : 'Prova a togliere qualche filtro.'}
    </p>}
    {!state.loading && state.page > 0 && state.page < state.totalPages && <button type="button" className="catalog-more" onClick={() => void load(state.page + 1, true)}>Carica altri titoli</button>}
  </div>
}
