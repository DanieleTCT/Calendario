import { useState } from 'react'
import { posterUrl } from './catalog'

export function Cover({ path, title, size = 'w342' }: { path: string | null; title: string; size?: 'w185' | 'w342' }) {
  const src = posterUrl(path, size)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  return src && failedSrc !== src
    ? <img className="watch-cover" src={src} alt={`Copertina di ${title}`} loading="lazy" onError={() => setFailedSrc(src)} />
    : <div className="watch-cover watch-cover-empty" aria-label="Copertina non disponibile">✦</div>
}
