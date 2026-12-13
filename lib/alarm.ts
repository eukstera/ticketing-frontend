// New-ticket sound: an on/off preference (persisted) and Web Audio presets
// (the default is a ~2.5 s bell chime), so no audio file or CDN is needed. A user
// can also pick an uploaded sound; its audio is fetched with the token and kept
// decoded in memory. Browsers keep an AudioContext suspended until a user
// gesture, so unlockAudio() must run from a click/keypress.
import { fetchRingtoneFile, type RingtoneSettings } from '@/lib/ringtones'

const STORAGE_KEY = 'ticket-alarm'

export type AlarmState = 'on' | 'on-locked' | 'off'

const listeners = new Set<() => void>()
let enabled: boolean | null = null
let ctx: AudioContext | null = null
let unlocked = false

function emit() {
  listeners.forEach(l => l())
}

// ---- Settings (loaded from GET /me/ringtone; these are the offline defaults) ----

export interface BuiltinSound {
  key: string
  name: string
}

/** The built-in sounds; the same list the API knows (keep in step with it). */
export const BUILTIN_SOUNDS: BuiltinSound[] = [
  { key: 'chime', name: 'Chime' },
  { key: 'bell', name: 'Bell' },
  { key: 'beep', name: 'Beep' },
  { key: 'ding-dong', name: 'Ding-dong' },
  { key: 'alert', name: 'Alert' },
]

export const DEFAULT_SOUND = 'chime'
export const DEFAULT_URGENT_SOUND = 'alert'
export const DEFAULT_FOLLOWUP_SOUND = 'ding-dong'
export const REPEAT_EVERY_MS = 10_000
/** A repeating alarm gives up after this long if nobody reacts. */
export const REPEAT_CAP_MS = 120_000

export type SoundSettings = Omit<RingtoneSettings, 'enabled'>

const DEFAULT_SETTINGS: SoundSettings = {
  sound: DEFAULT_SOUND,
  sound_urgent: DEFAULT_URGENT_SOUND,
  sound_followup: DEFAULT_FOLLOWUP_SOUND,
  volume: 100,
  repeat: false,
}

let settings: SoundSettings = { ...DEFAULT_SETTINGS }
// False until GET /me/ringtone answered; saving the defaults over the user's real choice must not happen.
let settingsLoaded = false

export function hasLoadedRingtoneSettings(): boolean {
  return settingsLoaded
}

export function isBuiltinSound(key: string): boolean {
  return BUILTIN_SOUNDS.some(b => b.key === key)
}

/** "upload:12" -> 12; null for anything else. */
export function uploadId(key: string): number | null {
  const m = /^upload:(\d+)$/.exec(key)
  return m ? Number(m[1]) : null
}

function clampVolume(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : DEFAULT_SETTINGS.volume
  return Math.min(100, Math.max(0, Math.round(n)))
}

/** 0-100 -> the master gain (100 = the sounds exactly as designed). */
export function volumeToGain(volume: number): number {
  return clampVolume(volume) / 100
}

export function getSoundSettings(): SoundSettings {
  return settings
}

/** The full settings as the API stores them (the on/off part comes from the toggle). */
export function currentRingtoneSettings(): RingtoneSettings {
  return { ...settings, enabled: isAlarmEnabled() }
}

/** Applies what GET /me/ringtone returned (bad values fall back to the defaults). */
export function applyRingtoneSettings(next: Partial<RingtoneSettings>) {
  settingsLoaded = true
  settings = {
    sound: typeof next.sound === 'string' && next.sound ? next.sound : DEFAULT_SOUND,
    sound_urgent: typeof next.sound_urgent === 'string' && next.sound_urgent ? next.sound_urgent : DEFAULT_URGENT_SOUND,
    sound_followup:
      typeof next.sound_followup === 'string' && next.sound_followup ? next.sound_followup : DEFAULT_FOLLOWUP_SOUND,
    volume: clampVolume(next.volume),
    repeat: next.repeat === true,
  }
  if (typeof next.enabled === 'boolean') setAlarmEnabled(next.enabled)
  else emit()
  // Have an uploaded pick decoded before the first alarm needs it.
  for (const key of [settings.sound, settings.sound_urgent, settings.sound_followup]) {
    const id = uploadId(key)
    if (id !== null && ctx) void loadBuffer(id)
  }
}

