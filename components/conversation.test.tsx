// @vitest-environment jsdom
import { act } from 'react'
import { renderToString } from 'react-dom/server'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({ getMessages: vi.fn(), postMessage: vi.fn(), push: vi.fn() }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push, replace: vi.fn(), back: vi.fn() }) }))
vi.mock('@/lib/messages', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/messages')>()),
  getMessages: h.getMessages,
  postMessage: h.postMessage,
}))

import ConversationPanel from '@/components/ConversationPanel'
import FilterPills from '@/components/department-tickets/FilterPills'
import FollowUpBadge from '@/components/department-tickets/FollowUpBadge'
import StatCard from '@/components/dashboard/StatCard'
import { ApiError } from '@/lib/api'
import { MESSAGE_POLL_MS, mergeMessages, type TicketMessage } from '@/lib/messages'
import { buildListQuery, hasActiveFilters, parseListParams, serializeListParams, EMPTY_LIST_PARAMS } from '@/lib/ticketList'
import { getDepartmentTickets, getMyTickets } from '@/lib/tickets'

const msg = (id: number, over: Partial<TicketMessage> = {}): TicketMessage => ({
  id,
  from: 'requester',
  name: 'Maria Santos',
  body: `message ${id}`,
  is_follow_up: false,
  answered_at: null,
  created_at: '2026-12-07T09:00:00+08:00',
  ...over,
})
const result = (messages: TicketMessage[], over: Record<string, unknown> = {}) => ({
  result: { messages, chat_open: true, can_reply: true, ...over },
})

let container: HTMLDivElement
let root: Root | null = null

async function mount() {
  await act(async () => {
    root = createRoot(container)
    root.render(<ConversationPanel ticketId={5} onChanged={onChanged} onGone={onGone} />)
  })
  await act(async () => {})
}
const onChanged = vi.fn()
const onGone = vi.fn()
const box = () => container.querySelector<HTMLTextAreaElement>('textarea')
const alerts = () => Array.from(container.querySelectorAll('[role="alert"]')).map(el => el.textContent)
function type(value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box(), value)
    box()!.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function send() {
  await act(async () => {
    container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}
const setHidden = (hidden: boolean) =>
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })

