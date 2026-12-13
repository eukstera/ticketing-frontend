// components/ConversationPanel.tsx
'use client'

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { MessageCircle, Send } from 'lucide-react'
import ErrorState from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { getErrorMessage, isAbortError } from '@/lib/api'
import { isTicketGone } from '@/lib/deleteTicket'
import { formatDateTimeText } from '@/lib/format'
import {
  MESSAGE_MAX,
  MESSAGE_POLL_MS,
  getMessages,
  mergeMessages,
  postMessage,
  sentMessage,
  type TicketMessage,
} from '@/lib/messages'
import { badgeBase, btnPrimary, input } from '@/lib/styles'

const NEAR_BOTTOM_PX = 80

/**
 * The conversation with the requester (who writes from the GIS portal's Track page).
 * Staff replies show to the requester as "<First name> (ICTS)". New messages come in
 * every 20 s while the tab is visible. The chat is read-only once the API says it is closed,
 * or when the user may read but not reply (a Section Secretary).
 */
export default function ConversationPanel({
  ticketId,
  onChanged,
  onGone,
}: {
  ticketId: number
  /** A reply was sent (e.g. to refresh the follow-up flag). */
  onChanged?: () => void
  /** The ticket was deleted (a 404). */
  onGone?: () => void
}) {
  const [messages, setMessages] = useState<TicketMessage[] | null>(null)
  const [chatOpen, setChatOpen] = useState(true)
  const [canReply, setCanReply] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [reloadToken, setReloadToken] = useState(0)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')

  const listRef = useRef<HTMLDivElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const lastId = useRef(0)
  const inFlight = useRef(false)
  const stickToBottom = useRef(true)
  const onGoneRef = useRef(onGone)
  useEffect(() => {
    onGoneRef.current = onGone
  })

  const nearBottom = () => {
    const el = listRef.current
    return !el || el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
  }

  // Newest id seen, so a poll asks only for what came after it.
  useEffect(() => {
    lastId.current = messages?.length ? Math.max(...messages.map(m => m.id)) : 0
  }, [messages])

  // Scroll to the newest message only if the reader was already at the bottom.
  useEffect(() => {
    const el = listRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [messages])

  // The first load, and a retry after a failure.
  useEffect(() => {
    const controller = new AbortController()
    getMessages(ticketId, undefined, controller.signal)
      .then(res => {
        setLoadError('')
        setMessages(res.result?.messages ?? [])
        setChatOpen(res.result?.chat_open ?? true)
        setCanReply(res.result?.can_reply ?? false)
      })
      .catch(err => {
        if (isAbortError(err)) return
        console.error(err)
        if (isTicketGone(err)) return onGoneRef.current?.()
        setLoadError(getErrorMessage(err, "Couldn't load the conversation."))
      })
    return () => controller.abort()
  }, [ticketId, reloadToken])

  // Poll for newer messages while the tab is visible; catch up when it comes back.
  const poll = useCallback(
    async (signal: AbortSignal) => {
      if (inFlight.current) return
      inFlight.current = true
      try {
        const res = await getMessages(ticketId, lastId.current || undefined, signal)
        const incoming = res.result?.messages ?? []
        stickToBottom.current = nearBottom()
        if (incoming.length) setMessages(prev => mergeMessages(prev ?? [], incoming))
        if (typeof res.result?.chat_open === 'boolean') setChatOpen(res.result.chat_open)
        if (typeof res.result?.can_reply === 'boolean') setCanReply(res.result.can_reply)
      } catch (err) {
        if (isAbortError(err)) return
        if (isTicketGone(err)) onGoneRef.current?.()
        // a failed poll is silent; the next one tries again
      } finally {
        inFlight.current = false
      }
    },
    [ticketId]
  )

  const loaded = messages !== null
  useEffect(() => {
    if (!loaded) return
    const controller = new AbortController()
    const tick = () => {
      if (!document.hidden) void poll(controller.signal)
    }
    const timer = setInterval(tick, MESSAGE_POLL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      controller.abort()
    }
  }, [loaded, poll])

  // A link with #conversation (the bell's) scrolls here once the panel is on the page.
  useEffect(() => {
    if (window.location.hash === '#conversation') sectionRef.current?.scrollIntoView?.({ block: 'start' })
  }, [loaded])

  async function handleSend(e: FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text || sending) return
    setSending(true)
    setSendError('')
    try {
      const res = await postMessage(ticketId, text)
      const sent = sentMessage(res)
      stickToBottom.current = true
      if (sent) setMessages(prev => mergeMessages(prev ?? [], [sent]))
      else setMessages(prev => (prev ?? []).map(m => (m.is_follow_up && !m.answered_at ? { ...m, answered_at: new Date().toISOString() } : m)))
      setDraft('')
      onChanged?.()
    } catch (err) {
      console.error(err)
      if (isTicketGone(err)) onGoneRef.current?.()
      else setSendError(getErrorMessage(err, "Couldn't send the message. Try again."))
    } finally {
      setSending(false)
    }
  }

  const remaining = MESSAGE_MAX - draft.length

  return (
    <section
      id="conversation"
      ref={sectionRef}
      aria-labelledby="conversation-heading"
      className="scroll-mt-4 rounded-xl border border-blue-200 bg-white p-5"
    >
      <h2 id="conversation-heading" className="flex items-center gap-2 text-sm font-semibold text-gray-800">
        <MessageCircle size={14} className="text-blue-600" aria-hidden="true" />
        Conversation with requester
      </h2>
      <p className="mb-3 mt-0.5 text-xs text-gray-500">Messages here are visible to the requester.</p>

      {loadError ? (
        <ErrorState
          message={loadError}
          onRetry={() => {
            setLoadError('')
            setReloadToken(t => t + 1)
          }}
        />
      ) : messages === null ? (
        <div role="status" aria-busy="true" className="space-y-2">
          <span className="sr-only">Loading the conversation…</span>
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="ml-auto h-10 w-1/2" />
        </div>
      ) : (
        <>
          <div
            ref={listRef}
            role="log"
            aria-label="Messages"
            onScroll={() => {
              stickToBottom.current = nearBottom()
            }}
            className="max-h-96 space-y-3 overflow-y-auto pr-1"
          >
            {messages.length === 0 ? (
              <p className="py-4 text-center text-sm text-gray-500">No messages yet.</p>
            ) : (
              messages.map(m => <Bubble key={m.id} message={m} />)
            )}
          </div>

          {!chatOpen ? (
            <p className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">Chat closed</p>
          ) : canReply ? (
            <form onSubmit={handleSend} noValidate className="mt-3">
              {sendError && (
                <p role="alert" className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {sendError}
                </p>
              )}
              <label htmlFor="conversation-reply" className="sr-only">
                Reply to the requester
              </label>
              <textarea
                id="conversation-reply"
                value={draft}
                onChange={e => {
                  setDraft(e.target.value)
                  if (sendError) setSendError('')
                }}
                maxLength={MESSAGE_MAX}
                rows={3}
                disabled={sending}
                placeholder="Write a reply to the requester"
                className={`${input} resize-y`}
              />
              <div className="mt-2 flex items-center justify-between gap-3">
                <span
                  className={`text-xs tabular-nums ${remaining <= 50 ? 'font-medium text-amber-700' : 'text-gray-500'}`}
                  aria-label={`${remaining} characters left`}
                >
                  {draft.length}/{MESSAGE_MAX}
                </span>
                <button type="submit" disabled={sending || !draft.trim()} className={btnPrimary}>
                  <Send size={14} aria-hidden="true" />
                  {sending ? 'Sending…' : 'Send'}
                </button>
              </div>
            </form>
          ) : null}
        </>
      )}
    </section>
  )
}

function Bubble({ message: m }: { message: TicketMessage }) {
  const staff = m.from === 'staff'
  return (
    <div className={`flex ${staff ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${
          staff ? 'bg-blue-100 text-blue-950' : 'bg-gray-100 text-gray-800'
        }`}
      >
        <p className="text-xs text-gray-600">
          <span className="font-medium">{m.name}</span>
          {' · '}
          {formatDateTimeText(m.created_at)}
        </p>
        {m.is_follow_up && (
          <p className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className={`${badgeBase} bg-amber-100 text-amber-800`}>Follow-up requested</span>
            {m.answered_at && (
              <span className={`${badgeBase} bg-green-100 text-green-800`}>Answered {formatDateTimeText(m.answered_at)}</span>
            )}
          </p>
        )}
        <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
      </div>
    </div>
  )
}
