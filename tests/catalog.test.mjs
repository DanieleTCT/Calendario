import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalogHandler, interpretQuery } from '../api/catalog.js'

const config = { token: 'server-secret', supabaseUrl: 'https://auth.example.test', supabaseKey: 'anon-key' }

async function request(url, options = {}) {
  const res = {
    statusCode: 0,
    headers: {},
    setHeader(name, value) { this.headers[name] = value },
    end(body) { this.body = JSON.parse(body) },
  }
  await catalogHandler({ method: options.method || 'GET', url, headers: options.headers || {} }, res, options.config || config, options.fetcher)
  return res
}

const payload = (results = [], total_pages = 0) => ({
  status: 200,
  ok: true,
  json: async () => ({ results, total_pages }),
})

function fetcherFor(routes = {}) {
  const calls = []
  const fetcher = async (url, options = {}) => {
    const parsed = new URL(String(url))
    calls.push({ url: parsed, options })
    if (parsed.pathname === '/auth/v1/user') return { status: 200, ok: true }
    return routes[parsed.pathname]?.(parsed, options) || payload()
  }
  fetcher.calls = calls
  return fetcher
}

const movie = (id, extra = {}) => ({
  id,
  media_type: 'movie',
  title: `Film ${id}`,
  original_title: `Original ${id}`,
  poster_path: '/poster.jpg',
  release_date: '2020-01-02',
  original_language: 'en',
  genre_ids: [28],
  vote_average: 7.26,
  overview: 'Descrizione del film.',
  ...extra,
})

const tv = (id, extra = {}) => ({
  id,
  media_type: 'tv',
  name: `Serie ${id}`,
  original_name: `Original ${id}`,
  poster_path: '/poster.jpg',
  first_air_date: '2020-01-02',
  original_language: 'en',
  genre_ids: [18],
  vote_average: 8.04,
  overview: 'Descrizione della serie.',
  ...extra,
})

test('catalogo richiede configurazione e utente autenticato', async () => {
  assert.equal((await request('?query=ciao', { config: {} })).statusCode, 503)
  assert.equal((await request('?query=ciao')).statusCode, 401)
  assert.equal((await request('?query=x', { headers: { authorization: 'Bearer session' } })).statusCode, 400)
  const invalid = await request('?query=ciao', {
    headers: { authorization: 'Bearer session' },
    fetcher: async () => ({ status: 401, ok: false }),
  })
  assert.equal(invalid.statusCode, 401)
})

test('catalogo restituisce solo film e serie senza esporre il token', async () => {
  const fetcher = fetcherFor({
    '/3/search/multi': () => payload([
      movie(8, { title: 'Film', genre_ids: [28, 12] }),
      tv(9, { name: 'Serie', poster_path: '//evil.example/image', genre_ids: [10759] }),
      { id: 10, media_type: 'person', name: 'Persona' },
    ], 3),
    '/3/search/keyword': () => payload(),
  })
  const response = await request('?query=matrix&page=2', {
    headers: { authorization: 'Bearer session' },
    fetcher,
  })
  assert.equal(response.statusCode, 200)
  assert.equal(response.body.results.length, 2)
  assert.equal(response.body.results[0].poster_path, '/poster.jpg')
  assert.deepEqual(response.body.results[0].genre_ids, [28, 12])
  assert.equal(response.body.results[1].poster_path, null)
  assert.equal(response.body.results[1].category, 'serie')
  assert.equal(response.body.page, 2)
  const search = fetcher.calls.find(({ url }) => url.pathname === '/3/search/multi')
  assert.ok(search)
  assert.equal(search.url.searchParams.get('query'), 'matrix')
  assert.equal(search.options.headers.Authorization, 'Bearer server-secret')
  assert.doesNotMatch(JSON.stringify(response.body), /server-secret|Bearer session/)
})

test('interpretQuery interpreta generi, lingue, anni e testo libero', () => {
  assert.deepEqual(interpretQuery('anime'), { filters: { genre: 'anime' }, labels: ['Anime'], text: '' })
  assert.deepEqual(interpretQuery('serie anime 2023'), {
    filters: { type: 'serie', genre: 'anime', year: 2023 },
    labels: ['Serie TV', 'Anime', '2023'],
    text: '',
  })
  assert.deepEqual(interpretQuery('horror coreano'), {
    filters: { genre: 27, lang: 'ko' },
    labels: ['Horror', 'Coreano'],
    text: '',
  })
  assert.deepEqual(interpretQuery('American Horror Story'), {
    filters: { genre: 27 },
    labels: ['Horror'],
    text: 'american story',
  })
  assert.deepEqual(interpretQuery('film di zombie anni 80'), {
    filters: { type: 'film', decade: 1980 },
    labels: ['Film', 'Anni 80'],
    text: 'zombie',
  })
  assert.deepEqual(interpretQuery('Il Signore degli Anelli'), {
    filters: {},
    labels: [],
    text: 'signore degli anelli',
  })
  assert.deepEqual(interpretQuery('anni 2000'), {
    filters: { decade: 2000 },
    labels: ['Anni 2000'],
    text: '',
  })
  assert.deepEqual(interpretQuery('cartoni animati'), {
    filters: { genre: 16 },
    labels: ['Animazione'],
    text: '',
  })
  assert.deepEqual(interpretQuery('anime animazione'), {
    filters: { genre: 'anime' },
    labels: ['Anime'],
    text: '',
  })
})

