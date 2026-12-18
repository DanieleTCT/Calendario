import { useCallback, useEffect, useRef } from 'react'
import { Mic, MicOff, VideoOff } from 'lucide-react'
import { type CallPeer } from './model'

export function CallStage({
  memberName,
  localStream,
  peers,
  cameraEnabled,
  micEnabled,
  speakerEnabled,
  includeSelf = true,
  compact = false,
}: {
  memberName: string
  localStream: MediaStream | null
  peers: CallPeer[]
  cameraEnabled: boolean
  micEnabled: boolean
  speakerEnabled: boolean
  includeSelf?: boolean
  compact?: boolean
}) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null)
  const peerVideoRefs = useRef(new Map<string, HTMLVideoElement>())

  const attachLocalVideo = useCallback((element: HTMLVideoElement | null) => {
    localVideoRef.current = element
    if (!element || !localStream) return
    if (element.srcObject !== localStream) element.srcObject = localStream
    void element.play().catch(() => undefined)
  }, [localStream])

  useEffect(() => {
    const element = localVideoRef.current
    if (!element) return
    if (element.srcObject !== localStream) element.srcObject = localStream
    if (localStream) void element.play().catch(() => undefined)
  }, [localStream, includeSelf, cameraEnabled])

  useEffect(() => {
    for (const peer of peers) {
      const video = peerVideoRefs.current.get(peer.peerId)
      if (!video || !peer.stream) continue
      if (video.srcObject !== peer.stream) video.srcObject = peer.stream
      void video.play().catch(() => undefined)
    }
  }, [peers])

  return <div className={`media-call-grid ${compact ? 'media-call-grid-compact' : ''}`}>
    {includeSelf && <article className="media-call-tile media-call-self">
      {localStream && <video ref={attachLocalVideo} className={!cameraEnabled ? 'media-call-video-hidden' : ''} autoPlay muted playsInline />}
      {!cameraEnabled && <div className="media-call-placeholder"><VideoOff size={compact ? 20 : 28} /><span>Videocamera disattivata</span></div>}
      <div className="media-call-tile-label"><span>{memberName} (tu)</span>{micEnabled ? <Mic size={compact ? 13 : 15} /> : <MicOff size={compact ? 13 : 15} />}</div>
    </article>}
    {peers.map((peer) => <article className="media-call-tile" key={peer.peerId}>
      {peer.stream && <video ref={(element) => {
        if (element) peerVideoRefs.current.set(peer.peerId, element)
        else peerVideoRefs.current.delete(peer.peerId)
      }} className={!peer.videoEnabled ? 'media-call-video-hidden' : ''} autoPlay playsInline muted={!speakerEnabled} />}
      {(!peer.videoEnabled || !peer.stream) && <div className="media-call-placeholder"><VideoOff size={compact ? 20 : 28} /><span>{peer.stream ? 'Videocamera disattivata' : 'Connessione in corso…'}</span></div>}
      <div className="media-call-tile-label"><span>{peer.name}</span>{peer.audioEnabled ? <Mic size={compact ? 13 : 15} /> : <MicOff size={compact ? 13 : 15} />}</div>
    </article>)}
    {!includeSelf && peers.length === 0 && <p className="media-call-waiting">In attesa di altri partecipanti in chiamata…</p>}
    {includeSelf && peers.length === 0 && !compact && <p className="media-call-waiting">Sei in chiamata. Gli altri membri possono unirsi dalla scheda Chiamata.</p>}
  </div>
}
