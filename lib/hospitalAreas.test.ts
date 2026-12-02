import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getHospitalAreas, parseHospitalAreas, resetHospitalAreasCache } from '@/lib/hospitalAreas'

const fetchMock = vi.fn()
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const areas = (...names: unknown[]) => json({ success: true, result: { areas: names.map((name, i) => ({ id: i + 1, name })) } })

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_GIS_URL', 'http://gis.test')
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  resetHospitalAreasCache()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('getHospitalAreas', () => {
  it('GETs <base>/api/hospital-areas with no auth header and no credentials', async () => {
    fetchMock.mockResolvedValue(areas('Emergency Room'))
    const signal = new AbortController().signal
    await getHospitalAreas(signal)

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://gis.test/api/hospital-areas')
    expect(init.method).toBe('GET')
    expect(init.credentials).toBe('omit')
    expect(init.signal).toBe(signal)
    const headers = Object.keys(init.headers as Record<string, string>).map(h => h.toLowerCase())
    expect(headers).toEqual(['accept'])
  })

  it('accepts a base with a trailing slash', async () => {
    vi.stubEnv('NEXT_PUBLIC_GIS_URL', 'http://gis.test/')
    fetchMock.mockResolvedValue(areas('Pharmacy'))
    await getHospitalAreas()
    expect(fetchMock.mock.calls[0][0]).toBe('http://gis.test/api/hospital-areas')
  })

  it('returns the names in GIS order, trimmed, without blanks or repeats', async () => {
    fetchMock.mockResolvedValue(areas('  Accounting ', 'Claims', '', '   ', 'Claims', null, 'Pharmacy'))
    await expect(getHospitalAreas()).resolves.toEqual(['Accounting', 'Claims', 'Pharmacy'])
  })

  it('keeps the list for the page session (one request)', async () => {
    fetchMock.mockResolvedValue(areas('Claims'))
    await getHospitalAreas()
    await getHospitalAreas()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('errors clearly, without a request, when NEXT_PUBLIC_GIS_URL is missing', async () => {
    vi.stubEnv('NEXT_PUBLIC_GIS_URL', '')
    await expect(getHospitalAreas()).rejects.toThrow("Hospital areas aren't configured.")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([404, 500])('errors clearly on HTTP %i, and a later call tries again', async status => {
    fetchMock.mockResolvedValueOnce(json({ message: 'nope' }, status)).mockResolvedValueOnce(areas('Claims'))
    await expect(getHospitalAreas()).rejects.toThrow("Couldn't load the hospital areas from GIS central.")
    await expect(getHospitalAreas()).resolves.toEqual(['Claims'])
  })

  it('errors clearly when the request fails or the body is not the expected shape', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(getHospitalAreas()).rejects.toThrow("Couldn't load the hospital areas from GIS central.")
    fetchMock.mockResolvedValueOnce(json({ result: {} }))
    await expect(getHospitalAreas()).rejects.toThrow("Couldn't load the hospital areas from GIS central.")
  })

  it('passes an abort through as an abort, not as a load failure', async () => {
    fetchMock.mockRejectedValue(new DOMException('aborted', 'AbortError'))
    await expect(getHospitalAreas()).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('parseHospitalAreas', () => {
  it('rejects a body without result.areas', () => {
    expect(() => parseHospitalAreas(null)).toThrow()
    expect(() => parseHospitalAreas({ result: { areas: 'x' } })).toThrow()
  })
})