/** Back to the defaults (sign-out), so the next user on this browser starts clean. */
export function resetRingtoneSettings() {
  stopAlarmRepeat()
  settings = { ...DEFAULT_SETTINGS }
  settingsLoaded = false
  emit()
}

// ---- On/off (also the offline fallback) -------------------------------------

// localStorage can throw (private mode, blocked site data): default to on.
function readEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function isAlarmEnabled(): boolean {
  if (enabled === null) enabled = readEnabled()
  return enabled
}

export function setAlarmEnabled(next: boolean) {
  enabled = next
  if (!next) stopAlarmRepeat()
  try {
    localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off')
  } catch {
    // Not persisted; the choice still holds for this page.
  }
  emit()
}

/** 'on-locked' = enabled, but the browser hasn't allowed sound yet (no gesture so far). */
export function getAlarmState(): AlarmState {
  if (!isAlarmEnabled()) return 'off'
  return unlocked ? 'on' : 'on-locked'
}

export function subscribeAlarm(onChange: () => void) {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

/** Call from a user gesture. Resolves true once the audio context is running. */
export async function unlockAudio(): Promise<boolean> {
  if (typeof AudioContext === 'undefined') return false
  try {
    ctx ??= new AudioContext()
    await ctx.resume()
  } catch {
    return false
  }
  const running = ctx.state === 'running'
  if (running && !unlocked) {
    unlocked = true
    emit()
  }
  if (running) {
    // A pick made before the first gesture could not be decoded yet.
    for (const key of [settings.sound, settings.sound_urgent, settings.sound_followup]) {
      const id = uploadId(key)
      if (id !== null) void loadBuffer(id)
    }
  }
  return running
}

// ---- Sounds -----------------------------------------------------------------

// The chime: a soft two-note bell (D6 then G6), rung twice with a long natural
// decay: ~2.5 s in all. Each note is a sine plus a quiet octave overtone with a
// quick attack and an exponential ring-out.
const CHIME_NOTES = [
  { freq: 1174.66, at: 0 }, // D6
  { freq: 1567.98, at: 0.11 }, // G6
]
// Second ring starts once the first has mostly faded, a little softer.
const CHIME_RINGS = [
  { at: 0, level: 1 },
  { at: 1.1, level: 0.75 },
]
const NOTE_DECAY_S = 1.3
const NOTE_PEAK = 0.16
const START_DELAY_S = 0.02

export interface DingPartial {
  freq: number
  /** Seconds after the sound starts. */
  start: number
  level: number
  /** Seconds the partial rings before it is silent. */
  decay: number
  /** Oscillator wave; sine unless a preset says otherwise. */
  wave?: OscillatorType
}

/** Every oscillator of the chime, relative to its start. Pure, so the length is testable. */
export function dingSchedule(): DingPartial[] {
  const partials: DingPartial[] = []
  for (const ring of CHIME_RINGS) {
    for (const note of CHIME_NOTES) {
      for (const [mult, share] of [
        [1, 1],
        [2, 0.25],
      ] as const) {
        partials.push({
          freq: note.freq * mult,
          start: START_DELAY_S + ring.at + note.at,
          level: NOTE_PEAK * ring.level * share,
          decay: NOTE_DECAY_S,
        })
      }
    }
  }
  return partials
}

// Bell: one struck bell, a sine fundamental with the inharmonic partials of a real bell.
function bellSchedule(): DingPartial[] {
  return [
    [1, 1, 2.2],
    [2.76, 0.5, 1.6],
    [5.4, 0.25, 1.0],
  ].map(([mult, share, decay]) => ({
    freq: 880 * mult,
    start: START_DELAY_S,
    level: 0.18 * share,
    decay,
  }))
}

// Beep: three short, even pulses (A5).
function beepSchedule(): DingPartial[] {
  return [0, 0.28, 0.56].map(at => ({
    freq: 880,
    start: START_DELAY_S + at,
    level: 0.12,
    decay: 0.18,
    wave: 'square' as const,
  }))
}

// Ding-dong: a door chime, E5 then a lower C5, each with a soft overtone.
function dingDongSchedule(): DingPartial[] {
  return [
    { freq: 659.25, at: 0 },
    { freq: 523.25, at: 0.7 },
  ].flatMap(({ freq, at }) => [
    { freq, start: START_DELAY_S + at, level: 0.2, decay: 1.4 },
    { freq: freq * 2, start: START_DELAY_S + at, level: 0.05, decay: 1.0 },
  ])
}

// Alert: for Urgent. Six fast alternating pulses (B5 / G5), louder and sharper.
function alertSchedule(): DingPartial[] {
  return [0, 1, 2, 3, 4, 5].map(i => ({
    freq: i % 2 === 0 ? 987.77 : 783.99,
    start: START_DELAY_S + i * 0.3,
    level: 0.2,
    decay: 0.28,
    wave: 'triangle' as const,
  }))
}

const SCHEDULES: Record<string, () => DingPartial[]> = {
  chime: dingSchedule,
  bell: bellSchedule,
  beep: beepSchedule,
  'ding-dong': dingDongSchedule,
  alert: alertSchedule,
}

/** The oscillators of a built-in sound (an unknown key gives the chime). */
export function soundSchedule(key: string): DingPartial[] {
  return (SCHEDULES[key] ?? dingSchedule)()
}

function durationOf(partials: DingPartial[]): number {
  return Math.max(...partials.map(p => p.start + p.decay))
}

/** Seconds from trigger until the last partial of a built-in sound has faded. */
export function soundDuration(key: string): number {
  return durationOf(soundSchedule(key))
}

/** Seconds from trigger until the last partial of the chime has faded. */
export const DING_DURATION_S = durationOf(dingSchedule())

// ---- Uploaded sounds --------------------------------------------------------

// Decoded audio per upload id, kept for the page's life (the API caches the file too).
const buffers = new Map<number, AudioBuffer>()
const loading = new Map<number, Promise<AudioBuffer | null>>()

/** Fetches (with the token) and decodes an uploaded sound once; null when it can't be had. */
export function loadBuffer(id: number): Promise<AudioBuffer | null> {
  const cached = buffers.get(id)
  if (cached) return Promise.resolve(cached)
  const pending = loading.get(id)
  if (pending) return pending
  const audio = ctx
  if (!audio) return Promise.resolve(null)
  const promise = fetchRingtoneFile(id)
    .then(data => audio.decodeAudioData(data))
    .then(buf => {
      buffers.set(id, buf)
      return buf
    })
    .catch(() => null)
    .finally(() => loading.delete(id))
  loading.set(id, promise)
  return promise
}

// ---- Playing ----------------------------------------------------------------

// AudioContext time at which the current sound ends; a new one must not layer on it.
let ringingUntil = 0

function schedulePartials(audio: AudioContext, out: AudioNode, partials: DingPartial[]) {
  const base = audio.currentTime
  for (const p of partials) {
    const t = base + p.start
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = p.wave ?? 'sine'
    osc.frequency.value = p.freq
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(p.level, t + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + p.decay)
    osc.connect(gain).connect(out)
    osc.start(t)
    osc.stop(t + p.decay + 0.02)
  }
  return base + durationOf(partials)
}

function masterGain(audio: AudioContext, volume: number): AudioNode {
  const master = audio.createGain()
  master.gain.value = volumeToGain(volume)
  master.connect(audio.destination)
  return master
}

function playBuffer(audio: AudioContext, out: AudioNode, buffer: AudioBuffer) {
  const src = audio.createBufferSource()
  src.buffer = buffer
  src.connect(out)
  src.start()
  ringingUntil = audio.currentTime + buffer.duration
}

/** Starts one sound now. `key` is a built-in key or "upload:<id>"; `fallback` rings if it can't be had. */
function startSound(audio: AudioContext, key: string, volume: number, fallback: string): boolean {
  const out = masterGain(audio, volume)
  const id = uploadId(key)
  if (id === null) {
    ringingUntil = schedulePartials(audio, out, soundSchedule(isBuiltinSound(key) ? key : fallback))
    return true
  }
  const ready = buffers.get(id)
  if (ready) {
    playBuffer(audio, out, ready)
    return true
  }
  // Not decoded yet: fetch it, and ring the built-in default if that fails.
  ringingUntil = audio.currentTime + 1 // hold off layering while it loads
  void loadBuffer(id).then(buf => {
    if (buf) playBuffer(audio, out, buf)
    else ringingUntil = schedulePartials(audio, out, soundSchedule(fallback))
  })
  return true
}

/** Which of the user's sounds rings: a new ticket (normal or Urgent) or a requester follow-up. */
export type AlarmKind = 'normal' | 'urgent' | 'followup'

function slot(kind: AlarmKind) {
  if (kind === 'urgent') return { key: settings.sound_urgent, fallback: DEFAULT_URGENT_SOUND }
  if (kind === 'followup') return { key: settings.sound_followup, fallback: DEFAULT_FOLLOWUP_SOUND }
  return { key: settings.sound, fallback: DEFAULT_SOUND }
}

function ring(audio: AudioContext, kind: AlarmKind): boolean {
  if (audio.currentTime < ringingUntil) return false
  const { key, fallback } = slot(kind)
  return startSound(audio, key, settings.volume, fallback)
}

// ---- Repeat -----------------------------------------------------------------

let repeatTimer: ReturnType<typeof setInterval> | null = null
let repeatStartedAt = 0
let repeatKind: AlarmKind = 'normal'

/** Stops a repeating alarm (the user opened the bell or a ticket, or muted it). */
export function stopAlarmRepeat() {
  if (repeatTimer) clearInterval(repeatTimer)
  repeatTimer = null
  repeatKind = 'normal'
}

export function isAlarmRepeating(): boolean {
  return repeatTimer !== null
}

function startRepeat(kind: AlarmKind) {
  // A follow-up never starts a second loop; the one already running goes on.
  if (kind === 'followup' && repeatTimer) return
  const was = repeatKind
  const running = repeatTimer !== null
  stopAlarmRepeat()
  if (!settings.repeat) return
  // An Urgent loop stays Urgent when a normal ticket joins it.
  repeatKind = running && was === 'urgent' && kind === 'normal' ? 'urgent' : kind
  repeatStartedAt = Date.now()
  repeatTimer = setInterval(() => {
    if (Date.now() - repeatStartedAt >= REPEAT_CAP_MS || !isAlarmEnabled()) return stopAlarmRepeat()
    if (ctx && ctx.state === 'running') {
      try {
        ring(ctx, repeatKind)
      } catch {
        stopAlarmRepeat()
      }
    }
  }, REPEAT_EVERY_MS)
}

/**
 * Plays the user's sound if enabled (the Urgent one for an Urgent ticket), and
 * repeats it when they asked for that. Returns false when muted, when the browser
 * still blocks audio, or when the previous sound is still ringing (they never layer).
 */
export function playAlarm(opts: { urgent?: boolean; followUp?: boolean } = {}): boolean {
  if (!isAlarmEnabled()) return false
  if (!ctx || ctx.state !== 'running') {
    // Not unlocked yet; a later click anywhere will. Nothing to play now.
    void ctx?.resume().catch(() => {})
    return false
  }
  const kind: AlarmKind = opts.followUp ? 'followup' : opts.urgent ? 'urgent' : 'normal'
  try {
    const played = ring(ctx, kind)
    startRepeat(kind)
    return played
  } catch {
    return false
  }
}

/** The user's normal sound regardless of the toggle, so enabling it confirms the sound works. */
export async function previewAlarm(): Promise<boolean> {
  if (!(await unlockAudio()) || !ctx) return false
  try {
    return ring(ctx, 'normal')
  } catch {
    return false
  }
}

/**
 * Plays one sound for a Preview button: any built-in key or "upload:<id>", at the
 * given volume, regardless of the toggle. A new preview replaces one still ringing.
 */
export async function previewSound(key: string, volume = settings.volume): Promise<boolean> {
  if (!(await unlockAudio()) || !ctx) return false
  try {
    ringingUntil = 0
    return startSound(ctx, key, volume, DEFAULT_SOUND)
  } catch {
    return false
  }
}