test('ricerca fatta solo di filtri usa discover anime e filtra la lingua', async () => {
  const fetcher = fetcherFor({
    '/3/discover/movie': (url) => {
      assert.equal(url.searchParams.get('with_genres'), '16')
      assert.equal(url.searchParams.get('with_original_language'), 'ja')
      return payload([
        movie(1, { original_language: 'ja', genre_ids: [16] }),
        movie(2, { original_language: 'en', genre_ids: [16] }),
      ], 2)
    },
    '/3/discover/tv': (url) => {
      assert.equal(url.searchParams.get('with_genres'), '16')
      assert.equal(url.searchParams.get('with_original_language'), 'ja')
      return payload([tv(3, { original_language: 'ja', genre_ids: [16] })], 1)
    },
  })
  const response = await request('?query=anime', { headers: { authorization: 'Bearer session' }, fetcher })
  assert.equal(response.statusCode, 200)
  assert.equal(fetcher.calls.filter(({ url }) => url.pathname.includes('/search/')).length, 0)
  assert.equal(response.body.results.length, 2)
  assert.ok(response.body.results.every((entry) => entry.anime === true))
  assert.ok(response.body.interpretation.labels.includes('Anime'))
})

test('horror coreano usa solo discover movie', async () => {
  const fetcher = fetcherFor({
    '/3/discover/movie': (url) => {
      assert.equal(url.searchParams.get('with_genres'), '27')
      assert.equal(url.searchParams.get('with_original_language'), 'ko')
      return payload([movie(4, { original_language: 'ko', genre_ids: [27] })], 1)
    },
  })
  const response = await request('?query=horror%20coreano', {
    headers: { authorization: 'Bearer session' },
    fetcher,
  })
  assert.equal(response.statusCode, 200)
  assert.equal(fetcher.calls.filter(({ url }) => url.pathname === '/3/discover/tv').length, 0)
  assert.equal(response.body.results.length, 1)
})

test('fallback titolo letterale conserva il risultato TV completo', async () => {
  const queries = []
  const fetcher = fetcherFor({
    '/3/search/multi': (url) => {
      queries.push(url.searchParams.get('query'))
      return url.searchParams.get('query') === 'American Horror Story'
        ? payload([tv(5, { name: 'American Horror Story', genre_ids: [35] })], 1)
        : payload([], 0)
    },
    '/3/search/keyword': () => payload(),
  })
  const response = await request('?query=American%20Horror%20Story', {
    headers: { authorization: 'Bearer session' },
    fetcher,
  })
  assert.equal(response.statusCode, 200)
  assert.deepEqual(queries.sort(), ['American Horror Story', 'american story'])
  assert.equal(response.body.results.length, 1)
  assert.equal(response.body.results[0].category, 'serie')
})

test('ricerca per keyword unisce e deduplica i risultati', async () => {
  const fetcher = fetcherFor({
    '/3/search/multi': (url) => {
      assert.equal(url.searchParams.get('query'), 'zombie')
      return payload([movie(6), tv(7)], 1)
    },
    '/3/search/keyword': (url) => {
      assert.equal(url.searchParams.get('query'), 'zombie')
      return payload([{ id: 12377, name: 'zombie' }], 1)
    },
    '/3/discover/movie': (url) => {
      assert.equal(url.searchParams.get('with_keywords'), '12377')
      return payload([movie(6), movie(8)], 1)
    },
    '/3/discover/tv': (url) => {
      assert.equal(url.searchParams.get('with_keywords'), '12377')
      return payload([tv(7), tv(9)], 1)
    },
  })
  const response = await request('?query=zombie', { headers: { authorization: 'Bearer session' }, fetcher })
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.body.results.map(({ category, id }) => `${category}-${id}`), [
    'film-6', 'serie-7', 'film-8', 'serie-9',
  ])
})

test('catalogo supporta ricerca per categoria, anno e genere anche senza titolo', async () => {
  const fetcher = fetcherFor({
    '/3/discover/movie': (url) => {
      assert.equal(url.searchParams.get('primary_release_year'), '1999')
      assert.equal(url.searchParams.get('with_genres'), '28')
      return payload([
        movie(11, { title: 'Azione', release_date: '1999-01-01', genre_ids: [28] }),
        movie(12, { title: 'Commedia', release_date: '1999-01-01', genre_ids: [35] }),
      ], 4)
    },
  })
  const response = await request('?type=film&year=1999&genre=28&page=2', {
    headers: { authorization: 'Bearer session' },
    fetcher,
  })
  assert.equal(response.statusCode, 200)
  assert.equal(response.body.results.length, 1)
  assert.equal(response.body.results[0].title, 'Azione')
})

