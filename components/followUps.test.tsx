// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({
  playAlarm: vi.fn(),
  toast: vi.fn(),
  stopAlarmRepeat: vi.fn(),
}))

vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('@/components/Toast', () => ({ toast: h.toast }))
vi.mock('@/lib/alarm', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/alarm')>()),
  playAlarm: h.playAlarm,
  stopAlarmRepeat: h.stopAlarmRepeat,
  previewAlarm: vi.fn(async () => true),
}))
vi.mock('@/hooks/useNewTicketAlarm', async importOriginal => {
  const real = await importOriginal<typeof import('@/hooks/useNewTicketAlarm')>()
  const { useSyncExternalStore } = await import('react')
  const notifications = await import('@/lib/notifications')
  return {
    ...real,
    useNewTicketAlarm: () => ({
      eligible: true,
      state: 'on' as const,
      // keep the module's own subscription out of the way
      items: useSyncExternalStore(notifications.subscribeNotifications, notifications.getNotifications, () => []),
    }),
  }
})

import NotificationBell from '@/components/NotificationBell'
import { announceFollowUps } from '@/hooks/useNewTicketAlarm'
import { clipBody, describeFollowUps, followUpLine, getFollowUps, type FollowUp } from '@/lib/followUps'
import {
  addFollowUps,
  addNotifications,
  clearNotifications,
  getNotifications,
  markAllRead,
  markRead,
  notificationKey,
  unreadCount,
} from '@/lib/notifications'
import { createNewTicketWatcher, POLL_VISIBLE_MS } from '@/lib/newTicketWatcher'

const row = (id: number, over: Partial<FollowUp> = {}): FollowUp => ({
  id,
  ticket_id: 40,
  ticket_number: '10-040-2026',
  department_id: 1,
  priority_id: 2,
  priority: 'Urgent',
  requester: 'Ana Cruz',
  body: 'Is anyone coming?',
  is_follow_up: true,
  assigned_user: 7,
  assigned_name: 'Ben',
  created_at: '2026-12-14T08:00:00Z',
  ...over,
})

beforeEach(() => {
  h.playAlarm.mockReset()
  h.toast.mockReset()
  h.stopAlarmRepeat.mockReset()
  sessionStorage.clear()
  clearNotifications()
})

describe('follow-up text', () => {
  it('clips the body to 80 characters on one line', () => {
    const long = 'word '.repeat(40)
    const clipped = clipBody(long)
    expect(clipped.length).toBeLessThanOrEqual(80)
    expect(clipped.endsWith('…')).toBe(true)
    expect(clipBody('  a\n\n b  ')).toBe('a b')
    expect(clipBody(null)).toBe('')
  })

  it('names follow-ups and ordinary messages differently', () => {
    expect(followUpLine(row(1))).toBe('Follow-up on 10-040-2026: Is anyone coming?')
    expect(followUpLine(row(1, { is_follow_up: false, body: 'Thanks' }))).toBe('Message on 10-040-2026: Thanks')
    expect(describeFollowUps([row(1), row(2)])).toMatch(/^2 follow-ups, starting with Follow-up on 10-040-2026/)
  })
})