beforeEach(() => {
  h.getMessages.mockReset().mockResolvedValue(result([]))
  h.postMessage.mockReset()
  onChanged.mockReset()
  onGone.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  container = document.createElement('div')
  document.body.appendChild(container)
})
afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  setHidden(false)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('ConversationPanel', () => {
  it('has the heading, the visibility note and an empty state', async () => {
    await mount()
    expect(container.querySelector('#conversation-heading')!.textContent).toBe('Conversation with requester')
    expect(container.textContent).toContain('Messages here are visible to the requester.')
    expect(container.textContent).toContain('No messages yet.')
    expect(h.getMessages).toHaveBeenCalledWith(5, undefined, expect.any(AbortSignal))
  })

  it('shows requester bubbles left and staff bubbles right, with name and time', async () => {
    h.getMessages.mockResolvedValue(result([msg(1), msg(2, { from: 'staff', name: 'Ana (ICTS)', body: 'On it' })]))
    await mount()
    const bubbles = Array.from(container.querySelectorAll('[role="log"] > div'))
    expect(bubbles[0].className).toContain('justify-start')
    expect(bubbles[1].className).toContain('justify-end')
    expect(bubbles[1].textContent).toContain('Ana (ICTS)')
    expect(bubbles[1].textContent).toContain('On it')
    expect(bubbles[1].querySelector('.bg-blue-100')).not.toBeNull()
  })

  it('tags a follow-up amber, and shows "Answered" with the time once answered', async () => {
    h.getMessages.mockResolvedValue(
      result([msg(1, { is_follow_up: true }), msg(2, { is_follow_up: true, answered_at: '2026-12-07T10:00:00+08:00' })])
    )
    await mount()
    const tags = Array.from(container.querySelectorAll('.bg-amber-100')).map(e => e.textContent)
    expect(tags).toEqual(['Follow-up requested', 'Follow-up requested'])
    const answered = Array.from(container.querySelectorAll('.bg-green-100')).map(e => e.textContent)
    expect(answered).toHaveLength(1)
    expect(answered[0]).toContain('Answered')
  })

  it('sends a reply, appends it, clears the box and tells the page; a staff reply answers open follow-ups', async () => {
    h.getMessages.mockResolvedValue(result([msg(1, { is_follow_up: true })]))
    h.postMessage.mockResolvedValue({ message: msg(2, { from: 'staff', name: 'Ana (ICTS)', body: 'Fixed', created_at: '2026-12-07T11:00:00+08:00' }), follow_up_pending: false })
    await mount()
    expect(container.textContent).toContain('0/1000')
    type('  Fixed  ')
    await send()
    expect(h.postMessage).toHaveBeenCalledWith(5, 'Fixed')
    expect(container.textContent).toContain('Fixed')
    expect(box()!.value).toBe('')
    expect(container.textContent).toContain('Answered')
    expect(onChanged).toHaveBeenCalled()
  })

  it('reads the created row from result.message when the top-level message is the usual text', async () => {
    h.getMessages.mockResolvedValue(result([msg(1, { is_follow_up: true })]))
    h.postMessage.mockResolvedValue({
      success: true,
      message: 'Message sent',
      result: { message: msg(2, { from: 'staff', name: 'Anna (ICTS)', body: 'On my way', created_at: '2026-12-07T11:00:00+08:00' }), follow_up_pending: false },
    })
    await mount()
    type('On my way')
    await send()
    expect(container.textContent).toContain('Anna (ICTS)')
    expect(container.textContent).toContain('On my way')
    expect(container.textContent).not.toContain('Message sent')
    expect(container.textContent).toContain('Answered')
    expect(box()!.value).toBe('')
  })

  it('shows the closed-chat 409 from the API', async () => {
    h.postMessage.mockRejectedValue(new ApiError(409, 'This conversation is closed.'))
    await mount()
    type('Hello')
    await send()
    expect(alerts()).toContain('This conversation is closed.')
  })

  it('does not send an empty reply', async () => {
    await mount()
    await send()
    expect(h.postMessage).not.toHaveBeenCalled()
    expect(container.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
  })

  it.each([
    [403, 'Section Secretaries cannot reply.'],
    [422, 'The body may not be greater than 1000 characters.'],
    [409, 'This chat is closed.'],
  ])('shows the API message for a %i and keeps the text', async (status, message) => {
    h.postMessage.mockRejectedValue(new ApiError(status, message))
    await mount()
    type('Hello')
    await send()
    expect(alerts()).toContain(message)
    expect(box()!.value).toBe('Hello')
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('tells the page when the ticket is gone (404)', async () => {
    h.postMessage.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await mount()
    type('Hello')
    await send()
    expect(onGone).toHaveBeenCalled()
  })

  it('says "Chat closed" with no box once the chat is closed', async () => {
    h.getMessages.mockResolvedValue(result([msg(1)], { chat_open: false }))
    await mount()
    expect(container.textContent).toContain('Chat closed')
    expect(box()).toBeNull()
  })

  it('is read-only, with no box and no closed note, for someone who cannot reply', async () => {
    h.getMessages.mockResolvedValue(result([msg(1)], { can_reply: false }))
    await mount()
    expect(box()).toBeNull()
    expect(container.textContent).not.toContain('Chat closed')
    expect(container.textContent).toContain('message 1')
  })

  it('shows a retryable error when loading fails', async () => {
    h.getMessages.mockRejectedValueOnce(new ApiError(500, 'boom')).mockResolvedValue(result([msg(1)]))
    await mount()
    expect(container.textContent).not.toContain('No messages yet.')
    const retry = Array.from(container.querySelectorAll('button')).find(b => /retry|try again/i.test(b.textContent ?? ''))!
    await act(async () => retry.click())
    expect(container.textContent).toContain('message 1')
  })

  describe('polling', () => {
    beforeEach(() => vi.useFakeTimers())

    it('asks for messages after the newest id every 20 s and appends them', async () => {
      h.getMessages.mockResolvedValueOnce(result([msg(1), msg(4)])).mockResolvedValue(result([msg(5, { body: 'newer' })]))
      await mount()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(MESSAGE_POLL_MS)
      })
      expect(h.getMessages).toHaveBeenLastCalledWith(5, 4, expect.any(AbortSignal))
      expect(container.textContent).toContain('newer')
    })

    it('pauses while the tab is hidden and catches up when it is visible again', async () => {
      await mount()
      setHidden(true)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(MESSAGE_POLL_MS * 3)
      })
      expect(h.getMessages).toHaveBeenCalledTimes(1)
      setHidden(false)
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(h.getMessages).toHaveBeenCalledTimes(2)
    })

    it('stops polling when it unmounts', async () => {
      await mount()
      act(() => root?.unmount())
      root = null
      await vi.advanceTimersByTimeAsync(MESSAGE_POLL_MS * 2)
      expect(h.getMessages).toHaveBeenCalledTimes(1)
    })
  })

  it('scrolls to the panel for a #conversation link', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    window.location.hash = '#conversation'
    await mount()
    expect(scroll).toHaveBeenCalled()
    window.location.hash = ''
  })
})

