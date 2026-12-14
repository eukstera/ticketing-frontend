// @vitest-environment jsdom
import { act, useState } from 'react'
import { renderToString } from 'react-dom/server'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({
  user: null as unknown,
  toast: vi.fn(),
  getTicket: vi.fn(),
  getEmployees: vi.fn(),
  requestHelp: vi.fn(),
  cancelHelpRequest: vi.fn(),
  acceptHelpRequest: vi.fn(),
  addBuddy: vi.fn(),
  removeBuddy: vi.fn(),
  assignTicket: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn() }) }))
vi.mock('@/hooks/useUser', () => ({ useUser: () => h.user }))
vi.mock('@/hooks/useAuthGuard', () => ({ useAuthGuard: () => true }))
vi.mock('@/components/NavBar', () => ({ default: () => null }))
vi.mock('@/components/ConversationPanel', () => ({ default: () => null }))
vi.mock('@/components/Toast', () => ({ toast: h.toast }))
vi.mock('@/lib/employees', () => ({ getEmployees: h.getEmployees }))
vi.mock('@/lib/tickets', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/tickets')>()),
  getTicket: h.getTicket,
  assignTicket: h.assignTicket,
}))
vi.mock('@/lib/handlers', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/handlers')>()),
  requestHelp: h.requestHelp,
  cancelHelpRequest: h.cancelHelpRequest,
  acceptHelpRequest: h.acceptHelpRequest,
  addBuddy: h.addBuddy,
  removeBuddy: h.removeBuddy,
}))

import TicketDetailPage from '@/app/tickets/[id]/page'
import AddHandlerModal from '@/components/AddHandlerModal'
import AskForHelpModal from '@/components/AskForHelpModal'
import AssignModal from '@/components/AssignModal'
import ChangeAssigneeModal from '@/components/ChangeAssigneeModal'
import HelpBadges from '@/components/department-tickets/HelpBadges'
import HandlersSection from '@/components/handlers/HandlersSection'
import HelpersPicker from '@/components/handlers/HelpersPicker'
import HelpRequestBanner from '@/components/handlers/HelpRequestBanner'
import { ApiError } from '@/lib/api'
import type { AuthUser } from '@/lib/auth'
import type { Employee } from '@/lib/employees'
import { BUDDY_CAP, HELP_NOTE_MAX } from '@/lib/handlers'
import type { Handler } from '@/types'

const user = (id: number, key: string, name: string, department_id = 1) =>
  ({ id, department_id, first_name: 'U', last_name: String(id), role: { id: 1, name, key } }) as unknown as AuthUser
const head = user(1, 'department-head', 'Department Head')
const lead = user(5, 'user', 'Normal User')
const buddyUser = user(6, 'user', 'Normal User')
const other = user(7, 'user', 'Normal User')
const secretary = user(8, 'secretary', 'Section Secretary')

const handler = (id: number, name: string, role: 'lead' | 'buddy'): Handler => ({
  id,
  name,
  role,
  added_via: role === 'lead' ? 'assigned' : 'request',
  added_at: '2026-01-01T00:00:00Z',
})
const HANDLERS = [handler(5, 'Ben Reyes', 'lead'), handler(6, 'Cora Diaz', 'buddy'), handler(9, 'Dan Lim', 'buddy')]

const ticket = (over: Record<string, unknown> = {}) => ({
  id: 5,
  ticket_number: '10-005-2026',
  department: { id: 1, name: 'ICT' },
  status: { id: 2, label: 'In-progress' },
  priority: { id: 1, level: 'Low', sla_days: 5 },
  type: 'IT',
  details: {},
  requester: { name: 'Ana' },
  requester_email: null,
  assignee: { id: 5, first_name: 'Ben', last_name: 'Reyes' },
  handlers: HANDLERS,
  open_help_request: null,
  is_overdue: false,
  due_at: null,
  timeline: [],
  comments: [],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
})

const REQUEST = { id: 31, note: 'Printer driver is beyond me', requested_by: 'Ben Reyes', created_at: '2026-01-02T00:00:00Z' }