describe('the follow-up feed', () => {
  const fetchMock = vi.fn()
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
  const urlOf = (i: number) => (fetchMock.mock.calls[i][0] as string).replace(/^.*\/api/, '')

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('asks for /tickets/follow-ups with no cursor the first time, then after_id', async () => {
    fetchMock.mockImplementation(async () => json({ result: { follow_ups: [], latest_id: 12, has_more: false } }))
    await getFollowUps()
    await getFollowUps(12)
    expect(urlOf(0)).toBe('/tickets/follow-ups')
    expect(urlOf(1)).toBe('/tickets/follow-ups?after_id=12')
  })

  it('reads follow_ups, latest_id and has_more, and copes with a missing body', async () => {
    fetchMock.mockResolvedValueOnce(json({ result: { follow_ups: [row(13)], latest_id: 13, has_more: true } }))
    expect(await getFollowUps(12)).toEqual({ tickets: [row(13)], latest_id: 13, has_more: true })
    fetchMock.mockResolvedValueOnce(json({}))
    expect(await getFollowUps(13)).toEqual({ tickets: [], latest_id: 13, has_more: false })
  })

  function watch() {
    const onNew = vi.fn()
    const watcher = createNewTicketWatcher<FollowUp>({
      fetchNew: getFollowUps,
      onNew,
      hasToken: () => true,
      isHidden: () => false,
      subscribeAuth: () => () => {},
    })
    return { watcher, onNew }
  }

  it('seeds the cursor on the first poll without announcing old rows, then continues from it', async () => {
    vi.useFakeTimers()
    fetchMock
      .mockResolvedValueOnce(json({ result: { follow_ups: [row(5)], latest_id: 20, has_more: false } })) // baseline
      .mockResolvedValueOnce(json({ result: { follow_ups: [row(21)], latest_id: 21, has_more: false } }))
    const { watcher, onNew } = watch()
    watcher.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(onNew).not.toHaveBeenCalled()
    expect(urlOf(0)).toBe('/tickets/follow-ups')

    await vi.advanceTimersByTimeAsync(POLL_VISIBLE_MS)
    expect(urlOf(1)).toBe('/tickets/follow-ups?after_id=20')
    expect(onNew).toHaveBeenCalledWith([row(21)])
    watcher.stop()
  })

  it('polls again straight away while has_more is set', async () => {
    vi.useFakeTimers()
    fetchMock
      .mockResolvedValueOnce(json({ result: { follow_ups: [], latest_id: 20, has_more: false } }))
      .mockResolvedValueOnce(json({ result: { follow_ups: [row(21)], latest_id: 21, has_more: true } }))
      .mockResolvedValueOnce(json({ result: { follow_ups: [row(22)], latest_id: 22, has_more: false } }))
    const { watcher, onNew } = watch()
    watcher.start()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(POLL_VISIBLE_MS)
    // reading a Response body takes real event-loop turns, which fake timers don't flush
    await vi.waitFor(() => expect(onNew).toHaveBeenCalledTimes(2))
    expect(urlOf(2)).toBe('/tickets/follow-ups?after_id=21')
    watcher.stop()
  })

  it('stops for good on a 403 (the user gets no follow-ups)', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ message: 'No.' }), { status: 403 }))
    const { watcher } = watch()
    watcher.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(watcher.isRunning()).toBe(false)
  })
})

describe('announcing requester messages', () => {
  it('a follow-up goes on the list, rings the follow-up sound and toasts', () => {
    announceFollowUps([row(1)])
    expect(getNotifications()).toHaveLength(1)
    expect(h.playAlarm).toHaveBeenCalledWith({ followUp: true })
    expect(h.toast).toHaveBeenCalledWith('Follow-up on 10-040-2026: Is anyone coming?', 'info', expect.any(Number))
  })

  it('an ordinary message goes on the list quietly: no sound, no toast', () => {
    announceFollowUps([row(2, { is_follow_up: false, body: 'Thank you' })])
    expect(getNotifications()).toHaveLength(1)
    expect(getNotifications()[0].kind).toBe('message')
    expect(h.playAlarm).not.toHaveBeenCalled()
    expect(h.toast).not.toHaveBeenCalled()
  })

  it('a batch with both rings once, and the toast counts only the follow-ups', () => {
    announceFollowUps([row(3, { is_follow_up: false }), row(4), row(5)])
    expect(getNotifications()).toHaveLength(3)
    expect(h.playAlarm).toHaveBeenCalledTimes(1)
    expect(h.toast).toHaveBeenCalledTimes(1)
    expect(h.toast.mock.calls[0][0]).toMatch(/^2 follow-ups/)
  })

  it('never uses the new-ticket Urgent sound', () => {
    announceFollowUps([row(6, { priority: 'Urgent' })])
    expect(h.playAlarm).toHaveBeenCalledWith({ followUp: true })
  })
})

