// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({
  saveMyRingtone: vi.fn(),
  stopAlarmRepeat: vi.fn(),
}))

vi.mock('next/link', () => ({ default: ({ children, ...rest }: { children: React.ReactNode }) => <a {...rest}>{children}</a> }))
vi.mock('@/hooks/useNewTicketAlarm', async () => {
  const alarm = await import('@/lib/alarm')
  const { useSyncExternalStore } = await import('react')
  return {
    useNewTicketAlarm: () => ({
      eligible: true,
      state: useSyncExternalStore(alarm.subscribeAlarm, alarm.getAlarmState, () => 'on' as const),
    }),
  }
})
vi.mock('@/lib/ringtones', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/ringtones')>()),
  saveMyRingtone: h.saveMyRingtone,
}))
vi.mock('@/lib/alarm', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/alarm')>()),
  previewAlarm: vi.fn(async () => true),
  stopAlarmRepeat: h.stopAlarmRepeat,
}))

import NotificationBell from '@/components/NotificationBell'
import { applyRingtoneSettings, isAlarmEnabled, resetRingtoneSettings, setAlarmEnabled } from '@/lib/alarm'

let container: HTMLDivElement
let root: Root | null = null

const bell = () => document.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!
const soundButton = () => document.querySelector<HTMLButtonElement>('button[aria-pressed]')!

async function openBell() {
  await act(async () => bell().click())
}

beforeEach(() => {
  h.saveMyRingtone.mockReset().mockResolvedValue({ result: {} })
  h.stopAlarmRepeat.mockReset()
  resetRingtoneSettings()
  setAlarmEnabled(true)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  document.body.innerHTML = ''
  localStorage.clear()
  vi.restoreAllMocks()
})

async function mount() {
  await act(async () => {
    root = createRoot(container)
    root.render(<NotificationBell />)
  })
}

describe('the bell\'s Sound toggle', () => {
  it('turns the sound off here at once and saves only "enabled: false", leaving the sounds alone', async () => {
    applyRingtoneSettings({ sound: 'bell', sound_urgent: 'beep', volume: 55, repeat: true, enabled: true })
    await mount()
    await openBell()
    await act(async () => soundButton().click())

    expect(isAlarmEnabled()).toBe(false)
    expect(localStorage.getItem('ticket-alarm')).toBe('off')
    expect(h.saveMyRingtone).toHaveBeenCalledWith({ enabled: false })
  })

  it('turns it back on and saves "enabled: true"', async () => {
    applyRingtoneSettings({ sound: 'bell', enabled: false })
    await mount()
    await openBell()
    await act(async () => soundButton().click())

    expect(isAlarmEnabled()).toBe(true)
    expect(h.saveMyRingtone).toHaveBeenCalledWith({ enabled: true })
  })

  it('still works from this browser when the account save fails', async () => {
    applyRingtoneSettings({ enabled: true })
    h.saveMyRingtone.mockRejectedValue(new Error('offline'))
    await mount()
    await openBell()
    await act(async () => soundButton().click())
    expect(isAlarmEnabled()).toBe(false)
    expect(localStorage.getItem('ticket-alarm')).toBe('off')
  })

  it('does not overwrite the account sounds with defaults before they were loaded', async () => {
    await mount()
    await openBell()
    await act(async () => soundButton().click())
    expect(isAlarmEnabled()).toBe(false) // the browser setting still changes
    expect(h.saveMyRingtone).not.toHaveBeenCalled()
  })
})

describe('a repeating alarm', () => {
  it('stops when the bell is opened, but not when it is closed again', async () => {
    await mount()
    await openBell()
    expect(h.stopAlarmRepeat).toHaveBeenCalledTimes(1)
    await openBell() // closing
    expect(h.stopAlarmRepeat).toHaveBeenCalledTimes(1)
  })
})