const emp = (id: number, first: string, last: string): Employee => ({
  id,
  department_id: 1,
  first_name: first,
  last_name: last,
  designation: 'Staff',
})
const STAFF = [emp(5, 'Ben', 'Reyes'), emp(6, 'Cora', 'Diaz'), emp(9, 'Dan', 'Lim'), emp(10, 'Eva', 'Ong'), emp(11, 'Fay', 'Poe')]

const params = Object.assign(Promise.resolve({ id: '5' }), { status: 'fulfilled', value: { id: '5' } })

let container: HTMLDivElement
let root: Root | null = null

async function mount(node: React.ReactNode) {
  await act(async () => {
    root = createRoot(container)
    root.render(node)
  })
  await act(async () => {})
}

async function renderPage(who: AuthUser, over: Record<string, unknown> = {}) {
  h.user = who
  h.getTicket.mockResolvedValue({ result: { ticket: ticket(over) } })
  await mount(<TicketDetailPage params={params as Promise<{ id: string }>} />)
}

const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel)
const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
const btn = (text: string) => buttons().find(b => b.textContent?.trim() === text) ?? null
const label = (aria: string) => q<HTMLButtonElement>(`button[aria-label="${aria}"]`)
const dialog = () => q('[role="dialog"]')
const alerts = () => Array.from(document.querySelectorAll('[role="alert"]')).map(el => el.textContent)

async function click(el: Element | null) {
  await act(async () => {
    ;(el as HTMLElement).click()
  })
  await act(async () => {})
}

function setValue(el: HTMLTextAreaElement | HTMLInputElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  for (const fn of Object.values(h)) if (typeof fn === 'function') (fn as ReturnType<typeof vi.fn>).mockReset()
  h.getEmployees.mockResolvedValue({ result: { users: STAFF } })
  h.requestHelp.mockResolvedValue({ success: true })
  h.cancelHelpRequest.mockResolvedValue({ success: true })
  h.acceptHelpRequest.mockResolvedValue({ success: true })
  h.addBuddy.mockResolvedValue({ success: true })
  h.removeBuddy.mockResolvedValue({ success: true })
  h.assignTicket.mockResolvedValue({ success: true })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  vi.restoreAllMocks()
})

describe('HandlersSection', () => {
  const base = {
    handlers: HANDLERS,
    currentUserId: 7,
    canManage: false,
    atCap: false,
    capHint: 'Full.',
    canAsk: false,
    waitingRequest: null,
    busy: false,
    onAsk: vi.fn(),
    onCancelRequest: vi.fn(),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    onLeave: vi.fn(),
  }

  it('shows the lead first, marked Lead, then the buddies', async () => {
    await mount(<HandlersSection {...base} handlers={[HANDLERS[1], HANDLERS[0], HANDLERS[2]]} />)
    const chips = Array.from(document.querySelectorAll('li')).map(li => li.textContent)
    expect(chips).toEqual(['Ben ReyesLead', 'Cora Diaz', 'Dan Lim'])
  })

  it('gives a Section Head a remove (x) on each buddy, never on the lead', async () => {
    const onRemove = vi.fn()
    await mount(<HandlersSection {...base} canManage onRemove={onRemove} />)
    expect(label('Remove Ben Reyes')).toBeNull()
    await click(label('Remove Cora Diaz'))
    expect(onRemove).toHaveBeenCalledWith(HANDLERS[1])
  })

  it('gives a buddy Leave on their own chip only', async () => {
    const onLeave = vi.fn()
    await mount(<HandlersSection {...base} currentUserId={6} onLeave={onLeave} />)
    expect(buttons().filter(b => b.textContent?.includes('Leave'))).toHaveLength(1)
    await click(btn('Leave'))
    expect(onLeave).toHaveBeenCalledWith(HANDLERS[1])
    expect(label('Remove Dan Lim')).toBeNull()
  })

  it('offers no controls to a plain viewer', async () => {
    await mount(<HandlersSection {...base} />)
    expect(buttons()).toHaveLength(0)
  })

  it('shows Ask for help to the lead, then "Waiting for a helper…" with Cancel', async () => {
    const onAsk = vi.fn()
    const onCancelRequest = vi.fn()
    await mount(<HandlersSection {...base} canAsk onAsk={onAsk} />)
    await click(btn('Ask for help'))
    expect(onAsk).toHaveBeenCalled()
    act(() => root?.unmount())
    root = null
    await mount(<HandlersSection {...base} waitingRequest={REQUEST} onCancelRequest={onCancelRequest} />)
    expect(document.body.textContent).toContain('Waiting for a helper…')
    expect(btn('Ask for help')).toBeNull()
    await click(btn('Cancel'))
    expect(onCancelRequest).toHaveBeenCalled()
  })

  it('disables Add handler at the cap and says why', async () => {
    await mount(<HandlersSection {...base} canManage atCap capHint="Five is the most." />)
    expect(btn('Add handler')!.disabled).toBe(true)
    expect(document.body.textContent).toContain('Five is the most.')
  })
})

