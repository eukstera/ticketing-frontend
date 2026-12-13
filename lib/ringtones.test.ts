// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isUrgentTicket } from '@/lib/newTickets'
import {
  RINGTONE_MAX_BYTES,
  deactivateRingtone,
  fetchRingtoneFile,
  getMyRingtone,
  getRingtoneDefault,
  listRingtones,
  saveMyRingtone,
  saveRingtoneDefault,
  uploadRingtone,
  validateRingtoneFile,
  validateRingtoneName,
} from '@/lib/ringtones'

const fetchMock = vi.fn()
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit]
  const headers = (init.headers ?? {}) as Record<string, string>
  return { path: new URL(url).pathname, method: init.method, body: init.body, headers }
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  localStorage.setItem('token', 'secret-token')
})

afterEach(() => {
  localStorage.clear()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('the ringtone API calls', () => {
  const settings = { sound: 'bell', sound_urgent: 'alert', volume: 60, repeat: true, enabled: true }

  it('GET /me/ringtone', async () => {
    fetchMock.mockResolvedValue(json({ result: { ringtone: settings } }))
    expect((await getMyRingtone()).result.ringtone).toEqual(settings)
    expect(lastCall()).toMatchObject({ path: '/api/me/ringtone', method: 'GET' })
  })

  it('PUT /me/ringtone with the whole settings body', async () => {
    fetchMock.mockResolvedValue(json({ result: { ringtone: settings } }))
    const res = await saveMyRingtone(settings)
    expect(lastCall()).toMatchObject({ path: '/api/me/ringtone', method: 'PUT', body: JSON.stringify(settings) })
    expect(res.result.ringtone).toEqual(settings)
  })

  it('PUT /me/ringtone can send null to clear a personal choice', async () => {
    fetchMock.mockResolvedValue(json({ result: { ringtone: settings } }))
    await saveMyRingtone({ sound: null })
    expect(lastCall().body).toBe(JSON.stringify({ sound: null }))
  })

  it('GET /admin/ringtone-default for a department', async () => {
    fetchMock.mockResolvedValue(
      json({ result: { ringtone_default: { department_id: 2, sound: null, sound_urgent: 'beep' } } })
    )
    const res = await getRingtoneDefault(2)
    expect(lastCall()).toMatchObject({ method: 'GET' })
    expect(fetchMock.mock.calls.at(-1)![0]).toContain('/admin/ringtone-default?department_id=2')
    expect(res.result.ringtone_default).toEqual({ department_id: 2, sound: null, sound_urgent: 'beep' })
  })

  it('GET /ringtones', async () => {
    fetchMock.mockResolvedValue(json({ result: [{ key: 'upload:12', name: 'Soft', type: 'uploaded', id: 12, active: true }] }))
    expect((await listRingtones()).result[0].key).toBe('upload:12')
    expect(lastCall()).toMatchObject({ path: '/api/ringtones', method: 'GET' })
  })

  it('PUT /admin/ringtone-default', async () => {
    fetchMock.mockResolvedValue(json({ result: {} }))
    await saveRingtoneDefault({ department_id: 2, sound: 'bell', sound_urgent: null, sound_followup: null })
    expect(lastCall()).toMatchObject({
      path: '/api/admin/ringtone-default',
      method: 'PUT',
      body: JSON.stringify({ department_id: 2, sound: 'bell', sound_urgent: null, sound_followup: null }),
    })
  })

  it('POST /admin/ringtones as multipart (no JSON Content-Type), with a trimmed name', async () => {
    fetchMock.mockResolvedValue(json({ result: {} }))
    const audio = new File(['abc'], 'soft.mp3', { type: 'audio/mpeg' })
    await uploadRingtone({ name: '  Soft bell  ', audio })
    const call = lastCall()
    expect(call).toMatchObject({ path: '/api/admin/ringtones', method: 'POST' })
    expect(call.body).toBeInstanceOf(FormData)
    const form = call.body as FormData
    expect(form.get('name')).toBe('Soft bell')
    expect((form.get('file') as File).name).toBe('soft.mp3')
    expect(form.has('department_id')).toBe(false)
    expect(call.headers['Content-Type']).toBeUndefined()
  })

  it('sends department_id when one is given', async () => {
    fetchMock.mockResolvedValue(json({ result: {} }))
    await uploadRingtone({ name: 'x', audio: new File(['a'], 'a.wav'), department_id: 3 })
    expect((lastCall().body as FormData).get('department_id')).toBe('3')
  })

  it('DELETE /admin/ringtones/{id}', async () => {
    fetchMock.mockResolvedValue(json({ success: true }))
    await deactivateRingtone(12)
    expect(lastCall()).toMatchObject({ path: '/api/admin/ringtones/12', method: 'DELETE' })
  })

  it('throws the API error for a 422', async () => {
    fetchMock.mockResolvedValue(json({ message: 'Invalid', errors: { audio: ['Too big.'] } }, 422))
    await expect(uploadRingtone({ name: 'x', audio: new File(['a'], 'a.mp3') })).rejects.toMatchObject({
      status: 422,
      errors: { audio: ['Too big.'] },
    })
  })
})

describe('fetching an uploaded sound', () => {
  it('asks for GET /ringtones/{id}/file with the Bearer token and returns the bytes', async () => {
    fetchMock.mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } })
    )
    const data = await fetchRingtoneFile(12)
    expect(lastCall()).toMatchObject({ path: '/api/ringtones/12/file', method: 'GET' })
    expect(lastCall().headers.Authorization).toBe('Bearer secret-token')
    expect(lastCall().headers.Accept).toBe('audio/*')
    expect(new Uint8Array(data)).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('throws for a missing file', async () => {
    fetchMock.mockResolvedValue(json({ message: 'Resource not found.' }, 404))
    await expect(fetchRingtoneFile(99)).rejects.toMatchObject({ status: 404 })
  })
})

