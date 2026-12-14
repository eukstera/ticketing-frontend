// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({ playAlarm: vi.fn(), toast: vi.fn(), stopAlarmRepeat: vi.fn(), accept: vi.fn() }))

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
  return { ...real, useNewTicketAlarm: () => ({ eligible: true, state: 'on' as const }) }
})
// The bell calls acceptHelpRequest; the predicates and the other calls stay real.
vi.mock('@/lib/handlers', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/handlers')>()),
  acceptHelpRequest: h.accept,
}))

import { renderToString } from 'react-dom/server'
import TimelineStepper from '@/components/department-tickets/TimelineStepper'
import type { DateActivity } from '@/types'
import NotificationBell from '@/components/NotificationBell'
import { announceHelpEvents } from '@/hooks/useNewTicketAlarm'
import { ApiError } from '@/lib/api'
import type { AuthUser } from '@/lib/auth'
import { canCompleteTicket } from '@/lib/complete'
import {
  BUDDY_CAP,
  HELP_ACCEPTED_MESSAGE,
  HELP_ALREADY_OPEN_MESSAGE,
  HELP_STATUS_MESSAGE,
  acceptHelpErrorMessage,
  addBuddy,
  canAcceptHelp,
  canCancelHelp,
  canHandle,
  canManageBuddies,
  canRequestHelp,
  cancelHelpRequest,
  fetchOpenHelpRequests,
  removeBuddy,
  requestHelp,
  requestHelpErrorMessage,
  type HandlerTicket,
} from '@/lib/handlers'
import { describeHelpEvents, getHelpEvents, helpEventRings, helpEventText, type HelpEvent } from '@/lib/helpEvents'
import { clearNotifications, getNotifications } from '@/lib/notifications'
import { createNewTicketWatcher } from '@/lib/newTicketWatcher'

const user = (id: number, extra: Partial<AuthUser> = {}) =>
  ({ id, department_id: 1, role: { id: 2, name: 'Staff', key: 'staff' }, ...extra }) as AuthUser
const head = user(9, { role: { id: 1, name: 'Section Head', key: 'department-head' } })
const secretary = user(5, { role: { id: 3, name: 'Section Secretary', key: 'encoder' } })

const detail = (over: Partial<HandlerTicket> = {}): HandlerTicket => ({
  status: { id: 2, label: 'In-progress' },
  department: { id: 1 },
  assignee: { id: 7 },
  handlers: [
    { id: 7, role: 'lead' },
    { id: 8, role: 'buddy' },
  ],
  open_help_request: null,
  ...over,
})

const openRequest = { id: 1, note: null, requested_by: 'Ana', created_at: '' }

const event = (id: number, over: Partial<HelpEvent> = {}): HelpEvent => ({
  id,
  type: 'help_requested',
  alarm: true,
  ticket_id: 40,
  ticket_number: '10-040-2026',
  actor_name: 'Ben',
  note: 'Need a second pair of hands',
  help_request_id: 3,
  created_at: '2026-12-14T08:00:00Z',
  ...over,
})

beforeEach(() => {
  h.playAlarm.mockReset()
  h.toast.mockReset()
  h.accept.mockReset()
  sessionStorage.clear()
  clearNotifications()
})

