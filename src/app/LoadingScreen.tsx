import { CalendarDays, LoaderCircle } from 'lucide-react'

export function LoadingScreen() {
  return <main className="loading-screen"><div className="brand-mark"><CalendarDays size={22} /></div><LoaderCircle className="loading-icon" size={20} /><span>Caricamento calendario…</span></main>
}