describe('the notification list', () => {
  it('adds an entry per message, newest first, even for the same ticket', () => {
    addFollowUps([row(1), row(2, { is_follow_up: false, body: 'Thanks' })])
    const list = getNotifications()
    expect(list.map(n => notificationKey(n))).toEqual(['m:2', 'm:1'])
    expect(list.every(n => n.id === 40)).toBe(true)
    expect(list.map(n => n.kind)).toEqual(['message', 'follow_up'])
  })

  it('skips a message it already has', () => {
    addFollowUps([row(1)])
    addFollowUps([row(1), row(2)])
    expect(getNotifications()).toHaveLength(2)
  })

  it('keeps new-ticket entries as they were, next to the messages', () => {
    addNotifications([
      {
        id: 40,
        ticket_number: '10-040-2026',
        department_id: 1,
        department: 'IT',
        subject: 'Printer',
        name_of_area: null,
        priority: null,
        requester: null,
        created_at: '',
      },
    ])
    addFollowUps([row(1)])
    const list = getNotifications()
    expect(list).toHaveLength(2) // the same ticket id, two different entries
    const ticket = list.find(n => !n.kind)!
    expect('kind' in ticket).toBe(false)
    expect('key' in ticket).toBe(false)
    expect(notificationKey(ticket)).toBe('t:40')
  })

  it('counts them as unread and marks them read by key or all at once', () => {
    addFollowUps([row(1), row(2, { is_follow_up: false })])
    expect(unreadCount(getNotifications())).toBe(2)
    markRead('m:1')
    expect(unreadCount(getNotifications())).toBe(1)
    markRead(40) // a ticket-number id does not match a message entry
    expect(unreadCount(getNotifications())).toBe(1)
    markAllRead()
    expect(unreadCount(getNotifications())).toBe(0)
  })
})

describe('the bell', () => {
  let container: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
  })
  afterEach(() => {
    act(() => root?.unmount())
    root = null
    container.remove()
    document.body.innerHTML = ''
  })

  async function open() {
    await act(async () => {
      root = createRoot(container)
      root.render(<NotificationBell />)
    })
    await act(async () => document.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click())
  }

  const links = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('[role="dialog"] a'))

  it('lists follow-ups (amber) and messages with the conversation link, and counts them unread', async () => {
    addFollowUps([row(1), row(2, { is_follow_up: false, body: 'Thank you', ticket_id: 41, ticket_number: '10-041-2026' })])
    await act(async () => {
      root = createRoot(container)
      root.render(<NotificationBell />)
    })
    const badge = document.querySelector('button[aria-haspopup="dialog"]')!
    expect(badge.getAttribute('aria-label')).toBe('Notifications, 2 unread')

    await act(async () => (badge as HTMLButtonElement).click())
    const [message, followUp] = links() // newest first
    expect(followUp.textContent).toContain('Follow-up on 10-040-2026')
    expect(followUp.textContent).toContain('Is anyone coming?')
    expect(followUp.getAttribute('href')).toBe('/tickets/40#conversation')
    expect(followUp.className).toContain('bg-amber-50')

    expect(message.textContent).toContain('Message on 10-041-2026')
    expect(message.textContent).toContain('Thank you')
    expect(message.getAttribute('href')).toBe('/tickets/41#conversation')
    expect(message.className).not.toContain('bg-amber-50') // quiet entry: no amber
  })

  it('leaves a new-ticket entry linking to the plain ticket page', async () => {
    addNotifications([
      {
        id: 9,
        ticket_number: '10-009-2026',
        department_id: 1,
        department: 'IT',
        subject: 'Printer',
        name_of_area: null,
        priority: null,
        requester: null,
        created_at: '',
      },
    ])
    await open()
    expect(links()[0].getAttribute('href')).toBe('/tickets/9')
    expect(links()[0].textContent).toContain('10-009-2026')
  })

  it('clicking a follow-up marks only that one read and stops a repeating alarm', async () => {
    addFollowUps([row(1), row(2, { ticket_id: 41, ticket_number: '10-041-2026' })])
    await open()
    expect(h.stopAlarmRepeat).toHaveBeenCalledTimes(1) // opening the bell
    links()[1].addEventListener('click', e => e.preventDefault())
    await act(async () => links()[1].click())
    expect(h.stopAlarmRepeat).toHaveBeenCalledTimes(2)
    expect(getNotifications().find(n => n.key === 'm:1')!.read).toBe(true)
    expect(getNotifications().find(n => n.key === 'm:2')!.read).toBe(false)
  })
})
