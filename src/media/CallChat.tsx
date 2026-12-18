import { useEffect, useRef } from 'react'
import type { FormEvent } from 'react'
import { MessageSquare, Send } from 'lucide-react'
import { type CallChatMessage } from './model'

export function CallChat({
  messages,
  draft,
  selfPeerId,
  channelReady,
  onDraftChange,
  onSend,
  compact = false,
}: {
  messages: CallChatMessage[]
  draft: string
  selfPeerId: string
  channelReady: boolean
  onDraftChange: (value: string) => void
  onSend: (event: FormEvent) => void
  compact?: boolean
}) {
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    list.scrollTop = list.scrollHeight
  }, [messages.length])

  return (
    <div className={`call-chat ${compact ? 'call-chat-compact' : ''}`}>
      <div className="call-chat-header">
        <MessageSquare size={compact ? 12 : 15} />
        <span>Chat chiamata</span>
      </div>
      <div className="call-chat-messages" ref={listRef}>
        {messages.length === 0 ? (
          <p className="call-chat-empty">Nessun messaggio nella chiamata.</p>
        ) : (
          messages.map((msg) => {
            const isSelf = msg.from === selfPeerId
            const timeLabel = new Date(msg.timestamp).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
            return (
              <div key={msg.id} className={`call-chat-message ${isSelf ? 'call-chat-message-self' : ''}`}>
                <div className="call-chat-message-meta">
                  <strong>{isSelf ? `${msg.name} (tu)` : msg.name}</strong>
                  <span>{timeLabel}</span>
                </div>
                <p>{msg.text}</p>
              </div>
            )
          })
        )}
      </div>
      <form className="call-chat-form" onSubmit={onSend}>
        <input
          type="text"
          value={draft}
          maxLength={1000}
          disabled={!channelReady}
          placeholder={channelReady ? 'Scrivi un messaggio…' : 'Connessione al canale…'}
          onChange={(event) => onDraftChange(event.target.value)}
        />
        <button type="submit" className="primary-button" disabled={!channelReady || !draft.trim()} aria-label="Invia messaggio">
          <Send size={compact ? 12 : 15} />
        </button>
      </form>
    </div>
  )
}