describe('who may do what', () => {
  it('lets the lead and buddies handle, nobody else', () => {
    expect(canHandle(detail(), user(7))).toBe(true)
    expect(canHandle(detail(), user(8))).toBe(true)
    expect(canHandle(detail(), user(20))).toBe(false)
    expect(canHandle(detail(), null)).toBe(false)
  })

  it('trusts the API flags on a list row', () => {
    const row: HandlerTicket = { status: 'In-progress', department_id: 1, is_buddy: true, is_lead: false }
    expect(canHandle(row, user(20))).toBe(true)
    expect(canHandle({ ...row, is_buddy: false }, user(20))).toBe(false)
  })

  it('swaps complete to lead-or-buddy; a Secretary only as a buddy', () => {
    const row = { status: 'In-progress', assigned_activity: { id: 1, created_at: '', user: 'Ana', user_id: 7 } }
    expect(canCompleteTicket(row, user(7))).toBe(true)
    expect(canCompleteTicket({ ...row, is_buddy: true }, user(8))).toBe(true)
    expect(canCompleteTicket(row, user(20))).toBe(false)
    expect(canCompleteTicket({ ...row, is_buddy: false }, secretary)).toBe(false)
    expect(canCompleteTicket({ ...row, is_buddy: true }, secretary)).toBe(true)
    expect(canCompleteTicket({ ...row, status: 'Pending' }, user(7))).toBe(false)
  })

  it('prefers the can_complete the API sends over its own rules', () => {
    const row = { status: 'In-progress', assigned_activity: { id: 1, created_at: '', user: 'Ana', user_id: 7 } }
    expect(canCompleteTicket({ ...row, can_complete: true }, user(20))).toBe(true)
    expect(canCompleteTicket({ ...row, can_complete: true }, secretary)).toBe(true)
    expect(canCompleteTicket({ ...row, can_complete: false }, user(7))).toBe(false)
    expect(canCompleteTicket({ ...row, can_complete: true }, null)).toBe(false)
    expect(canCompleteTicket({ ...row, can_complete: undefined }, user(7))).toBe(true) // older server
  })

  it('lets only the lead ask for help, on 2/4/9, once', () => {
    expect(canRequestHelp(detail(), user(7))).toBe(true)
    expect(canRequestHelp(detail(), user(8))).toBe(false)
    expect(canRequestHelp(detail({ status: { id: 4, label: 'Overdue' } }), user(7))).toBe(true)
    expect(canRequestHelp(detail({ status: { id: 9, label: 'Pending' } }), user(7))).toBe(true)
    expect(canRequestHelp(detail({ status: { id: 1, label: 'Open' } }), user(7))).toBe(false)
    expect(canRequestHelp(detail({ status: { id: 3, label: 'Completed' } }), user(7))).toBe(false)
    expect(canRequestHelp(detail({ open_help_request: openRequest }), user(7))).toBe(false)
  })

  it('lets any other department staff accept, the Secretary and Heads included', () => {
    const open = detail({ open_help_request: openRequest })
    expect(canAcceptHelp(open, user(20))).toBe(true)
    expect(canAcceptHelp(open, head)).toBe(true)
    expect(canAcceptHelp(open, secretary)).toBe(true)
    expect(canAcceptHelp(open, user(8))).toBe(false) // already a buddy
    expect(canAcceptHelp(open, user(20, { department_id: 2 }))).toBe(false)
    expect(canAcceptHelp(detail(), user(20))).toBe(false) // nothing open
  })

  it('lets the lead or a Section Head cancel the open request', () => {
    const open = detail({ open_help_request: openRequest })
    expect(canCancelHelp(open, user(7))).toBe(true)
    expect(canCancelHelp(open, head)).toBe(true)
    expect(canCancelHelp(open, { ...head, department_id: 2 })).toBe(false)
    expect(canCancelHelp(open, user(8))).toBe(false)
    expect(canCancelHelp(detail(), user(7))).toBe(false)
  })

  it('lets the Section Head of the department manage buddies', () => {
    expect(canManageBuddies(detail(), head)).toBe(true)
    expect(canManageBuddies(detail(), user(7))).toBe(false)
    expect(canManageBuddies(detail(), { ...head, department_id: 2 })).toBe(false)
    expect(BUDDY_CAP).toBe(5)
  })
})

describe('error messages', () => {
  it('tells the two request 409s apart by the server text', () => {
    expect(requestHelpErrorMessage(new ApiError(409, 'A help request is already open.'))).toBe(HELP_ALREADY_OPEN_MESSAGE)
    expect(requestHelpErrorMessage(new ApiError(409, 'Help is not allowed in this status.'))).toBe(HELP_STATUS_MESSAGE)
    expect(requestHelpErrorMessage(new ApiError(422, 'x'))).toBe(HELP_STATUS_MESSAGE)
    expect(requestHelpErrorMessage(new ApiError(500, 'x'))).toBeNull()
  })

  it('maps the accept 409 to "Someone already accepted"', () => {
    expect(acceptHelpErrorMessage(new ApiError(409, 'Someone already accepted'))).toBe(HELP_ACCEPTED_MESSAGE)
    expect(acceptHelpErrorMessage(new ApiError(409, 'Someone already accepted this request.'))).toBe(HELP_ACCEPTED_MESSAGE)
    expect(acceptHelpErrorMessage(new ApiError(403, 'no'))).toBeNull()
  })

  it('shows the server text for the other accept 409s', () => {
    expect(acceptHelpErrorMessage(new ApiError(409, 'This help request is no longer open.'))).toBe('This help request is no longer open.')
    expect(acceptHelpErrorMessage(new ApiError(409, 'A ticket can have at most 5 buddies.'))).toBe('A ticket can have at most 5 buddies.')
  })
})