describe('HelpRequestBanner', () => {
  it('says who needs a hand and why, with an Accept button', async () => {
    const onAccept = vi.fn()
    await mount(<HelpRequestBanner leadName="Ben Reyes" note="Printer driver" accepting={false} onAccept={onAccept} />)
    expect(document.body.textContent).toContain('Ben Reyes needs a hand: Printer driver')
    await click(btn('Accept'))
    expect(onAccept).toHaveBeenCalled()
  })

  it('leaves out the colon without a note, and waits while accepting', async () => {
    await mount(<HelpRequestBanner leadName="Ben Reyes" note={null} accepting onAccept={vi.fn()} />)
    expect(document.body.textContent).toContain('Ben Reyes needs a hand')
    expect(document.body.textContent).not.toContain('needs a hand:')
    expect(btn('Accepting…')!.disabled).toBe(true)
  })
})

describe('AskForHelpModal', () => {
  it('sends an empty note when none is typed', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    await mount(<AskForHelpModal isOpen ticketId={5} ticketNumber="10-005-2026" onClose={vi.fn()} onSubmit={onSubmit} />)
    await click(dialog()!.querySelector('button[type="submit"]'))
    expect(onSubmit).toHaveBeenCalledWith(5, '')
  })

  it('sends the trimmed note and closes', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    await mount(<AskForHelpModal isOpen ticketId={5} onClose={onClose} onSubmit={onSubmit} />)
    setValue(q<HTMLTextAreaElement>('textarea')!, '  Need a second pair of hands ')
    await click(dialog()!.querySelector('button[type="submit"]'))
    expect(onSubmit).toHaveBeenCalledWith(5, 'Need a second pair of hands')
    expect(onClose).toHaveBeenCalled()
  })

  it('caps the note and keeps the dialog open with the server message on failure', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(409, 'A help request is already open on this ticket.'))
    await mount(<AskForHelpModal isOpen ticketId={5} onClose={vi.fn()} onSubmit={onSubmit} />)
    expect(q<HTMLTextAreaElement>('textarea')!.maxLength).toBe(HELP_NOTE_MAX)
    await click(dialog()!.querySelector('button[type="submit"]'))
    expect(alerts()).toContain('A help request is already open on this ticket.')
    expect(dialog()).not.toBeNull()
  })

  it('renders nothing when closed', async () => {
    await mount(<AskForHelpModal isOpen={false} ticketId={5} onClose={vi.fn()} onSubmit={vi.fn()} />)
    expect(dialog()).toBeNull()
  })
})

