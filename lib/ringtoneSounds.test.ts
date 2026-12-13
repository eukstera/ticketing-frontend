import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const files = vi.hoisted(() => ({ fetchRingtoneFile: vi.fn() }))
vi.mock('@/lib/ringtones', () => ({ fetchRingtoneFile: files.fetchRingtoneFile }))

// A minimal AudioContext: counts what is scheduled and lets a test move the clock.
class FakeAudioContext {
  static instances: FakeAudioContext[] = []
  currentTime = 0
  state: 'running' | 'suspended' = 'suspended'
  destination = {}
  oscillators: { type: string; freq: number }[] = []
  masterGains: { gain: { value: number } }[] = []
  bufferStarts = 0
  decodeAudioData = vi.fn(async (data: ArrayBuffer) => ({ duration: 1.5, bytes: data.byteLength }))
  constructor() {
    FakeAudioContext.instances.push(this)
  }
  resume() {
    this.state = 'running'
    return Promise.resolve()
  }
  createOscillator() {
    const osc = {
      type: '',
      frequency: { value: 0 },
      connect: (n: unknown) => n,
      start: vi.fn(),
      stop: vi.fn(),
    }
    this.oscillators.push({
      get type() {
        return osc.type
      },
      get freq() {
        return osc.frequency.value
      },
    })
    return osc
  }
  createGain() {
    const node = {
      gain: { value: 1, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: (n: unknown) => {
        if (n === this.destination) this.masterGains.push(node)
        return n
      },
    }
    return node
  }
  createBufferSource() {
    return {
      buffer: null as unknown,
      connect: (n: unknown) => n,
      start: () => {
        this.bufferStarts++
      },
    }
  }
}

// The module keeps the context, settings, buffers and timers in module state.
async function load() {
  vi.resetModules()
  return import('@/lib/alarm')
}

const audio = () => FakeAudioContext.instances[0]
const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0))

