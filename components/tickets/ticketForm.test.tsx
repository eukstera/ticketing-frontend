// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
const replace = vi.fn()
const back = vi.fn()
const toastMock = vi.fn()
const fillBlankTicket = vi.fn()
const createTicket = vi.fn()
const getHospitalAreas = vi.fn()
let currentUser: Record<string, unknown>

vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace, back }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))
vi.mock('@/components/NavBar', () => ({ default: () => null }))
vi.mock('@/components/Toast', () => ({ toast: (...args: unknown[]) => toastMock(...args) }))
vi.mock('@/hooks/useAuthGuard', () => ({ useAuthGuard: () => true }))
vi.mock('@/hooks/useUser', () => ({ useUser: () => currentUser }))
vi.mock('@/lib/lookups', () => ({
  getPriorities: () =>
    Promise.resolve({ result: { priorities: [{ id: 3, level: 'Urgent', sla_days: 1 }, { id: 4, level: 'Simple', sla_days: 5 }] } }),
  getConcernTypes: () =>
    Promise.resolve({ result: { concern_types: [{ id: 1, label: 'Software' }, { id: 2, label: 'Hardware' }] } }),
}))
vi.mock('@/lib/employees', () => ({
  getEmployees: () =>
    Promise.resolve({
      result: {
        users: [
          { id: 5, department_id: 1, first_name: 'Ana', last_name: 'Cruz', designation: 'Staff' },
          { id: 6, department_id: 1, first_name: 'Ben', last_name: 'Reyes', designation: 'Staff' },
        ],
      },
    }),
}))
vi.mock('@/lib/hospitalAreas', () => ({ getHospitalAreas: (...args: unknown[]) => getHospitalAreas(...args) }))
vi.mock('@/lib/fillBlank', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/fillBlank')>()),
  fillBlankTicket: (...args: unknown[]) => fillBlankTicket(...args),
}))
vi.mock('@/lib/tickets', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/tickets')>()),
  createTicket: (...args: unknown[]) => createTicket(...args),
}))

import TicketForm from '@/components/tickets/TicketForm'
import { ApiError } from '@/lib/api'

const staffUser = { id: 5, first_name: 'Ana', last_name: 'Cruz', department_id: 1, role: { id: 2, name: 'Staff' } }
const headUser = { id: 9, first_name: 'Hal', last_name: 'Head', department_id: 1, role: { id: 1, name: 'Department Head' } }

let container: HTMLDivElement
let root: Root | null = null

async function render(ui: React.ReactElement) {
  await act(async () => {
    root = createRoot(container)
    root.render(ui)
  })
  await act(async () => {}) // let the lookups resolve
}

const fillMode = (
  <TicketForm mode="fill" ticket={{ id: 7, ticket_number: '10-007-2026', owner: { id: 5, name: 'Ana Cruz' } }} />
)
const $ = <T extends Element = HTMLElement>(sel: string) => container.querySelector<T>(sel)

function setValue(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  })
}