describe('HelpersPicker', () => {
  const many = [...STAFF, emp(12, 'Gil', 'Qui'), emp(13, 'Hana', 'Ruiz')]
  const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))

  function Harness({ lead = null, start = [] as number[] }: { lead?: number | null; start?: number[] }) {
    const [ids, setIds] = useState<number[]>(start)
    return <HelpersPicker employees={many} value={ids} onChange={setIds} leadId={lead} />
  }

  it('lists the staff without the lead and toggles picks', async () => {
    await mount(<Harness lead={5} />)
    expect(boxes()).toHaveLength(many.length - 1)
    expect(document.body.textContent).not.toContain('Ben Reyes')
    await click(boxes()[0])
    expect(boxes()[0].checked).toBe(true)
    expect(document.body.textContent).toContain('1 selected')
    await click(boxes()[0])
    expect(boxes()[0].checked).toBe(false)
  })

  it('stops at the cap: the rest are disabled and a hint says so, until one is unticked', async () => {
    await mount(<Harness start={[5, 6, 9, 10, 11]} />)
    expect(BUDDY_CAP).toBe(5)
    const unchecked = boxes().filter(b => !b.checked)
    expect(unchecked).toHaveLength(2)
    expect(unchecked.every(b => b.disabled)).toBe(true)
    expect(document.body.textContent).toContain('at most 5 helpers')
    await click(boxes().find(b => b.checked)!)
    expect(boxes().filter(b => !b.checked).every(b => !b.disabled)).toBe(true)
  })

  it('shows the API error and the empty state', async () => {
    await mount(<HelpersPicker employees={[]} value={[]} onChange={vi.fn()} error="Nope." />)
    expect(document.body.textContent).toContain('No personnel available')
    expect(alerts()).toContain('Nope.')
  })
})