describe('the help calls and the feed', () => {
  const fetchMock = vi.fn()
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
  const call = (i: number) => ({
    url: (fetchMock.mock.calls[i][0] as string).replace(/^.*\/api/, ''),
    init: fetchMock.mock.calls[i][1] as RequestInit,
  })

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
    fetchMock.mockImplementation(async () => json({ success: true, message: 'ok', result: { events: [] } }))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('calls the agreed endpoints', async () => {
    await requestHelp(5, ' need hands ')
    await cancelHelpRequest(5, 3)
    await addBuddy(5, 12)
    await removeBuddy(5, 12)
    expect([call(0).url, call(0).init.method]).toEqual(['/tickets/5/help-requests', 'POST'])
    expect(JSON.parse(call(0).init.body as string)).toEqual({ note: 'need hands' })
    expect([call(1).url, call(1).init.method]).toEqual(['/tickets/5/help-requests/3', 'DELETE'])
    expect([call(2).url, call(2).init.method]).toEqual(['/tickets/5/buddies', 'POST'])
    expect(JSON.parse(call(2).init.body as string)).toEqual({ user_id: 12 })
    expect([call(3).url, call(3).init.method]).toEqual(['/tickets/5/buddies/12', 'DELETE'])
  })

  it('returns the full ticket from each mutation', async () => {
    const ticket = { id: 5, handlers: [{ id: 7, role: 'lead' }] }
    fetchMock.mockImplementation(async () => json({ success: true, message: 'ok', result: { ticket } }))
    expect(await requestHelp(5)).toEqual(ticket)
    expect(await cancelHelpRequest(5, 3)).toEqual(ticket)
    // the bell tests mock acceptHelpRequest in this file; the real one is checked here
    const actual = await vi.importActual<typeof import('@/lib/handlers')>('@/lib/handlers')
    expect(await actual.acceptHelpRequest(3)).toEqual(ticket)
    expect(await addBuddy(5, 12)).toEqual(ticket)
    expect(await removeBuddy(5, 12)).toEqual(ticket)
  })

  it('sends no note when blank, and reads the open requests', async () => {
    await requestHelp(5, '  ')
    expect(JSON.parse(call(0).init.body as string)).toEqual({})
    fetchMock.mockImplementationOnce(async () => json({ result: { help_requests: [{ id: 3, ticket_id: 5 }] } }))
    expect(await fetchOpenHelpRequests()).toEqual([{ id: 3, ticket_id: 5 }])
    expect(call(1).url).toBe('/help-requests/open')
  })

  it('reads /help-events with no cursor first, then after_id', async () => {
    fetchMock.mockImplementation(async () => json({ result: { events: [event(9)], latest_id: 9, has_more: true } }))
    expect(await getHelpEvents()).toEqual({ tickets: [event(9)], latest_id: 9, has_more: true })
    await getHelpEvents(9)
    expect(call(0).url).toBe('/help-events')
    expect(call(1).url).toBe('/help-events?after_id=9')
  })

  it('feeds the watcher like the follow-ups feed: a silent baseline, then new events', async () => {
    vi.useFakeTimers()
    const onNew = vi.fn()
    fetchMock.mockImplementationOnce(async () => json({ result: { events: [], latest_id: 4, has_more: false } }))
    fetchMock.mockImplementationOnce(async () => json({ result: { events: [event(5)], latest_id: 5, has_more: false } }))
    const watcher = createNewTicketWatcher<HelpEvent>({
      fetchNew: getHelpEvents,
      onNew,
      hasToken: () => true,
      isHidden: () => false,
      subscribeAuth: () => () => {},
    })
    watcher.start()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(onNew).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(20_000)
    await vi.waitFor(() => expect(onNew).toHaveBeenCalledWith([event(5)]))
    expect(call(1).url).toBe('/help-events?after_id=4')
    watcher.stop()
  })
})

