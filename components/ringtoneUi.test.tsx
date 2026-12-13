// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({
  user: null as unknown,
  toast: vi.fn(),
  previewSound: vi.fn(),
  applyRingtoneSettings: vi.fn(),
  getMyRingtone: vi.fn(),
  saveMyRingtone: vi.fn(),
  listRingtones: vi.fn(),
  listDepartments: vi.fn(),
  getRingtoneDefault: vi.fn(),
  uploadRingtone: vi.fn(),
  deactivateRingtone: vi.fn(),
  saveRingtoneDefault: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => '/admin/ringtones' }))
vi.mock('@/hooks/useUser', () => ({ useUser: () => h.user }))
vi.mock('@/hooks/useAuthGuard', () => ({ useAuthGuard: () => true }))
vi.mock('@/components/NavBar', () => ({ default: () => null }))
vi.mock('@/components/Toast', () => ({ toast: h.toast }))
vi.mock('@/lib/alarm', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/alarm')>()),
  previewSound: h.previewSound,
  applyRingtoneSettings: h.applyRingtoneSettings,
}))
vi.mock('@/lib/ringtones', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/ringtones')>()),
  getMyRingtone: h.getMyRingtone,
  saveMyRingtone: h.saveMyRingtone,
  listRingtones: h.listRingtones,
  listDepartments: h.listDepartments,
  getRingtoneDefault: h.getRingtoneDefault,
  uploadRingtone: h.uploadRingtone,
  deactivateRingtone: h.deactivateRingtone,
  saveRingtoneDefault: h.saveRingtoneDefault,
}))

import RingtonesPage from '@/components/admin/RingtonesPage'
import RingtoneSettingsSection from '@/components/RingtoneSettingsSection'
import { ApiError } from '@/lib/api'
import type { AuthUser } from '@/lib/auth'

const head = { id: 1, department_id: 1, role: { id: 1, name: 'Department Head', key: 'department-head' } } as AuthUser

const mine = { sound: 'chime', sound_urgent: 'alert', sound_followup: 'ding-dong', volume: 80, repeat: false, enabled: true }
const options = [
  { key: 'chime', name: 'Chime', type: 'builtin', id: null, active: true },
  { key: 'upload:12', name: 'Soft bell', type: 'uploaded', id: 12, active: true },
  { key: 'upload:13', name: 'Old siren', type: 'uploaded', id: 13, active: false },
]

let container: HTMLDivElement
let root: Root | null = null

async function mount(node: React.ReactNode) {
  await act(async () => {
    root = createRoot(container)
    root.render(node)
  })
}

const q = <T extends Element>(sel: string) => document.querySelector<T>(sel)!
const byText = (tag: string, text: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(tag)).find(el => el.textContent?.trim() === text)!
const alerts = () => Array.from(document.querySelectorAll('[role="alert"]')).map(el => el.textContent)

function setValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
  act(() => {
    setter.call(el, value)
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  })
}

function setCheck(el: HTMLInputElement, checked: boolean) {
  if (el.checked !== checked) act(() => el.click())
}

function chooseFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  act(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

async function submit(form: HTMLFormElement) {
  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

beforeEach(() => {
  for (const fn of Object.values(h)) if (typeof fn === 'function') (fn as ReturnType<typeof vi.fn>).mockReset()
  h.user = head
  h.previewSound.mockResolvedValue(true)
  h.getMyRingtone.mockResolvedValue({ result: { ringtone: mine } })
  h.saveMyRingtone.mockImplementation(async (s: Record<string, unknown>) => ({ result: { ringtone: { ...mine, ...s } } }))
  h.getRingtoneDefault.mockResolvedValue({ result: { ringtone_default: { department_id: 1, sound: null, sound_urgent: null } } })
  h.listRingtones.mockResolvedValue({ result: options })
  h.listDepartments.mockResolvedValue({ result: { departments: [{ id: 1, name: 'ICT' }, { id: 2, name: 'Pharmacy' }] } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('Profile: Notification sound', () => {
  const sound = () => q<HTMLSelectElement>('#ringtone_sound')
  const urgent = () => q<HTMLSelectElement>('#ringtone_sound_urgent')
  const save = () => byText('button', 'Save sound settings') as HTMLButtonElement

  it('loads the user\'s settings and offers the built-ins plus only the active uploads', async () => {
    await mount(<RingtoneSettingsSection />)
    expect(sound().value).toBe('chime')
    expect(urgent().value).toBe('alert')
    expect(q<HTMLInputElement>('#ringtone_volume').value).toBe('80')
    const names = Array.from(sound().options).map(o => o.textContent)
    expect(names).toEqual(['Use department default', 'Chime', 'Bell', 'Beep', 'Ding-dong', 'Alert', 'Soft bell'])
    expect(document.body.textContent).toContain('Notification sound')
    expect(document.body.textContent).toContain('Urgent tickets')
    expect(save().disabled).toBe(true) // nothing changed yet
  })

  it('has a third picker for requester follow-ups, defaulting to ding-dong', async () => {
    await mount(<RingtoneSettingsSection />)
    const followup = q<HTMLSelectElement>('#ringtone_sound_followup')
    expect(followup.value).toBe('ding-dong')
    expect(followup.options[0].textContent).toBe('Use department default')
    expect(document.body.textContent).toContain('Requester follow-ups')
    await act(async () => q<HTMLButtonElement>('button[aria-label="Preview requester follow-ups"]').click())
    expect(h.previewSound).toHaveBeenCalledWith('ding-dong', 80)
  })

  it('saves a follow-up pick, and null for "Use department default"', async () => {
    await mount(<RingtoneSettingsSection />)
    const followup = q<HTMLSelectElement>('#ringtone_sound_followup')
    setValue(followup, 'upload:12')
    await submit(q<HTMLFormElement>('section form'))
    expect(h.saveMyRingtone).toHaveBeenLastCalledWith({ ...mine, sound_followup: 'upload:12' })

    setValue(q<HTMLSelectElement>('#ringtone_sound_followup'), '')
    await act(async () => q<HTMLButtonElement>('button[aria-label="Preview requester follow-ups"]').click())
    expect(h.previewSound).toHaveBeenLastCalledWith('upload:12', 80) // the saved sound in force
    await submit(q<HTMLFormElement>('section form'))
    expect(h.saveMyRingtone).toHaveBeenLastCalledWith({ ...mine, sound_followup: null })
  })

  it('shows a 422 for the follow-up sound under its picker', async () => {
    h.saveMyRingtone.mockRejectedValue(new ApiError(422, 'Invalid', { sound_followup: ['That sound is not available.'] }))
    await mount(<RingtoneSettingsSection />)
    setValue(q<HTMLSelectElement>('#ringtone_sound_followup'), 'bell')
    await submit(q<HTMLFormElement>('section form'))
    expect(alerts()).toContain('That sound is not available.')
  })

  it('previews the picked sound at the current volume', async () => {
    await mount(<RingtoneSettingsSection />)
    setValue(sound(), 'upload:12')
    await act(async () => q<HTMLButtonElement>('button[aria-label="Preview sound"]').click())
    expect(h.previewSound).toHaveBeenCalledWith('upload:12', 80)

    await act(async () => q<HTMLButtonElement>('button[aria-label="Preview urgent tickets"]').click())
    expect(h.previewSound).toHaveBeenLastCalledWith('alert', 80)
  })

  it('saves the changes with PUT /me/ringtone, applies them and confirms', async () => {
    await mount(<RingtoneSettingsSection />)
    setValue(sound(), 'bell')
    setValue(urgent(), 'upload:12')
    setValue(q<HTMLInputElement>('#ringtone_volume'), '45')
    setCheck(byText('label', 'Repeat until I open it').querySelector('input')!, true)
    setCheck(byText('label', 'Play a sound for new tickets').querySelector('input')!, false)
    expect(save().disabled).toBe(false)

    await submit(q<HTMLFormElement>('section form'))

    const expected = { sound: 'bell', sound_urgent: 'upload:12', sound_followup: 'ding-dong', volume: 45, repeat: true, enabled: false }
    expect(h.saveMyRingtone).toHaveBeenCalledWith(expected)
    expect(h.applyRingtoneSettings).toHaveBeenCalledWith(expected)
    expect(h.toast).toHaveBeenCalledWith('Notification sound saved')
    expect(save().disabled).toBe(true)
  })

  it('shows "Saving…" and ignores a second submit while the first runs', async () => {
    let finish: (v: unknown) => void = () => {}
    h.saveMyRingtone.mockImplementation(() => new Promise(resolve => (finish = resolve)))
    await mount(<RingtoneSettingsSection />)
    setValue(sound(), 'beep')
    await submit(q<HTMLFormElement>('section form'))
    await submit(q<HTMLFormElement>('section form'))
    expect(h.saveMyRingtone).toHaveBeenCalledTimes(1)
    expect(byText('button', 'Saving…').hasAttribute('disabled')).toBe(true)
    await act(async () => finish({ result: { ringtone: { ...mine, sound: 'beep' } } }))
    expect(h.toast).toHaveBeenCalledWith('Notification sound saved')
  })

  it('shows the API 422 under the field and does not toast', async () => {
    h.saveMyRingtone.mockRejectedValue(new ApiError(422, 'Invalid', { sound_urgent: ['The chosen sound is no longer available.'] }))
    await mount(<RingtoneSettingsSection />)
    setValue(urgent(), 'upload:12')
    await submit(q<HTMLFormElement>('section form'))
    expect(alerts()).toContain('The chosen sound is no longer available.')
    expect(h.toast).not.toHaveBeenCalled()
    expect(h.applyRingtoneSettings).not.toHaveBeenCalled()
  })

  it('toasts an error when the save fails otherwise, and keeps the edits', async () => {
    h.saveMyRingtone.mockRejectedValue(new ApiError(500, 'SQLSTATE boom'))
    await mount(<RingtoneSettingsSection />)
    setValue(sound(), 'beep')
    await submit(q<HTMLFormElement>('section form'))
    expect(h.toast).toHaveBeenCalledWith(expect.not.stringContaining('SQLSTATE'), 'error')
    expect(sound().value).toBe('beep')
    expect(save().disabled).toBe(false)
  })

  it('shows an error with Retry when the settings can\'t be loaded, and recovers', async () => {
    h.getMyRingtone.mockRejectedValueOnce(new ApiError(500, 'x'))
    await mount(<RingtoneSettingsSection />)
    expect(alerts().join(' ')).toMatch(/Something went wrong/)
    await act(async () => byText('button', 'Retry').click())
    expect(sound().value).toBe('chime')
  })

  it('"Use department default" sends null, which clears the user\'s own choice, and shows what then applies', async () => {
    h.saveMyRingtone.mockImplementation(async () => ({ result: { ringtone: { ...mine, sound: 'bell' } } }))
    await mount(<RingtoneSettingsSection />)
    setValue(sound(), '')
    await act(async () => q<HTMLButtonElement>('button[aria-label="Preview sound"]').click())
    expect(h.previewSound).toHaveBeenCalledWith('chime', 80) // the sound in force until saved

    await submit(q<HTMLFormElement>('section form'))
    expect(h.saveMyRingtone).toHaveBeenCalledWith({ sound: null, sound_urgent: 'alert', sound_followup: 'ding-dong', volume: 80, repeat: false, enabled: true })
    // The API's effective answer becomes the state.
    expect(sound().value).toBe('bell')
    expect(h.applyRingtoneSettings).toHaveBeenCalledWith({ ...mine, sound: 'bell' })
  })

  it('still offers the built-in sounds when the list of uploads fails', async () => {
    h.listRingtones.mockRejectedValue(new ApiError(500, 'x'))
    await mount(<RingtoneSettingsSection />)
    expect(Array.from(sound().options).map(o => o.value)).toEqual(['', 'chime', 'bell', 'beep', 'ding-dong', 'alert'])
  })

  it('keeps showing a pick that is no longer offered, so it is not silently changed', async () => {
    h.getMyRingtone.mockResolvedValue({ result: { ringtone: { ...mine, sound: 'upload:13' } } })
    await mount(<RingtoneSettingsSection />)
    expect(sound().value).toBe('upload:13')
    expect(Array.from(sound().options).some(o => /Removed sound/.test(o.textContent ?? ''))).toBe(true)
  })
})

describe('Admin › Ringtones', () => {
  const nameInput = () => q<HTMLInputElement>('#ringtone_name')
  const fileInput = () => q<HTMLInputElement>('#ringtone_audio')
  const uploadForm = () => nameInput().closest('form') as HTMLFormElement
  const goodFile = () => new File(['abc'], 'soft.mp3', { type: 'audio/mpeg' })

  it('lists the uploaded sounds with Preview and Deactivate for active ones', async () => {
    await mount(<RingtonesPage />)
    expect(document.body.textContent).toContain('Soft bell')
    expect(document.body.textContent).toContain('Old siren')
    expect(document.body.textContent).toContain('Deactivated')
    expect(document.querySelector('button[aria-label="Deactivate Soft bell"]')).not.toBeNull()
    expect(document.querySelector('button[aria-label="Deactivate Old siren"]')).toBeNull()

    await act(async () => q<HTMLButtonElement>('button[aria-label="Preview Soft bell"]').click())
    expect(h.previewSound).toHaveBeenCalledWith('upload:12')
  })

  it('is closed to everyone but a Section Head', async () => {
    h.user = { id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } }
    await mount(<RingtonesPage />)
    expect(document.body.textContent).toContain("You don't have access")
    expect(document.querySelector('#ringtone_name')).toBeNull()
  })

  it('says so when there are no uploads yet', async () => {
    h.listRingtones.mockResolvedValue({ result: [options[0]] })
    await mount(<RingtonesPage />)
    expect(document.body.textContent).toContain('No uploaded sounds yet')
  })

  it('refuses a missing name or file before calling the API', async () => {
    await mount(<RingtonesPage />)
    await submit(uploadForm())
    expect(alerts()).toEqual(expect.arrayContaining(['Enter a name for the sound.', 'Choose a sound file.']))
    expect(h.uploadRingtone).not.toHaveBeenCalled()
  })

  it('refuses a file of the wrong type', async () => {
    await mount(<RingtonesPage />)
    setValue(nameInput(), 'Soft')
    chooseFile(fileInput(), new File(['x'], 'notes.txt', { type: 'text/plain' }))
    await submit(uploadForm())
    expect(alerts()).toContain('Choose an MP3, OGG or WAV file.')
    expect(h.uploadRingtone).not.toHaveBeenCalled()
  })

  it('refuses a file over 500 KB', async () => {
    await mount(<RingtonesPage />)
    setValue(nameInput(), 'Soft')
    chooseFile(fileInput(), new File([new Uint8Array(500 * 1024 + 1)], 'big.mp3', { type: 'audio/mpeg' }))
    await submit(uploadForm())
    expect(alerts()).toContain('The file is larger than 500 KB. Choose a shorter sound.')
    expect(h.uploadRingtone).not.toHaveBeenCalled()
  })

  it('uploads, toasts, clears the form and reloads the list', async () => {
    h.uploadRingtone.mockResolvedValue({ result: options[1] })
    await mount(<RingtonesPage />)
    expect(h.listRingtones).toHaveBeenCalledTimes(1)
    setValue(nameInput(), '  Soft bell  ')
    const file = goodFile()
    chooseFile(fileInput(), file)
    await submit(uploadForm())

    expect(h.uploadRingtone).toHaveBeenCalledWith({ name: '  Soft bell  ', audio: file })
    expect(h.toast).toHaveBeenCalledWith('Sound "Soft bell" uploaded')
    expect(nameInput().value).toBe('')
    expect(h.listRingtones).toHaveBeenCalledTimes(2)
  })

  it('shows the API 422 messages next to their fields', async () => {
    h.uploadRingtone.mockRejectedValue(
      new ApiError(422, 'Invalid', { name: ['The name has already been taken.'], audio: ['The audio must be a valid sound file.'] })
    )
    await mount(<RingtonesPage />)
    setValue(nameInput(), 'Soft bell')
    chooseFile(fileInput(), goodFile())
    await submit(uploadForm())
    expect(alerts()).toEqual(expect.arrayContaining(['The name has already been taken.', 'The audio must be a valid sound file.']))
    expect(h.toast).not.toHaveBeenCalled()
  })

  it('shows one message when the upload fails for another reason', async () => {
    h.uploadRingtone.mockRejectedValue(new ApiError(403, "You don't have permission to do that."))
    await mount(<RingtonesPage />)
    setValue(nameInput(), 'Soft bell')
    chooseFile(fileInput(), goodFile())
    await submit(uploadForm())
    expect(alerts()).toContain("You don't have permission to do that.")
  })

  it('deactivates after a confirmation and reloads the list', async () => {
    h.deactivateRingtone.mockResolvedValue({ success: true })
    await mount(<RingtonesPage />)
    await act(async () => q<HTMLButtonElement>('button[aria-label="Deactivate Soft bell"]').click())
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Deactivate "Soft bell"?')
    expect(h.deactivateRingtone).not.toHaveBeenCalled()

    await act(async () => byText('[role="dialog"] button', 'Deactivate').click())
    expect(h.deactivateRingtone).toHaveBeenCalledWith(12)
    expect(h.toast).toHaveBeenCalledWith('Sound "Soft bell" deactivated')
    expect(h.listRingtones).toHaveBeenCalledTimes(2)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('keeps the confirmation open with the message when deactivating fails', async () => {
    h.deactivateRingtone.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await mount(<RingtonesPage />)
    await act(async () => q<HTMLButtonElement>('button[aria-label="Deactivate Soft bell"]').click())
    await act(async () => byText('[role="dialog"] button', 'Deactivate').click())
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    expect(document.querySelector('[role="dialog"]')!.textContent).toMatch(/available|found/i)
    expect(h.toast).not.toHaveBeenCalled()
  })

  describe('Department default', () => {
    const dept = () => q<HTMLSelectElement>('#default_department')
    const defaultForm = () => dept().closest('form') as HTMLFormElement
    const dsound = () => q<HTMLSelectElement>('#default_sound')
    const durgent = () => q<HTMLSelectElement>('#default_sound_urgent')
    const current = (
      department_id: number,
      sound: string | null,
      sound_urgent: string | null,
      sound_followup: string | null = null
    ) => ({
      result: { ringtone_default: { department_id, sound, sound_urgent, sound_followup } },
    })

    it("starts on the Section Head's own department and pre-fills from the API", async () => {
      h.getRingtoneDefault.mockResolvedValue(current(1, 'bell', null))
      await mount(<RingtonesPage />)
      expect(dept().value).toBe('1')
      expect(h.getRingtoneDefault).toHaveBeenCalledWith(1, expect.anything())
      expect(dsound().value).toBe('bell')
      expect(durgent().value).toBe('') // null = no default
      expect(durgent().options[0].textContent).toBe('No default (Alert)')
      expect(dsound().options[0].textContent).toBe('No default (Chime)')
    })

    it("loads the other department's default when it is chosen", async () => {
      h.getRingtoneDefault.mockImplementation(async (id: number) =>
        id === 2 ? current(2, 'upload:12', 'beep') : current(1, 'bell', null)
      )
      await mount(<RingtonesPage />)
      setValue(dept(), '2')
      await act(async () => {})
      expect(h.getRingtoneDefault).toHaveBeenLastCalledWith(2, expect.anything())
      expect(dsound().value).toBe('upload:12')
      expect(durgent().value).toBe('beep')
    })

    it('saves the picks for the chosen department, null where "No default" is picked', async () => {
      h.getRingtoneDefault.mockResolvedValue(current(2, 'bell', 'beep'))
      h.saveRingtoneDefault.mockResolvedValue(current(2, 'upload:12', null))
      await mount(<RingtonesPage />)
      setValue(dept(), '2')
      await act(async () => {})
      setValue(dsound(), 'upload:12')
      setValue(durgent(), '')
      await submit(defaultForm())
      expect(h.saveRingtoneDefault).toHaveBeenCalledWith({
        department_id: 2,
        sound: 'upload:12',
        sound_urgent: null,
        sound_followup: null,
      })
      expect(h.toast).toHaveBeenCalledWith('Default sounds saved for Pharmacy')
      expect(durgent().value).toBe('')
    })

    it('needs a department when the Section Head has none of their own', async () => {
      h.user = { ...head, department_id: null } as unknown as AuthUser
      await mount(<RingtonesPage />)
      expect(dept().value).toBe('')
      await submit(defaultForm())
      expect(alerts()).toContain('Choose a department.')
      expect(h.saveRingtoneDefault).not.toHaveBeenCalled()
      expect(h.getRingtoneDefault).not.toHaveBeenCalled()
    })

    it('will not save over a default it could not read', async () => {
      h.getRingtoneDefault.mockRejectedValue(new ApiError(500, 'x'))
      await mount(<RingtonesPage />)
      expect(alerts().join(' ')).toMatch(/Couldn't load this department's default/)
      expect((byText('button', 'Save default') as HTMLButtonElement).disabled).toBe(true)
      await submit(defaultForm())
      expect(h.saveRingtoneDefault).not.toHaveBeenCalled()
    })

    it('pre-fills, previews and saves the follow-up default (null = No default)', async () => {
      h.getRingtoneDefault.mockResolvedValue(current(1, null, null, 'bell'))
      h.saveRingtoneDefault.mockResolvedValue(current(1, null, null, 'beep'))
      await mount(<RingtonesPage />)
      const f = q<HTMLSelectElement>('#default_sound_followup')
      expect(f.value).toBe('bell')
      expect(f.options[0].textContent).toBe('No default (Ding-dong)')

      setValue(f, '')
      await act(async () => f.closest('div')!.querySelector('button')!.click())
      expect(h.previewSound).toHaveBeenLastCalledWith('ding-dong', undefined)

      setValue(f, 'beep')
      await submit(defaultForm())
      expect(h.saveRingtoneDefault).toHaveBeenCalledWith({
        department_id: 1,
        sound: null,
        sound_urgent: null,
        sound_followup: 'beep',
      })
    })

    it('shows a 422 next to its field', async () => {
      h.saveRingtoneDefault.mockRejectedValue(new ApiError(422, 'Invalid', { sound: ['That sound is not available.'] }))
      await mount(<RingtonesPage />)
      await submit(defaultForm())
      expect(alerts()).toContain('That sound is not available.')
    })

    it('previews a pick, and the sound in force when "No default" is selected', async () => {
      await mount(<RingtonesPage />)
      setValue(dsound(), 'ding-dong')
      await act(async () => dsound().closest('div')!.querySelector('button')!.click())
      expect(h.previewSound).toHaveBeenLastCalledWith('ding-dong', undefined)
      setValue(dsound(), '')
      await act(async () => dsound().closest('div')!.querySelector('button')!.click())
      expect(h.previewSound).toHaveBeenLastCalledWith('chime', undefined)
    })
  })
})
