import { api } from '@/lib/api'

// API for the new-ticket ringtones (contract agreed with the API team):
//   GET/PUT /me/ringtone            the signed-in user's effective settings
//   GET /ringtones                  the sounds a user may pick
//   GET /ringtones/{id}/file        an uploaded sound's audio (Bearer token, not public)
//   PUT /admin/ringtone-default     Section Head: a department's default sounds
//   POST /admin/ringtones           Section Head: upload (multipart)
//   DELETE /admin/ringtones/{id}    Section Head: deactivate

/** What GET/PUT /me/ringtone carries. Sound keys are built-in keys or "upload:<id>". */
export interface RingtoneSettings {
  sound: string
  sound_urgent: string
  /** Rings for a requester follow-up. */
  sound_followup: string
  /** 0-100. */
  volume: number
  /** Ring again every ~10 s until the user opens the bell. */
  repeat: boolean
  enabled: boolean
}

/**
 * What PUT /me/ringtone takes: every field optional. null clears the user's own
 * choice so the department default applies again; an omitted field is left as it is.
 */
export type RingtoneInput = Partial<Omit<RingtoneSettings, 'sound' | 'sound_urgent' | 'sound_followup'>> & {
  sound?: string | null
  sound_urgent?: string | null
  sound_followup?: string | null
}

export interface RingtoneOption {
  key: string
  name: string
  type: 'builtin' | 'uploaded'
  id: number | null
  active: boolean
}

/** A department's default sounds; null = no default set (the built-in chime / alert apply). */
export interface RingtoneDefault {
  department_id: number
  sound: string | null
  sound_urgent: string | null
  sound_followup: string | null
}

export interface RingtoneDefaultPayload {
  department_id: number
  sound: string | null
  sound_urgent: string | null
  sound_followup: string | null
}

export const RINGTONE_MAX_BYTES = 500 * 1024
export const RINGTONE_NAME_MAX = 100
export const RINGTONE_ACCEPT = '.mp3,.ogg,.wav,audio/mpeg,audio/ogg,audio/wav,audio/x-wav'

const ALLOWED_EXT = ['mp3', 'ogg', 'wav']
const ALLOWED_MIME = ['audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/wave', 'application/ogg']

/** Why a chosen file can't be uploaded, or null. The API checks again. */
export function validateRingtoneFile(file: { name: string; size: number; type: string }): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const typeOk = file.type ? ALLOWED_MIME.includes(file.type.toLowerCase()) : false
  if (!ALLOWED_EXT.includes(ext) && !typeOk) return 'Choose an MP3, OGG or WAV file.'
  if (file.size > RINGTONE_MAX_BYTES) return 'The file is larger than 500 KB. Choose a shorter sound.'
  if (file.size === 0) return 'The file is empty.'
  return null
}

export function validateRingtoneName(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return 'Enter a name for the sound.'
  if (trimmed.length > RINGTONE_NAME_MAX) return `The name must be at most ${RINGTONE_NAME_MAX} characters.`
  return null
}

/** The effective settings: the user's choice, else the department default, else the built-ins. */
export function getMyRingtone(signal?: AbortSignal) {
  return api.get<{ result: { ringtone: RingtoneSettings } }>('/me/ringtone', { signal })
}

/** Answers with the saved effective settings in result.ringtone. */
export function saveMyRingtone(input: RingtoneInput) {
  return api.put<{ result: { ringtone: RingtoneSettings } }>('/me/ringtone', input)
}

export function listRingtones(signal?: AbortSignal) {
  return api.get<{ result: RingtoneOption[] }>('/ringtones', { signal })
}

/** The audio behind an uploaded sound. Sent with the Bearer token (the file is not public). */
export async function fetchRingtoneFile(id: number, signal?: AbortSignal): Promise<ArrayBuffer> {
  const { blob } = await api.getBlob(`/ringtones/${id}/file`, 'audio/*', { signal })
  return blob.arrayBuffer()
}

/** department_id defaults to the Section Head's own department on the API. */
export function getRingtoneDefault(departmentId: number, signal?: AbortSignal) {
  return api.get<{ result: { ringtone_default: RingtoneDefault } }>(
    `/admin/ringtone-default?${new URLSearchParams({ department_id: String(departmentId) })}`,
    { signal }
  )
}

export function saveRingtoneDefault(payload: RingtoneDefaultPayload) {
  return api.put<{ result: { ringtone_default: RingtoneDefault } }>('/admin/ringtone-default', payload)
}

export function uploadRingtone(form: { name: string; audio: File; department_id?: number }) {
  const body = new FormData()
  body.append('name', form.name.trim())
  body.append('file', form.audio)
  if (form.department_id !== undefined) body.append('department_id', String(form.department_id))
  return api.postForm<{ result: RingtoneOption }>('/admin/ringtones', body)
}

export function deactivateRingtone(id: number) {
  return api.delete<{ success: true }>(`/admin/ringtones/${id}`)
}

/** Active departments, for the Section Head's default-sound picker. */
export function listDepartments(signal?: AbortSignal) {
  return api.get<{ result: { departments: { id: number; name: string }[] } }>('/lookups/departments', { signal })
}
