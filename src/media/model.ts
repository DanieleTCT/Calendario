import { Phone, PlayCircle, Radio } from 'lucide-react'

export type SharedFile = { name: string; metadata: Record<string, unknown> | null }
export type Playback = { object_path: string; position_seconds: number; playing: boolean; updated_at: string; server_now: string }
export type LiveStream = { peerId: string; title: string }
export type AudioPlaylist = { id: string; calendar_id: string; name: string; is_queue: boolean; created_by: string }
export type AudioPlaylistItem = { playlist_id: string; calendar_id: string; object_path: string; position: number; added_by: string; added_at: string }
export type AudioPlayerSettings = { calendar_id: string; active_playlist_id: string; shuffle: boolean; repeat_mode: 'off' | 'all' | 'one' }
export type StreamSignal = {
  type: 'discover' | 'start' | 'stop' | 'join' | 'leave' | 'offer' | 'answer' | 'ice'
  from: string
  to?: string
  title?: string
  description?: RTCSessionDescriptionInit
  candidate?: RTCIceCandidateInit
}

export type CallSignal = {
  type: 'discover' | 'join' | 'leave' | 'state' | 'offer' | 'answer' | 'ice' | 'full'
  from: string
  to?: string
  name?: string
  audioEnabled?: boolean
  videoEnabled?: boolean
  description?: RTCSessionDescriptionInit
  candidate?: RTCIceCandidateInit
}

export type CallPeer = {
  peerId: string
  name: string
  audioEnabled: boolean
  videoEnabled: boolean
  stream: MediaStream | null
}

export type CallChatMessage = {
  id: string
  from: string
  name: string
  text: string
  timestamp: number
}

export type NetworkPriority = 'movie' | 'balanced' | 'call'
export const bucket = 'family-shared'
export const resumableUploadThreshold = 6 * 1024 * 1024
export const maxCallParticipants = 4
export const bitrateProfiles: Record<NetworkPriority, { call: number; movie: number }> = {
  movie: { call: 300_000, movie: 1_500_000 },
  balanced: { call: 650_000, movie: 900_000 },
  call: { call: 1_200_000, movie: 400_000 },
}

export const mediaTabs = [
  { id: 'files', label: 'Audio player', icon: PlayCircle },
  { id: 'live', label: 'Diretta', icon: Radio },
  { id: 'call', label: 'Chiamata', icon: Phone },
] as const

export type MediaTab = typeof mediaTabs[number]['id']

export function displayName(name: string) {
  return name.replace(/^[0-9a-f-]{36}_/i, '')
}

export function isAudioFile(file: SharedFile) {
  const mimeType = file.metadata?.mimetype ?? file.metadata?.contentType
  return (typeof mimeType === 'string' && mimeType.toLocaleLowerCase().startsWith('audio/'))
    || /\.(mp3|m4a|aac|wav|ogg|opus|flac|wma|aiff)$/i.test(file.name)
}

export function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

export function positionAt(playback: Playback, receivedAt: number) {
  return Math.max(0, playback.position_seconds + (playback.playing
    ? (Date.parse(playback.server_now) - Date.parse(playback.updated_at) + Date.now() - receivedAt) / 1000
    : 0))
}