describe('mergeMessages and the real getMessages', () => {
  it('skips ids it has, and a staff message answers open follow-ups', () => {
    const merged = mergeMessages([msg(1, { is_follow_up: true })], [msg(1), msg(2, { from: 'staff', created_at: '2026-12-07T12:00:00+08:00' })])
    expect(merged.map(m => m.id)).toEqual([1, 2])
    expect(merged[0].answered_at).toBe('2026-12-07T12:00:00+08:00')
  })

  it('builds the path with after_id only when given', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ result: { messages: [], chat_open: true, can_reply: true } })))
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
    vi.stubGlobal('fetch', fetchMock)
    const { getMessages: realGet } = await vi.importActual<typeof import('@/lib/messages')>('@/lib/messages')
    await realGet(5)
    await realGet(5, 9)
    const urls = fetchMock.mock.calls.map(c => (c as unknown as [string])[0])
    expect(urls[0]).toMatch(/\/tickets\/5\/messages$/)
    expect(urls[1]).toMatch(/\/tickets\/5\/messages\?after_id=9$/)
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })
})

describe('Follow-up badge, filter and dashboard tile', () => {
  it('the badge shows only for a pending follow-up', () => {
    expect(renderToString(<FollowUpBadge ticket={{ follow_up_pending: true }} />)).toContain('Follow-up')
    expect(renderToString(<FollowUpBadge ticket={{ follow_up_pending: false }} />)).toBe('')
    expect(renderToString(<FollowUpBadge ticket={{}} />)).toBe('')
  })

  it('the filter round-trips through the URL and the request', () => {
    expect(parseListParams(new URLSearchParams('')).follow_up).toBe(false)
    const p = parseListParams(new URLSearchParams('follow_up=1'))
    expect(p.follow_up).toBe(true)
    expect(serializeListParams(p)).toBe('follow_up=1')
    expect(serializeListParams({ ...p, follow_up: false })).toBe('')
    expect(buildListQuery(p).get('follow_up')).toBe('1')
    expect(buildListQuery({ ...p, follow_up: false }).has('follow_up')).toBe(false)
    expect(hasActiveFilters(p)).toBe(true)
  })

  it('the filter is sent to the department list and left off My Tickets', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ message: 'ok', result: { ticket: { data: [], current_page: 1, last_page: 1, total: 0, per_page: 10 }, status_counts: [], priority_counts: [] } }))
    )
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
    vi.stubGlobal('fetch', fetchMock)
    const url = () => new URL((fetchMock.mock.calls.at(-1) as unknown as [string])[0])
    await getDepartmentTickets({ ...EMPTY_LIST_PARAMS, follow_up: true })
    expect(url().searchParams.get('follow_up')).toBe('1')
    await getMyTickets({ ...EMPTY_LIST_PARAMS, follow_up: true })
    expect(url().searchParams.has('follow_up')).toBe(false)
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('the Follow-up pill toggles and shows its pressed state', () => {
    const onChange = vi.fn()
    const render = (followUp: boolean) =>
      act(() => {
        root ??= createRoot(container)
        root.render(
          <FilterPills
            statusPills={[]}
            priorityPills={[]}
            statusFilter={null}
            priorityFilter={null}
            onStatusChange={() => {}}
            onPriorityChange={() => {}}
            followUp={followUp}
            onFollowUpChange={onChange}
          />
        )
      })
    render(false)
    const pill = () => Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Follow-up')!
    expect(pill().getAttribute('aria-pressed')).toBe('false')
    act(() => pill().click())
    expect(onChange).toHaveBeenCalledWith(true)
    render(true)
    expect(pill().getAttribute('aria-pressed')).toBe('true')
  })

  it('the dashboard tile goes to the department list with follow_up=1', () => {
    act(() => {
      root = createRoot(container)
      root.render(<StatCard value={3} label="Follow-ups" status="Follow-up" href="/tickets?follow_up=1" cardClass="bg-amber-100" />)
    })
    act(() => container.querySelector('button')!.click())
    expect(h.push).toHaveBeenCalledWith('/tickets?follow_up=1')
    expect(container.textContent).toContain('3')
  })
})