beforeEach(() => {
  FakeAudioContext.instances = []
  files.fetchRingtoneFile.mockReset()
  files.fetchRingtoneFile.mockResolvedValue(new ArrayBuffer(8))
  vi.stubGlobal('AudioContext', FakeAudioContext)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('built-in presets', () => {
  it('offers chime, bell, beep, ding-dong and alert', async () => {
    const { BUILTIN_SOUNDS } = await load()
    expect(BUILTIN_SOUNDS.map(b => b.key)).toEqual(['chime', 'bell', 'beep', 'ding-dong', 'alert'])
  })

  it('keeps the chime exactly as it was (8 partials, 2.5 s)', async () => {
    const { soundSchedule, dingSchedule, soundDuration, DING_DURATION_S } = await load()
    expect(soundSchedule('chime')).toEqual(dingSchedule())
    expect(soundSchedule('chime')).toHaveLength(8)
    expect(soundDuration('chime')).toBe(DING_DURATION_S)
  })

  it.each(['chime', 'bell', 'beep', 'ding-dong', 'alert'])('%s is a short, audible sound', async key => {
    const { soundSchedule, soundDuration } = await load()
    const partials = soundSchedule(key)
    expect(partials.length).toBeGreaterThan(0)
    expect(soundDuration(key)).toBeGreaterThan(0.5)
    expect(soundDuration(key)).toBeLessThanOrEqual(3)
    for (const p of partials) {
      expect(p.freq).toBeGreaterThan(100)
      expect(p.level).toBeGreaterThan(0)
      expect(p.level).toBeLessThanOrEqual(0.2)
    }
  })

  it('alert is more insistent than the chime: more pulses and a harsher wave', async () => {
    const { soundSchedule } = await load()
    const alert = soundSchedule('alert')
    expect(alert.length).toBeGreaterThanOrEqual(6)
    expect(alert.every(p => p.wave === 'triangle')).toBe(true)
    expect(Math.max(...alert.map(p => p.level))).toBeGreaterThan(Math.max(...soundSchedule('chime').map(p => p.level)))
  })

  it('an unknown key falls back to the chime', async () => {
    const { soundSchedule, dingSchedule } = await load()
    expect(soundSchedule('nope')).toEqual(dingSchedule())
  })

  it.each([
    ['chime', 8],
    ['bell', 3],
    ['beep', 3],
    ['ding-dong', 4],
    ['alert', 6],
  ])('previewing %s plays %i oscillators', async (key, count) => {
    const { previewSound } = await load()
    expect(await previewSound(key)).toBe(true)
    expect(audio().oscillators).toHaveLength(count)
  })

  it('a new preview replaces one still ringing', async () => {
    const { previewSound } = await load()
    await previewSound('bell')
    audio().currentTime = 0.5
    expect(await previewSound('beep')).toBe(true)
    expect(audio().oscillators).toHaveLength(6)
  })
})

describe('volume', () => {
  it('maps 0-100 to a 0-1 gain, clamped', async () => {
    const { volumeToGain } = await load()
    expect(volumeToGain(0)).toBe(0)
    expect(volumeToGain(50)).toBe(0.5)
    expect(volumeToGain(100)).toBe(1)
    expect(volumeToGain(250)).toBe(1)
    expect(volumeToGain(-5)).toBe(0)
  })

  it('plays through a master gain set from the volume setting', async () => {
    const { applyRingtoneSettings, playAlarm, unlockAudio } = await load()
    await unlockAudio()
    applyRingtoneSettings({ sound: 'bell', sound_urgent: 'alert', volume: 40, repeat: false, enabled: true })
    expect(playAlarm()).toBe(true)
    expect(audio().masterGains).toHaveLength(1)
    expect(audio().masterGains[0].gain.value).toBe(0.4)
  })

  it('a preview can use its own volume', async () => {
    const { previewSound } = await load()
    await previewSound('beep', 25)
    expect(audio().masterGains[0].gain.value).toBe(0.25)
  })

  it('defaults to full volume so the chime is unchanged', async () => {
    const { getSoundSettings, playAlarm, unlockAudio } = await load()
    expect(getSoundSettings().volume).toBe(100)
    await unlockAudio()
    playAlarm()
    expect(audio().masterGains[0].gain.value).toBe(1)
  })
})

describe('settings from the API', () => {
  it('replaces bad values with the defaults', async () => {
    const { applyRingtoneSettings, getSoundSettings } = await load()
    applyRingtoneSettings({ sound: '', sound_urgent: undefined, volume: Number.NaN, repeat: undefined })
    expect(getSoundSettings()).toEqual({
      sound: 'chime',
      sound_urgent: 'alert',
      sound_followup: 'ding-dong',
      volume: 100,
      repeat: false,
    })
  })

  it('applies the enabled flag and keeps it as the offline fallback', async () => {
    const { applyRingtoneSettings, isAlarmEnabled } = await load()
    applyRingtoneSettings({ enabled: false })
    expect(isAlarmEnabled()).toBe(false)
  })

  it('reports the full settings back for saving', async () => {
    const { applyRingtoneSettings, currentRingtoneSettings } = await load()
    applyRingtoneSettings({ sound: 'bell', sound_urgent: 'beep', sound_followup: 'bell', volume: 70, repeat: true, enabled: true })
    expect(currentRingtoneSettings()).toEqual({
      sound: 'bell',
      sound_urgent: 'beep',
      sound_followup: 'bell',
      volume: 70,
      repeat: true,
      enabled: true,
    })
  })

  it('knows whether the settings were loaded yet, and forgets them on reset', async () => {
    const { applyRingtoneSettings, hasLoadedRingtoneSettings, resetRingtoneSettings } = await load()
    expect(hasLoadedRingtoneSettings()).toBe(false)
    applyRingtoneSettings({ sound: 'bell' })
    expect(hasLoadedRingtoneSettings()).toBe(true)
    resetRingtoneSettings()
    expect(hasLoadedRingtoneSettings()).toBe(false)
  })
})

describe('the Urgent sound', () => {
  it('rings the normal sound for a normal ticket and the Urgent one for an Urgent ticket', async () => {
    const { applyRingtoneSettings, playAlarm, unlockAudio } = await load()
    await unlockAudio()
    applyRingtoneSettings({ sound: 'bell', sound_urgent: 'alert', volume: 100, repeat: false, enabled: true })

    expect(playAlarm()).toBe(true)
    expect(audio().oscillators).toHaveLength(3) // bell

    audio().currentTime = 10
    expect(playAlarm({ urgent: true })).toBe(true)
    expect(audio().oscillators).toHaveLength(3 + 6) // alert
    expect(audio().oscillators.at(-1)!.type).toBe('triangle')
  })

  it('uses alert for Urgent by default', async () => {
    const { playAlarm, unlockAudio } = await load()
    await unlockAudio()
    playAlarm({ urgent: true })
    expect(audio().oscillators).toHaveLength(6)
  })
})

describe('repeat', () => {
  async function ready(repeat: boolean) {
    vi.useFakeTimers()
    const mod = await load()
    await mod.unlockAudio()
    mod.applyRingtoneSettings({ sound: 'beep', sound_urgent: 'alert', volume: 100, repeat, enabled: true })
    return mod
  }

  it('does not repeat unless asked to', async () => {
    const { playAlarm, isAlarmRepeating } = await ready(false)
    playAlarm()
    expect(isAlarmRepeating()).toBe(false)
    audio().currentTime = 100
    vi.advanceTimersByTime(60_000)
    expect(audio().oscillators).toHaveLength(3)
  })

  it('rings again every 10 seconds until stopped', async () => {
    const { playAlarm, stopAlarmRepeat, isAlarmRepeating, REPEAT_EVERY_MS } = await ready(true)
    playAlarm()
    expect(isAlarmRepeating()).toBe(true)
    expect(audio().oscillators).toHaveLength(3)

    audio().currentTime = 10
    vi.advanceTimersByTime(REPEAT_EVERY_MS)
    expect(audio().oscillators).toHaveLength(6)

    audio().currentTime = 20
    vi.advanceTimersByTime(REPEAT_EVERY_MS)
    expect(audio().oscillators).toHaveLength(9)

    stopAlarmRepeat() // the user opened the bell
    expect(isAlarmRepeating()).toBe(false)
    audio().currentTime = 30
    vi.advanceTimersByTime(60_000)
    expect(audio().oscillators).toHaveLength(9)
  })

  it('gives up after the cap (2 minutes)', async () => {
    const { playAlarm, isAlarmRepeating, REPEAT_CAP_MS, REPEAT_EVERY_MS } = await ready(true)
    playAlarm()
    let rings = 1
    for (let t = REPEAT_EVERY_MS; t <= REPEAT_CAP_MS + REPEAT_EVERY_MS; t += REPEAT_EVERY_MS) {
      audio().currentTime = t / 1000
      vi.advanceTimersByTime(REPEAT_EVERY_MS)
      if (audio().oscillators.length > rings * 3) rings++
    }
    expect(isAlarmRepeating()).toBe(false)
    // The first ring plus one every 10 s while under the cap: 1 + 11.
    expect(rings).toBe(12)
    const before = audio().oscillators.length
    audio().currentTime = 500
    vi.advanceTimersByTime(60_000)
    expect(audio().oscillators).toHaveLength(before)
  })

  it('muting stops it', async () => {
    const { playAlarm, setAlarmEnabled, isAlarmRepeating } = await ready(true)
    playAlarm()
    setAlarmEnabled(false)
    expect(isAlarmRepeating()).toBe(false)
  })

  it('keeps the Urgent sound when a normal ticket arrives during an Urgent repeat', async () => {
    const { playAlarm, REPEAT_EVERY_MS } = await ready(true)
    playAlarm({ urgent: true })
    audio().currentTime = 5
    playAlarm() // a normal ticket joins
    audio().currentTime = 10
    vi.advanceTimersByTime(REPEAT_EVERY_MS)
    expect(audio().oscillators.at(-1)!.type).toBe('triangle')
  })
})

describe('uploaded sounds', () => {
  it('parses upload keys', async () => {
    const { uploadId } = await load()
    expect(uploadId('upload:12')).toBe(12)
    expect(uploadId('chime')).toBeNull()
    expect(uploadId('upload:abc')).toBeNull()
  })

  it('fetches the file once, decodes it, and plays it from the cache afterwards', async () => {
    const { previewSound, unlockAudio } = await load()
    await unlockAudio()
    expect(await previewSound('upload:12')).toBe(true)
    await flush()
    expect(files.fetchRingtoneFile).toHaveBeenCalledTimes(1)
    expect(files.fetchRingtoneFile).toHaveBeenCalledWith(12)
    expect(audio().decodeAudioData).toHaveBeenCalledTimes(1)
    expect(audio().bufferStarts).toBe(1)

    expect(await previewSound('upload:12')).toBe(true)
    await flush()
    expect(files.fetchRingtoneFile).toHaveBeenCalledTimes(1) // cached in memory
    expect(audio().decodeAudioData).toHaveBeenCalledTimes(1)
    expect(audio().bufferStarts).toBe(2)
  })

  it('shares one fetch between two sounds asked for at the same time', async () => {
    const { loadBuffer, unlockAudio } = await load()
    await unlockAudio()
    await Promise.all([loadBuffer(7), loadBuffer(7)])
    expect(files.fetchRingtoneFile).toHaveBeenCalledTimes(1)
  })

  it('rings the built-in default when the upload cannot be fetched', async () => {
    files.fetchRingtoneFile.mockRejectedValue(new Error('gone'))
    const { previewSound, unlockAudio } = await load()
    await unlockAudio()
    await previewSound('upload:99')
    await flush()
    expect(audio().bufferStarts).toBe(0)
    expect(audio().oscillators).toHaveLength(8) // the chime
  })

  it('rings the urgent default (alert) when an upload picked for Urgent is gone', async () => {
    files.fetchRingtoneFile.mockRejectedValue(new Error('gone'))
    const { applyRingtoneSettings, playAlarm, unlockAudio } = await load()
    await unlockAudio()
    applyRingtoneSettings({ sound: 'chime', sound_urgent: 'upload:5', volume: 100, repeat: false, enabled: true })
    await flush()
    playAlarm({ urgent: true })
    await flush()
    expect(audio().oscillators).toHaveLength(6)
  })

  it('decodes a picked upload ahead of the first alarm', async () => {
    const { applyRingtoneSettings, unlockAudio, playAlarm } = await load()
    await unlockAudio()
    applyRingtoneSettings({ sound: 'upload:3', sound_urgent: 'alert', volume: 100, repeat: false, enabled: true })
    await flush()
    expect(files.fetchRingtoneFile).toHaveBeenCalledWith(3)
    expect(playAlarm()).toBe(true)
    expect(audio().bufferStarts).toBe(1)
  })
})

describe('the requester follow-up sound', () => {
  it('defaults to ding-dong', async () => {
    const { getSoundSettings, DEFAULT_FOLLOWUP_SOUND } = await load()
    expect(DEFAULT_FOLLOWUP_SOUND).toBe('ding-dong')
    expect(getSoundSettings().sound_followup).toBe('ding-dong')
  })

  it('rings sound_followup, not the new-ticket or Urgent sound', async () => {
    const { applyRingtoneSettings, playAlarm, unlockAudio } = await load()
    await unlockAudio()
    applyRingtoneSettings({ sound: 'bell', sound_urgent: 'alert', sound_followup: 'beep', volume: 100, repeat: false, enabled: true })
    expect(playAlarm({ followUp: true })).toBe(true)
    expect(audio().oscillators).toHaveLength(3) // beep
    expect(audio().oscillators.at(-1)!.type).toBe('square')
  })

  it('respects the on/off and the volume like any alarm', async () => {
    const { applyRingtoneSettings, playAlarm, setAlarmEnabled, unlockAudio } = await load()
    await unlockAudio()
    applyRingtoneSettings({ sound_followup: 'ding-dong', volume: 30, enabled: true })
    expect(playAlarm({ followUp: true })).toBe(true)
    expect(audio().masterGains[0].gain.value).toBe(0.3)
    setAlarmEnabled(false)
    audio().currentTime = 10
    expect(playAlarm({ followUp: true })).toBe(false)
  })

  it('falls back to ding-dong when the picked upload is gone', async () => {
    files.fetchRingtoneFile.mockRejectedValue(new Error('gone'))
    const { applyRingtoneSettings, playAlarm, unlockAudio } = await load()
    await unlockAudio()
    applyRingtoneSettings({ sound_followup: 'upload:8', enabled: true })
    await flush()
    playAlarm({ followUp: true })
    await flush()
    expect(audio().oscillators).toHaveLength(4) // ding-dong
  })

  describe('repeat', () => {
    async function ready() {
      vi.useFakeTimers()
      const mod = await load()
      await mod.unlockAudio()
      mod.applyRingtoneSettings({ sound: 'beep', sound_urgent: 'alert', sound_followup: 'bell', volume: 100, repeat: true, enabled: true })
      return mod
    }

    it('repeats the follow-up sound until stopped', async () => {
      const { playAlarm, stopAlarmRepeat, isAlarmRepeating, REPEAT_EVERY_MS } = await ready()
      playAlarm({ followUp: true })
      expect(isAlarmRepeating()).toBe(true)
      expect(audio().oscillators).toHaveLength(3) // bell
      audio().currentTime = 10
      vi.advanceTimersByTime(REPEAT_EVERY_MS)
      expect(audio().oscillators).toHaveLength(6)
      stopAlarmRepeat()
      expect(isAlarmRepeating()).toBe(false)
    })

    it('does not start a second loop while one is running', async () => {
      const { playAlarm, REPEAT_EVERY_MS } = await ready()
      playAlarm({ followUp: true })
      audio().currentTime = 1
      playAlarm({ followUp: true }) // another follow-up, still ringing: nothing new
      audio().currentTime = 10
      vi.advanceTimersByTime(REPEAT_EVERY_MS) // one loop: one ring, not two
      expect(audio().oscillators).toHaveLength(6)
      audio().currentTime = 20
      vi.advanceTimersByTime(REPEAT_EVERY_MS)
      expect(audio().oscillators).toHaveLength(9)
    })

    it('keeps the running new-ticket loop when a follow-up arrives', async () => {
      const { playAlarm, REPEAT_EVERY_MS } = await ready()
      playAlarm() // beep loop
      audio().currentTime = 5
      playAlarm({ followUp: true }) // rings the bell once, loop untouched
      expect(audio().oscillators).toHaveLength(6)
      audio().currentTime = 15
      vi.advanceTimersByTime(REPEAT_EVERY_MS)
      expect(audio().oscillators.at(-1)!.type).toBe('square') // the loop is still beep
    })
  })
})