describe('help events on the bell', () => {
  it('words each type as agreed', () => {
    expect(helpEventText(event(1))).toBe('Help needed on 10-040-2026: Need a second pair of hands')
    expect(helpEventText(event(1, { note: null }))).toBe('Help needed on 10-040-2026')
    expect(helpEventText(event(1, { type: 'added_as_helper' }))).toBe('You were added as helper on 10-040-2026')
    expect(helpEventText(event(1, { type: 'help_accepted', actor_name: 'Ana' }))).toBe('Ana joined 10-040-2026 as helper')
    expect(describeHelpEvents([event(1), event(2)])).toMatch(/^2 help updates, starting with Help needed/)
  })

  it('rings for requests and additions, never for an acceptance', () => {
    expect(helpEventRings(event(1))).toBe(true)
    expect(helpEventRings(event(1, { type: 'added_as_helper' }))).toBe(true)
    expect(helpEventRings(event(1, { type: 'help_accepted', alarm: true }))).toBe(false)
    expect(helpEventRings(event(1, { alarm: false }))).toBe(false)
  })

  it('adds an h:<id> entry, rings once and toasts; an acceptance is quiet', () => {
    announceHelpEvents([event(1), event(2, { type: 'added_as_helper', help_request_id: null })])
    expect(getNotifications().map(n => n.key)).toEqual(['h:2', 'h:1'])
    expect(h.playAlarm).toHaveBeenCalledTimes(1)
    expect(h.toast).toHaveBeenCalledTimes(1)
    announceHelpEvents([event(3, { type: 'help_accepted' })])
    expect(getNotifications()).toHaveLength(3)
    expect(h.playAlarm).toHaveBeenCalledTimes(1)
    announceHelpEvents([event(1)])
    expect(getNotifications()).toHaveLength(3) // no duplicate
  })

  describe('the Accept button', () => {
    let container: HTMLDivElement
    let root: Root

    beforeEach(async () => {
      container = document.createElement('div')
      document.body.appendChild(container)
      root = createRoot(container)
      announceHelpEvents([event(1)])
      await act(async () => {
        root.render(<NotificationBell />)
      })
      await act(async () => {
        container.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click()
      })
    })
    afterEach(() => {
      act(() => root.unmount())
      container.remove()
    })

    const button = () => container.querySelector<HTMLButtonElement>('button[aria-label^="Accept help request"]')

    it('accepts the request and the button goes away', async () => {
      h.accept.mockResolvedValue({ success: true, message: 'ok' })
      expect(container.textContent).toContain('Help needed on 10-040-2026: Need a second pair of hands')
      await act(async () => button()!.click())
      expect(h.accept).toHaveBeenCalledWith(3)
      expect(h.toast).toHaveBeenCalledWith('You joined 10-040-2026 as helper', 'success')
      expect(button()).toBeNull()
    })

    it('says "Someone already accepted" on a 409', async () => {
      h.accept.mockRejectedValue(new ApiError(409, 'Someone already accepted'))
      await act(async () => button()!.click())
      expect(h.toast).toHaveBeenCalledWith('Someone already accepted', 'error')
      expect(button()).toBeNull()
    })

    it('keeps the button after another failure so it can be retried', async () => {
      h.accept.mockRejectedValue(new ApiError(500, 'boom'))
      await act(async () => button()!.click())
      expect(h.toast).toHaveBeenCalledWith(expect.any(String), 'error')
      expect(button()).not.toBeNull()
    })
  })
})

describe('timeline entries', () => {
  const entry = (id: number, categoryId: number, category: string): DateActivity => ({
    id,
    ticket_id: 5,
    date_category_id: categoryId,
    user_id: 0,
    status: 1,
    created_at: '2026-12-14T08:00:00Z',
    date_category: { id: categoryId, category },
    user: 'Ana',
    remarks: null,
  })
  const requested = entry(1, 1, 'Requested Date')

  it('shows the three help categories by id, whatever the label says', () => {
    const html = renderToString(
      <TimelineStepper
        activities={[requested, entry(2, 15, 'x'), entry(3, 16, 'y'), entry(4, 17, 'z')]}
      />
    )
    expect(html).toMatch(/Help requested(<!-- -->)? by Ana/)
    expect(html).toMatch(/Helper joined(<!-- -->)? by Ana/)
    expect(html).toMatch(/Helper removed(<!-- -->)? by Ana/)
  })

  it('still matches by label when the id is missing', () => {
    const html = renderToString(<TimelineStepper activities={[requested, entry(2, 0, 'Helper Joined Date')]} />)
    expect(html).toMatch(/Helper joined(<!-- -->)? by Ana/)
  })
})