describe('client-side checks', () => {
  const file = (name: string, size: number, type = '') => ({ name, size, type })

  it.each([
    ['soft.mp3', 'audio/mpeg'],
    ['soft.OGG', 'audio/ogg'],
    ['soft.wav', 'audio/wav'],
    ['soft.mp3', ''],
  ])('accepts %s', (name, type) => {
    expect(validateRingtoneFile(file(name, 1000, type))).toBeNull()
  })

  it('accepts the largest allowed size and refuses one byte more', () => {
    expect(validateRingtoneFile(file('a.mp3', RINGTONE_MAX_BYTES, 'audio/mpeg'))).toBeNull()
    expect(validateRingtoneFile(file('a.mp3', RINGTONE_MAX_BYTES + 1, 'audio/mpeg'))).toMatch(/larger than 500 KB/)
  })

  it.each([
    ['notes.txt', 'text/plain'],
    ['song.m4a', 'audio/mp4'],
    ['script.exe', ''],
  ])('refuses %s with a clear message', (name, type) => {
    expect(validateRingtoneFile(file(name, 1000, type))).toBe('Choose an MP3, OGG or WAV file.')
  })

  it('refuses an empty file', () => {
    expect(validateRingtoneFile(file('a.mp3', 0, 'audio/mpeg'))).toBe('The file is empty.')
  })

  it('needs a name, at most 100 characters', () => {
    expect(validateRingtoneName('  ')).toBe('Enter a name for the sound.')
    expect(validateRingtoneName('x'.repeat(101))).toMatch(/at most 100/)
    expect(validateRingtoneName('Soft bell')).toBeNull()
  })
})

describe('Urgent tickets', () => {
  it.each([
    ['Urgent & IHOMIS Related', true],
    ['Urgent', true],
    ['Important but not urgent', false],
    ['Long Term', false],
  ])('%s -> urgent: %s', (priority, urgent) => {
    expect(isUrgentTicket({ priority })).toBe(urgent)
  })

  it('ignores priority_id: the label decides', () => {
    expect(isUrgentTicket({ priority: 'Long Term', priority_id: 2 } as never)).toBe(false)
    expect(isUrgentTicket({ priority: 'Urgent', priority_id: 3 } as never)).toBe(true)
    expect(isUrgentTicket({ priority: null, priority_id: 1 } as never)).toBe(false)
  })

  it('ignores case and surrounding spaces, and a missing priority', () => {
    expect(isUrgentTicket({ priority: ' urgent ' })).toBe(true)
    expect(isUrgentTicket({ priority: 'URGENT & IHOMIS RELATED' })).toBe(true)
    expect(isUrgentTicket({ priority: null })).toBe(false)
  })
})