test('filtri espliciti costruiscono le richieste discover corrette', async () => {
  const cases = [
    ['?mode=discover&genre=western-animation&type=film', '/3/discover/movie', (url) => {
      assert.equal(url.searchParams.get('with_genres'), '16')
      return payload([movie(13, { genre_ids: [16], original_language: 'en' }), movie(14, { genre_ids: [16], original_language: 'ja' })])
    }],
    ['?mode=top&type=serie', '/3/discover/tv', (url) => {
      assert.equal(url.searchParams.get('sort_by'), 'vote_average.desc')
      assert.equal(url.searchParams.get('vote_count.gte'), '150')
      return payload([tv(15)])
    }],
    ['?mode=discover&sort=recent&type=film', '/3/discover/movie', (url) => {
      assert.equal(url.searchParams.get('sort_by'), 'primary_release_date.desc')
      return payload([movie(16)])
    }],
    ['?mode=discover&decade=1990&type=film', '/3/discover/movie', (url) => {
      assert.equal(url.searchParams.get('primary_release_date.gte'), '1990-01-01')
      assert.equal(url.searchParams.get('primary_release_date.lte'), '1999-12-31')
      return payload([movie(17, { release_date: '1995-01-01' })])
    }],
    ['?mode=discover&lang=ko&type=serie', '/3/discover/tv', (url) => {
      assert.equal(url.searchParams.get('with_original_language'), 'ko')
      return payload([tv(18, { original_language: 'ko' })])
    }],
  ]
  for (const [url, pathname, route] of cases) {
    const fetcher = fetcherFor({ [pathname]: route })
    const response = await request(url, { headers: { authorization: 'Bearer session' }, fetcher })
    assert.equal(response.statusCode, 200)
  }
})

test('filtri espliciti scartano i risultati incompatibili', async () => {
  const fetcher = fetcherFor({
    '/3/discover/movie': () => payload([
      movie(19, { genre_ids: [16], original_language: 'en' }),
      movie(20, { genre_ids: [16], original_language: 'ja' }),
    ]),
  })
  const response = await request('?mode=discover&genre=western-animation&type=film', {
    headers: { authorization: 'Bearer session' },
    fetcher,
  })
  assert.deepEqual(response.body.results.map((entry) => entry.id), [19])
})

test('validazione dei parametri restituisce 400', async () => {
  for (const query of [
    '?mode=discover&lang=kor',
    '?mode=discover&sort=random',
    '?mode=discover&decade=1995',
    '?mode=discover&genre=999999',
    '?mode=discover&genre=anim',
    '?mode=unknown',
  ]) {
    assert.equal((await request(query, { headers: { authorization: 'Bearer session' } })).statusCode, 400, query)
  }
})

test('forma dei risultati sanifica valori e scarta le persone', async () => {
  const overview = 'x'.repeat(450)
  const fetcher = fetcherFor({
    '/3/discover/movie': () => payload([
      movie(21, {
        vote_average: 7.26,
        original_language: 'it',
        overview,
        poster_path: 'javascript:alert(1)',
        original_title: 'Titolo originale',
      }),
    ]),
  })
  const response = await request('?mode=discover&type=film', {
    headers: { authorization: 'Bearer session' },
    fetcher,
  })
  assert.equal(response.statusCode, 200)
  assert.equal(response.body.results.length, 1)
  assert.deepEqual(response.body.results[0], {
    id: 21,
    category: 'film',
    title: 'Film 21',
    original_title: 'Titolo originale',
    poster_path: null,
    release_date: '2020-01-02',
    genre_ids: [28],
    original_language: 'it',
    vote_average: 7.3,
    overview: overview.slice(0, 400),
    anime: false,
  })
})

test('catalogo espone scaffali tendenza, novità e scoperta paginata', async () => {
  for (const [mode, type, endpoint] of [
    ['trending', 'film', '/trending/movie/week'],
    ['new', 'serie', '/discover/tv'],
    ['discover', 'film', '/discover/movie'],
  ]) {
    const fetcher = fetcherFor({
      [`/3${endpoint}`]: (url) => {
        assert.equal(url.searchParams.get('page'), '3')
        return payload([{ id: 21, title: 'Catalogo', name: 'Catalogo', poster_path: null, first_air_date: '2026-01-02', genre_ids: [10759] }], 8)
      },
    })
    const response = await request(`?mode=${mode}&type=${type}&page=3`, {
      headers: { authorization: 'Bearer session' },
      fetcher,
    })
    assert.equal(response.statusCode, 200)
    assert.equal(response.body.page, 3)
    assert.equal(response.body.total_pages, 8)
    assert.equal(response.body.results.length, 1)
    const requestUrl = fetcher.calls.find(({ url }) => url.pathname === `/3${endpoint}`).url
    if (mode === 'new') {
      assert.ok(requestUrl.searchParams.get('first_air_date.gte'))
      assert.ok(requestUrl.searchParams.get('first_air_date.lte'))
    }
    if (mode === 'discover') assert.equal(requestUrl.searchParams.get('sort_by'), 'popularity.desc')
  }
})
