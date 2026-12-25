import { Mic, MicOff, PhoneOff, Video, VideoOff, Volume2, VolumeX } from 'lucide-react'

export function CallControls({
  micEnabled,
  cameraEnabled,
  speakerEnabled,
  onMic,
  onCamera,
  onSpeaker,
  onHangup,
}: {
  micEnabled: boolean
  cameraEnabled: boolean
  speakerEnabled: boolean
  onMic: () => void
  onCamera: () => void
  onSpeaker: () => void
  onHangup: () => void
}) {
  return <div className="media-call-controls">
    <button aria-pressed={!micEnabled} onClick={onMic}>{micEnabled ? <Mic size={17} /> : <MicOff size={17} />}{micEnabled ? 'Microfono' : 'Microfono disattivato'}</button>
    <button aria-pressed={!cameraEnabled} onClick={onCamera}>{cameraEnabled ? <Video size={17} /> : <VideoOff size={17} />}{cameraEnabled ? 'Videocamera' : 'Videocamera disattivata'}</button>
    <button aria-pressed={!speakerEnabled} onClick={onSpeaker}>{speakerEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}{speakerEnabled ? 'Altoparlanti' : 'Audio disattivato'}</button>
    <button className="media-call-hangup" onClick={onHangup}><PhoneOff size={17} />Esci</button>
  </div>
}