describe('AddHandlerModal', () => {
  it('leaves out the lead and the current buddies, and adds the pick', async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    await mount(
      <AddHandlerModal isOpen ticketId={5} departmentId={1} handlerIds={[5, 6, 9]} onClose={onClose} onAdd={onAdd} />
    )
    const names = Array.from(document.querySelectorAll('[role="dialog"] p.font-medium')).map(p => p.textContent)
    expect(names).toEqual(['Eva Ong', 'Fay Poe'])
    expect(h.getEmployees).toHaveBeenCalledWith(1, expect.anything())
    expect(btn('Add')!.disabled).toBe(true)
    await click(buttons().find(b => b.textContent?.includes('Eva Ong')) ?? null)
    await click(btn('Add'))
    expect(onAdd).toHaveBeenCalledWith(5, STAFF[3])
    expect(onClose).toHaveBeenCalled()
  })

  it('is disabled at the cap with the hint', async () => {
    await mount(
      <AddHandlerModal isOpen ticketId={5} departmentId={1} handlerIds={[5]} atCap capHint="Five is the most." onClose={vi.fn()} onAdd={vi.fn()} />
    )
    expect(document.body.textContent).toContain('Five is the most.')
    expect(btn('Add')!.disabled).toBe(true)
    expect(buttons().find(b => b.textContent?.includes('Eva Ong'))!.disabled).toBe(true)
  })

  it('keeps the dialog open and shows the server message when the add fails', async () => {
    const onAdd = vi.fn().mockRejectedValue(new ApiError(422, 'That person is not active staff.'))
    const onClose = vi.fn()
    await mount(<AddHandlerModal isOpen ticketId={5} departmentId={1} handlerIds={[5]} onClose={onClose} onAdd={onAdd} />)
    await click(buttons().find(b => b.textContent?.includes('Eva Ong')) ?? null)
    await click(btn('Add'))
    expect(alerts()).toContain('That person is not active staff.')
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('ChangeAssigneeModal', () => {
  it('says the current lead stays on as a helper', async () => {
    await mount(
      <ChangeAssigneeModal
        isOpen
        ticketId={5}
        ticketStatus="In-progress"
        departmentId={1}
        currentAssigneeId={5}
        currentAssigneeName="Ben Reyes"
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    )
    expect(dialog()!.textContent).toContain('Ben Reyes, the current lead, will stay on this ticket as a helper.')
  })
})

describe('AssignModal helpers', () => {
  const pickLead = async () => {
    await click(buttons().find(b => b.textContent?.includes('Ben Reyes') && b.getAttribute('aria-pressed') !== null) ?? null)
  }

  it('lets a Section Head pick helpers and sends them with the assignee', async () => {
    h.user = head
    const onAssign = vi.fn().mockResolvedValue(undefined)
    await mount(<AssignModal isOpen ticketId={5} onClose={vi.fn()} onAssign={onAssign} />)
    expect(document.body.textContent).toContain('Helpers (optional)')
    await pickLead()
    await click(document.querySelector('#f-buddy_ids input[type="checkbox"]'))
    await click(btn('Assign'))
    expect(onAssign).toHaveBeenCalledWith(5, 5, [6])
  })

  it('drops a picked helper who is then chosen as the assignee', async () => {
    h.user = head
    const onAssign = vi.fn().mockResolvedValue(undefined)
    await mount(<AssignModal isOpen ticketId={5} onClose={vi.fn()} onAssign={onAssign} />)
    await click(document.querySelector('#f-buddy_ids input[type="checkbox"]')) // Ben first
    await pickLead()
    await click(btn('Assign'))
    expect(onAssign).toHaveBeenCalledWith(5, 5)
  })

  it('offers no helpers to anyone else and sends only the assignee', async () => {
    h.user = other
    const onAssign = vi.fn().mockResolvedValue(undefined)
    await mount(<AssignModal isOpen ticketId={5} onClose={vi.fn()} onAssign={onAssign} />)
    expect(document.body.textContent).not.toContain('Helpers')
    await pickLead()
    await click(btn('Assign'))
    expect(onAssign).toHaveBeenCalledWith(5, 5)
  })
})

describe('Help badges on list rows', () => {
  const html = (t: object) => renderToString(<HelpBadges ticket={t} />)

  it('shows Help needed when a request is open and Helper on a buddy row', () => {
    expect(html({ open_help_request: true })).toContain('Help needed')
    expect(html({ open_help_request: true })).not.toContain('Helper')
    expect(html({ is_buddy: true })).toContain('Helper')
    expect(html({ is_buddy: true })).not.toContain('Help needed')
    expect(html({ open_help_request: true, is_buddy: true })).toContain('Help needed')
  })

  it('shows nothing on an ordinary row', () => {
    expect(html({})).toBe('')
    expect(html({ open_help_request: null, is_buddy: false })).toBe('')
  })
})

describe('Ticket page: Handlers', () => {
  it('lists the handlers and lets a Section Head add and remove', async () => {
    await renderPage(head)
    expect(q('ul[aria-label="Handlers"]')!.textContent).toContain('Cora Diaz')
    expect(btn('Add handler')).not.toBeNull()
    await click(label('Remove Cora Diaz'))
    expect(h.removeBuddy).toHaveBeenCalledWith(5, 6)
    expect(h.toast).toHaveBeenCalledWith('Cora Diaz removed from this ticket')
  })

  it('adds a handler through the modal', async () => {
    await renderPage(head)
    await click(btn('Add handler'))
    await click(buttons().find(b => b.textContent?.includes('Eva Ong')) ?? null)
    await click(btn('Add'))
    expect(h.addBuddy).toHaveBeenCalledWith(5, 10)
    expect(h.toast).toHaveBeenCalledWith('Eva Ong added as a helper')
  })

  it('shows a 422 from add (the cap) in the dialog', async () => {
    h.addBuddy.mockRejectedValue(new ApiError(422, 'That person is not active staff.'))
    await renderPage(head)
    await click(btn('Add handler'))
    await click(buttons().find(b => b.textContent?.includes('Eva Ong')) ?? null)
    await click(btn('Add'))
    expect(alerts().join(' ')).toContain('That person is not active staff.')
  })

  it('disables Add handler with a hint when the ticket has 5 buddies', async () => {
    const full = [handler(5, 'Ben Reyes', 'lead'), ...[6, 9, 10, 11, 12].map(i => handler(i, `Buddy ${i}`, 'buddy'))]
    await renderPage(head, { handlers: full })
    expect(btn('Add handler')!.disabled).toBe(true)
    expect(document.body.textContent).toContain('already has 5 helpers')
  })

  it('lets a buddy leave', async () => {
    await renderPage(buddyUser)
    expect(btn('Add handler')).toBeNull()
    expect(label('Remove Dan Lim')).toBeNull()
    await click(btn('Leave'))
    expect(h.removeBuddy).toHaveBeenCalledWith(5, 6)
    expect(h.toast).toHaveBeenCalledWith('You left this ticket')
  })

  it('shows a 404 on remove as the deleted-ticket page', async () => {
    h.removeBuddy.mockRejectedValue(new ApiError(404, 'Not found'))
    await renderPage(head)
    await click(label('Remove Cora Diaz'))
    expect(document.body.textContent).toContain('deleted')
  })
})

describe('Ticket page: asking for help', () => {
  it('lets the lead ask with a note, then shows "Waiting for a helper…" and Cancel', async () => {
    await renderPage(lead)
    await click(btn('Ask for help'))
    setValue(q<HTMLTextAreaElement>('[role="dialog"] textarea')!, 'Printer driver')
    await click(dialog()!.querySelector('button[type="submit"]'))
    expect(h.requestHelp).toHaveBeenCalledWith(5, 'Printer driver')

    h.getTicket.mockResolvedValue({ result: { ticket: ticket({ open_help_request: REQUEST }) } })
    act(() => root?.unmount())
    root = null
    await renderPage(lead, { open_help_request: REQUEST })
    expect(document.body.textContent).toContain('Waiting for a helper…')
    expect(btn('Ask for help')).toBeNull()
    await click(btn('Cancel'))
    expect(h.cancelHelpRequest).toHaveBeenCalledWith(5, 31)
  })

  it('does not offer it on an Open ticket or to a non-lead', async () => {
    await renderPage(lead, { status: { id: 1, label: 'Open' } })
    expect(btn('Ask for help')).toBeNull()
    act(() => root?.unmount())
    root = null
    await renderPage(other)
    expect(btn('Ask for help')).toBeNull()
  })

  it('shows the banner with Accept to other staff and joins on accept', async () => {
    await renderPage(other, { open_help_request: REQUEST })
    expect(document.body.textContent).toContain('Ben Reyes needs a hand: Printer driver is beyond me')
    await click(btn('Accept'))
    expect(h.acceptHelpRequest).toHaveBeenCalledWith(31)
    expect(h.toast).toHaveBeenCalledWith('You joined this ticket as a helper')
  })

  it('lets the Section Secretary accept too', async () => {
    await renderPage(secretary, { open_help_request: REQUEST })
    expect(btn('Accept')).not.toBeNull()
  })

  it('toasts "Someone already accepted" on a 409', async () => {
    h.acceptHelpRequest.mockRejectedValue(new ApiError(409, 'Someone already accepted this request.'))
    await renderPage(other, { open_help_request: REQUEST })
    await click(btn('Accept'))
    expect(h.toast).toHaveBeenCalledWith('Someone already accepted', 'error')
  })

  it('hides the banner from the lead and from someone already helping', async () => {
    await renderPage(lead, { open_help_request: REQUEST })
    expect(btn('Accept')).toBeNull()
    act(() => root?.unmount())
    root = null
    await renderPage(buddyUser, { open_help_request: REQUEST })
    expect(btn('Accept')).toBeNull()
  })

  it('shows a 409 on ask in the dialog', async () => {
    h.requestHelp.mockRejectedValue(new ApiError(409, 'Conflict'))
    await renderPage(lead)
    await click(btn('Ask for help'))
    await click(dialog()!.querySelector('button[type="submit"]'))
    expect(alerts().join(' ')).toContain('Help can only be requested on Processing, Overdue or Pending tickets')
  })
})

describe('Ticket page: the answer replaces the ticket', () => {
  it('shows the ticket a buddy call returns without loading it again', async () => {
    const joined = ticket({
      open_help_request: null,
      handlers: [...HANDLERS, handler(7, 'Gus Tan', 'buddy')],
      is_buddy: true,
    })
    h.acceptHelpRequest.mockResolvedValue(joined)
    await renderPage(other, { open_help_request: REQUEST })
    expect(h.getTicket).toHaveBeenCalledTimes(1)
    await click(btn('Accept'))
    expect(h.getTicket).toHaveBeenCalledTimes(1)
    expect(btn('Accept')).toBeNull()
    expect(q('ul[aria-label="Handlers"]')!.textContent).toContain('Gus Tan')
  })

  it('reloads the ticket when the call fails, to show what it is now', async () => {
    h.acceptHelpRequest.mockRejectedValue(new ApiError(409, 'Conflict'))
    await renderPage(other, { open_help_request: REQUEST })
    await click(btn('Accept'))
    expect(h.getTicket).toHaveBeenCalledTimes(2)
  })
})