function click(el: Element | null) {
  act(() => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

const byText = (text: string) =>
  Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(b => b.textContent?.includes(text)) ?? null

async function submit() {
  await act(async () => {
    $('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

/** Fills every required field with valid values (Software concern, no devices needed). */
function fillValid(over: { requestedAt?: string } = {}) {
  setValue($<HTMLInputElement>('#f-requestor')!, '  Maria Santos ')
  setValue($<HTMLInputElement>('#f-requested_at')!, over.requestedAt ?? '2020-10-20T09:30')
  click(byText('Software'))
  setValue($<HTMLSelectElement>('#f-name_of_area')!, 'Pharmacy')
  setValue($<HTMLInputElement>('#f-area_supervisor')!, 'Jane Doe')
  setValue($<HTMLTextAreaElement>('#f-remarks')!, 'PC will not boot')
  click(byText('Urgent'))
}

beforeEach(() => {
  getHospitalAreas.mockResolvedValue(['Emergency Room', 'Pharmacy'])
  container = document.createElement('div')
  document.body.appendChild(container)
  currentUser = staffUser
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('TicketForm in fill mode', () => {
  it('shows the reserved number read-only, and "Save ticket"', async () => {
    await render(fillMode)
    const block = $('[aria-labelledby="f-ticket_number-label"]')!
    expect(block.textContent).toBe('10-007-2026')
    expect(block.tagName).toBe('DIV')
    expect(container.textContent).toContain('Reserved')
    expect(container.textContent).toContain('Taken by Ana Cruz')
    expect($('h1')!.textContent).toBe('Fill in ticket')
    expect(byText('Save ticket')).not.toBeNull()
    expect(byText('Submit Ticket')).toBeNull()
  })

  it('flags an empty requester and date before calling the API', async () => {
    await render(fillMode)
    await submit()
    expect($('#f-requestor-error')!.textContent).toMatch(/requester/i)
    expect($('#f-requested_at-error')).not.toBeNull()
    expect(document.activeElement?.id).toBe('f-requestor')
    expect(fillBlankTicket).not.toHaveBeenCalled()
  })

  it('rejects a requested date in the future', async () => {
    await render(fillMode)
    fillValid({ requestedAt: '2999-01-01T00:00' })
    await submit()
    expect($('#f-requested_at-error')!.textContent).toBe("The requested date can't be in the future.")
    expect(fillBlankTicket).not.toHaveBeenCalled()
  })

  it('requires a device when the concern is Hardware', async () => {
    await render(fillMode)
    fillValid()
    click(byText('Hardware'))
    await submit()
    expect($('#f-devices-error')!.textContent).toBe('Add at least one device.')
    expect(fillBlankTicket).not.toHaveBeenCalled()
  })

  it('rejects a malformed requester email', async () => {
    await render(fillMode)
    fillValid()
    setValue($<HTMLInputElement>('#f-requestor_email')!, 'not-an-email')
    await submit()
    expect($('#f-requestor_email-error')).not.toBeNull()
    expect(fillBlankTicket).not.toHaveBeenCalled()
  })

  it('sends the mapped payload and goes to the ticket', async () => {
    fillBlankTicket.mockResolvedValue({ result: { ticket: { id: 7, ticket_number: '10-007-2026' } } })
    await render(fillMode)
    fillValid()
    await submit()
    expect(fillBlankTicket).toHaveBeenCalledTimes(1)
    const [id, payload] = fillBlankTicket.mock.calls[0]
    expect(id).toBe(7)
    expect(payload).toEqual({
      requested_at: '2020-10-20 09:30',
      requestor: 'Maria Santos',
      area_supervisor: 'Jane Doe',
      type_of_concern: 'Software',
      name_of_area: 'Pharmacy',
      remarks: 'PC will not boot',
      priority: 3,
    })
    expect(toastMock).toHaveBeenCalledWith('Ticket 10-007-2026 saved')
    expect(push).toHaveBeenCalledWith('/tickets/7')
  })

  it('includes the optional email and Hardware devices when given', async () => {
    fillBlankTicket.mockResolvedValue({ result: { ticket: { id: 7, ticket_number: '10-007-2026' } } })
    await render(fillMode)
    fillValid()
    click(byText('Hardware'))
    setValue($<HTMLInputElement>('#f-devices\\.0\\.type')!, 'Monitor')
    setValue($<HTMLInputElement>('#f-requestor_email')!, 'maria@example.com')
    await submit()
    const payload = fillBlankTicket.mock.calls[0][1]
    expect(payload).toMatchObject({
      type_of_concern: 'Hardware',
      devices: [{ type: 'Monitor', quantity: 1 }],
      requestor_email: 'maria@example.com',
    })
    expect(payload).not.toHaveProperty('assigned_user')
  })

  it('shows 422 errors on the matching controls and keeps the input', async () => {
    fillBlankTicket.mockRejectedValue(
      new ApiError(422, 'Invalid', { requestor: ['The requestor is too long.'], requested_at: ['Must be now or earlier.'] })
    )
    await render(fillMode)
    fillValid()
    await submit()
    expect($('#f-requestor-error')!.textContent).toBe('The requestor is too long.')
    expect($('#f-requested_at-error')!.textContent).toBe('Must be now or earlier.')
    expect(document.activeElement?.id).toBe('f-requestor')
    expect($<HTMLInputElement>('#f-requestor')!.value).toBe('  Maria Santos ')
    expect(push).not.toHaveBeenCalled()
  })

  it('redirects to the ticket with a toast on 409 (already filled in)', async () => {
    fillBlankTicket.mockRejectedValue(new ApiError(409, 'Only a blank job order can be filled in.'))
    await render(fillMode)
    fillValid()
    await submit()
    expect(toastMock).toHaveBeenCalledWith('This ticket has already been filled in.', 'error')
    expect(replace).toHaveBeenCalledWith('/tickets/7')
  })

  it('keeps the form and shows a banner on 403', async () => {
    fillBlankTicket.mockRejectedValue(new ApiError(403, 'Only Department Heads can assign tickets.'))
    await render(fillMode)
    fillValid()
    await submit()
    expect($('[role="alert"]')!.textContent).toContain('Only Department Heads can assign tickets.')
    expect(replace).not.toHaveBeenCalled()
  })

  it('hides Assign to from staff and never sends assigned_user', async () => {
    currentUser = staffUser
    fillBlankTicket.mockResolvedValue({ result: { ticket: { id: 7, ticket_number: '10-007-2026' } } })
    await render(fillMode)
    expect($('#f-assigned_user')).toBeNull()
    fillValid()
    await submit()
    expect(fillBlankTicket.mock.calls[0][1]).not.toHaveProperty('assigned_user')
  })

  it('pre-selects the owner for a Department Head and offers the whole department', async () => {
    currentUser = headUser
    await render(fillMode)
    const select = $<HTMLSelectElement>('#f-assigned_user')!
    expect(select.value).toBe('5')
    expect(Array.from(select.options).map(o => o.textContent)).toEqual(['Ana Cruz', 'Ben Reyes'])
  })

  it('a Head who keeps the owner sends no assigned_user', async () => {
    currentUser = headUser
    fillBlankTicket.mockResolvedValue({ result: { ticket: { id: 7, ticket_number: '10-007-2026' } } })
    await render(fillMode)
    fillValid()
    await submit()
    expect(fillBlankTicket.mock.calls[0][1]).not.toHaveProperty('assigned_user')
  })

  it('a Head who picks someone else sends that id', async () => {
    currentUser = headUser
    fillBlankTicket.mockResolvedValue({ result: { ticket: { id: 7, ticket_number: '10-007-2026' } } })
    await render(fillMode)
    fillValid()
    setValue($<HTMLSelectElement>('#f-assigned_user')!, '6')
    await submit()
    expect(fillBlankTicket.mock.calls[0][1]).toMatchObject({ assigned_user: 6 })
  })

  it('shows the printer-only 403 in the banner', async () => {
    fillBlankTicket.mockRejectedValue(
      new ApiError(403, 'Only the member who printed this blank job order can fill it in.')
    )
    await render(fillMode)
    fillValid()
    await submit()
    expect($('[role="alert"]')!.textContent).toContain('Only the member who printed this blank job order can fill it in.')
  })
})

describe('TicketForm in create mode', () => {
  it('is unchanged: no fill-in fields, a required assignee, "Submit Ticket"', async () => {
    await render(<TicketForm mode="create" />)
    expect($('h1')!.textContent).toBe('Create a new support ticket')
    expect($('#f-requestor')).toBeNull()
    expect($('#f-requested_at')).toBeNull()
    expect(byText('Submit Ticket')).not.toBeNull()
    const labels = Array.from($<HTMLSelectElement>('#f-assigned_user')!.options).map(o => o.textContent)
    expect(labels).toEqual(['-- Select Personnel --', 'Ana Cruz', 'Ben Reyes'])
  })

  it('still requires the assignee', async () => {
    await render(<TicketForm mode="create" />)
    await submit()
    expect($('#f-assigned_user-error')).not.toBeNull()
    expect(createTicket).not.toHaveBeenCalled()
  })
})

describe('Area Concerned (from GIS central)', () => {
  const options = () => Array.from($<HTMLSelectElement>('#f-name_of_area')!.options).map(o => o.textContent)

  it('is disabled with "Loading areas…" until the list arrives, then offers the GIS names', async () => {
    let resolve!: (names: string[]) => void
    getHospitalAreas.mockReturnValue(new Promise<string[]>(r => { resolve = r }))
    await render(fillMode)
    expect($<HTMLSelectElement>('#f-name_of_area')!.disabled).toBe(true)
    expect(options()).toEqual(['Loading areas…'])

    await act(async () => resolve(['Emergency Room', 'Pharmacy']))
    expect($<HTMLSelectElement>('#f-name_of_area')!.disabled).toBe(false)
    expect(options()).toEqual(['-- Select Hospital Area --', 'Emergency Room', 'Pharmacy'])
  })

  it('shows the error under the field with Try again, keeps the form usable, and retries', async () => {
    getHospitalAreas.mockRejectedValueOnce(new Error("Couldn't load the hospital areas from GIS central."))
    await render(fillMode)
    expect(container.textContent).toContain("Couldn't load the hospital areas from GIS central.")
    expect($<HTMLSelectElement>('#f-name_of_area')!.disabled).toBe(false)
    expect($<HTMLInputElement>('#f-requestor')!.disabled).toBe(false)

    await act(async () => click(byText('Try again')))
    await act(async () => {})
    expect(getHospitalAreas).toHaveBeenCalledTimes(2)
    expect(container.textContent).not.toContain('Try again')
    expect(options()).toContain('Pharmacy')
  })

  it('submitting without an area still asks for one', async () => {
    getHospitalAreas.mockRejectedValue(new Error("Hospital areas aren't configured."))
    await render(fillMode)
    fillValid()
    setValue($<HTMLSelectElement>('#f-name_of_area')!, '')
    await submit()
    expect(container.textContent).toContain('Select the area concerned.')
    expect(fillBlankTicket).not.toHaveBeenCalled()
  })

  it('keeps a current value that GIS does not list selectable', async () => {
    await render(<TicketForm mode="fill" ticket={{ id: 7, ticket_number: '10-007-2026', area: 'Old Wing' }} />)
    expect(options()).toEqual(['-- Select Hospital Area --', 'Old Wing', 'Emergency Room', 'Pharmacy'])
    expect($<HTMLSelectElement>('#f-name_of_area')!.value).toBe('Old Wing')
  })

  it('still sends name_of_area as the area name', async () => {
    fillBlankTicket.mockResolvedValue({ result: { ticket: { id: 7, ticket_number: '10-007-2026' } } })
    await render(fillMode)
    fillValid()
    await submit()
    expect(fillBlankTicket.mock.calls[0][1]).toMatchObject({ name_of_area: 'Pharmacy' })
  })
})

describe('Requester email on Create Ticket', () => {
  const create = <TicketForm mode="create" />
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
  const inDialog = (text: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')).find(b => b.textContent?.includes(text)) ?? null
  const emailBox = () => $<HTMLInputElement>('#f-requestor_email')!
  const promptBox = () => document.querySelector<HTMLInputElement>('[role="dialog"] input[type="email"]')!

  function fillCreate() {
    click(byText('Software'))
    setValue($<HTMLSelectElement>('#f-name_of_area')!, 'Pharmacy')
    setValue($<HTMLInputElement>('#f-area_supervisor')!, 'Jane Doe')
    setValue($<HTMLTextAreaElement>('#f-remarks')!, 'PC will not boot')
    setValue($<HTMLSelectElement>('#f-assigned_user')!, '5')
    click(byText('Urgent'))
  }
  const basePayload = {
    service_department: 1,
    area_supervisor: 'Jane Doe',
    type_of_concern: 'Software',
    devices: [],
    name_of_area: 'Pharmacy',
    remarks: 'PC will not boot',
    assigned_user: 5,
    priority: 3,
    requestor: 'Ana Cruz',
  }

  beforeEach(() => {
    createTicket.mockResolvedValue({ message: 'ok' })
  })

  it('has an optional email box with the hint, no required marker, and autocomplete off', async () => {
    await render(create)
    expect(emailBox().type).toBe('email')
    expect(emailBox().autocomplete).toBe('off')
    expect(emailBox().required).toBe(false)
    expect($('#f-requestor_email-hint')!.textContent).toBe('The confirmation email goes here when the ticket is completed.')
  })

  it('sends a typed email as requestor_email, trimmed, and shows no prompt', async () => {
    await render(create)
    fillCreate()
    setValue(emailBox(), '  maria@example.com ')
    await submit()
    expect(dialog()).toBeNull()
    expect(createTicket).toHaveBeenCalledWith({ ...basePayload, requestor_email: 'maria@example.com' })
    expect(push).toHaveBeenCalledWith('/my-tickets')
  })

  it('flags a malformed email next to the field and does not submit or prompt', async () => {
    await render(create)
    fillCreate()
    setValue(emailBox(), 'not-an-email')
    await submit()
    expect($('#f-requestor_email-error')!.textContent).toBe('Enter a valid email address.')
    expect(document.activeElement?.id).toBe('f-requestor_email')
    expect(dialog()).toBeNull()
    expect(createTicket).not.toHaveBeenCalled()
  })

  it('shows the API 422 for requestor_email under the field and keeps the input', async () => {
    createTicket.mockRejectedValue(new ApiError(422, 'Invalid', { requestor_email: ['The requestor email must be a valid email address.'] }))
    await render(create)
    fillCreate()
    setValue(emailBox(), 'a@b.co')
    await submit()
    expect($('#f-requestor_email-error')!.textContent).toBe('The requestor email must be a valid email address.')
    expect(document.activeElement?.id).toBe('f-requestor_email')
    expect(emailBox().value).toBe('a@b.co')
    expect(push).not.toHaveBeenCalled()
  })

  describe('submitted with the email blank', () => {
    it('asks "No requester email?" and sends nothing yet', async () => {
      await render(create)
      fillCreate()
      await submit()
      expect(dialog()!.querySelector('h2')!.textContent).toBe('No requester email?')
      expect(dialog()!.textContent).toContain(
        "Without an email address the requester can't confirm the work, and a Section Head will have to close the ticket for them."
      )
      expect(dialog()!.getAttribute('aria-modal')).toBe('true')
      expect(createTicket).not.toHaveBeenCalled()
    })

    it('"Submit without email" creates the ticket with no requestor_email', async () => {
      await render(create)
      fillCreate()
      await submit()
      await act(async () => click(inDialog('Submit without email')))
      expect(dialog()).toBeNull()
      expect(createTicket).toHaveBeenCalledTimes(1)
      expect(createTicket.mock.calls[0][0]).toEqual(basePayload)
      expect(createTicket.mock.calls[0][0]).not.toHaveProperty('requestor_email')
      expect(push).toHaveBeenCalledWith('/my-tickets')
    })

    it('"Add email" fills the field and creates the ticket with that address', async () => {
      await render(create)
      fillCreate()
      await submit()
      setValue(promptBox(), ' maria@example.com ')
      await act(async () => {
        dialog()!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
      expect(dialog()).toBeNull()
      expect(createTicket).toHaveBeenCalledWith({ ...basePayload, requestor_email: 'maria@example.com' })
      expect(emailBox().value).toBe('maria@example.com')
    })

    it('"Add email" with a bad or empty address shows the error and keeps the dialog open', async () => {
      await render(create)
      fillCreate()
      await submit()
      await act(async () => {
        dialog()!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
      expect(dialog()!.textContent).toContain('Enter an email address.')
      setValue(promptBox(), 'nope')
      await act(async () => {
        dialog()!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
      expect(dialog()!.textContent).toContain('Enter a valid email address.')
      expect(createTicket).not.toHaveBeenCalled()
    })

    it('Escape closes it and goes back to the form without submitting', async () => {
      await render(create)
      fillCreate()
      await submit()
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      expect(dialog()).toBeNull()
      expect(createTicket).not.toHaveBeenCalled()
    })

    it('puts focus in the email box and keeps Tab inside the dialog', async () => {
      await render(create)
      fillCreate()
      await submit()
      expect(document.activeElement).toBe(promptBox())
      const items = Array.from(dialog()!.querySelectorAll<HTMLElement>('button, input'))
      items[items.length - 1].focus()
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
      })
      expect(dialog()!.contains(document.activeElement)).toBe(true)
    })
  })

  it('does not prompt in fill mode (it has its own optional email box)', async () => {
    fillBlankTicket.mockResolvedValue({ result: { ticket: { id: 7, ticket_number: '10-007-2026' } } })
    await render(fillMode)
    fillValid()
    await submit()
    expect(dialog()).toBeNull()
    expect(fillBlankTicket).toHaveBeenCalledTimes(1)
  })
})

describe('Helpers on the ticket form', () => {
  const helperBoxes = () => Array.from(document.querySelectorAll<HTMLInputElement>('#f-buddy_ids input[type="checkbox"]'))
  const helperNames = () => helperBoxes().map(b => b.closest('label')!.textContent)
  const pick = (name: string) => click(helperBoxes().find(b => b.closest('label')!.textContent === name)!)

  const basePayload = {
    service_department: 1,
    area_supervisor: 'Jane Doe',
    type_of_concern: 'Software',
    devices: [],
    name_of_area: 'Pharmacy',
    remarks: 'PC will not boot',
    assigned_user: 5,
    priority: 3,
    requestor: 'Ana Cruz',
    requestor_email: 'a@b.co',
  }

  function fillCreate(assignee = '5') {
    click(byText('Software'))
    setValue($<HTMLSelectElement>('#f-name_of_area')!, 'Pharmacy')
    setValue($<HTMLInputElement>('#f-area_supervisor')!, 'Jane Doe')
    setValue($<HTMLInputElement>('#f-requestor_email')!, 'a@b.co')
    setValue($<HTMLTextAreaElement>('#f-remarks')!, 'PC will not boot')
    setValue($<HTMLSelectElement>('#f-assigned_user')!, assignee)
    click(byText('Urgent'))
  }

  beforeEach(() => {
    createTicket.mockResolvedValue({ message: 'ok' })
    fillBlankTicket.mockResolvedValue({ result: { ticket: { id: 7, ticket_number: '10-007-2026' } } })
  })

  it('offers the same people as Personnel Assigned, optional, and leaves the assignee out', async () => {
    await render(<TicketForm mode="create" />)
    expect(helperNames()).toEqual(['Ana Cruz', 'Ben Reyes'])
    expect($('label[for="f-buddy_ids"]')!.textContent).toContain('Helpers (optional)')
    setValue($<HTMLSelectElement>('#f-assigned_user')!, '5')
    expect(helperNames()).toEqual(['Ben Reyes'])
  })

  it('sends the picked helpers as buddy_ids, and shows them in the preview', async () => {
    await render(<TicketForm mode="create" />)
    fillCreate()
    pick('Ben Reyes')
    expect(container.textContent).toContain('Helpers')
    expect(container.textContent).toContain('Ben Reyes')
    await submit()
    expect(createTicket).toHaveBeenCalledWith({ ...basePayload, buddy_ids: [6] })
  })

  it('sends no buddy_ids when none are picked', async () => {
    await render(<TicketForm mode="create" />)
    fillCreate()
    await submit()
    expect(createTicket.mock.calls[0][0]).not.toHaveProperty('buddy_ids')
  })

  it('drops a helper who becomes the assignee', async () => {
    await render(<TicketForm mode="create" />)
    fillCreate()
    pick('Ben Reyes')
    setValue($<HTMLSelectElement>('#f-assigned_user')!, '6')
    expect(helperNames()).toEqual(['Ana Cruz'])
    expect(helperBoxes().every(b => !b.checked)).toBe(true)
    await submit()
    expect(createTicket.mock.calls[0][0]).toMatchObject({ assigned_user: 6 })
    expect(createTicket.mock.calls[0][0]).not.toHaveProperty('buddy_ids')
  })

  it('shows buddy_ids and buddy_ids.N errors on the Helpers field', async () => {
    createTicket.mockRejectedValue(
      new ApiError(422, 'Invalid', { 'buddy_ids.0': ['That person is not active staff of this department.'] })
    )
    await render(<TicketForm mode="create" />)
    fillCreate()
    pick('Ben Reyes')
    await submit()
    expect($('#f-buddy_ids-error')!.textContent).toBe('That person is not active staff of this department.')
    expect(helperBoxes().find(b => b.checked)).toBeTruthy() // the pick is kept
    expect($('[role="alert"]')!.textContent).toContain('not active staff')
  })

  it('clears the error once the picks change', async () => {
    createTicket.mockRejectedValue(new ApiError(422, 'Invalid', { buddy_ids: ['You can add at most 5 helpers.'] }))
    await render(<TicketForm mode="create" />)
    fillCreate()
    pick('Ben Reyes')
    await submit()
    expect($('#f-buddy_ids-error')).not.toBeNull()
    pick('Ben Reyes')
    expect($('#f-buddy_ids-error')).toBeNull()
  })

  it('fill-in, Head: sends buddy_ids next to the handover', async () => {
    currentUser = headUser
    await render(fillMode)
    fillValid()
    pick('Ben Reyes')
    await submit()
    expect(fillBlankTicket.mock.calls[0][1]).toMatchObject({ buddy_ids: [6] })
  })

  it('fill-in, staff: no Helpers field and never buddy_ids', async () => {
    currentUser = staffUser
    await render(fillMode)
    expect($('#f-buddy_ids')).toBeNull()
    fillValid()
    await submit()
    expect(fillBlankTicket.mock.calls[0][1]).not.toHaveProperty('buddy_ids')
  })
})
