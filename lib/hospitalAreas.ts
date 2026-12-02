import { isAbortError, matchPageScheme } from '@/lib/api'

// The hospital areas (the "Area Concerned" dropdown) come from GIS central
// (intranet_app, table hospital_areas): GET <GIS base>/api/hospital-areas, no
// authentication, public, CORS-enabled for GET. This is not our own API, so it
// does not go through api.ts (no Authorization or ngrok header, no credentials).

export const NOT_CONFIGURED_MESSAGE = "Hospital areas aren't configured."
export const LOAD_FAILED_MESSAGE = "Couldn't load the hospital areas from GIS central."

/** A failure the form can show as is. */
export class HospitalAreasError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HospitalAreasError'
  }
}

// Kept for the page session; the endpoint is cached for five minutes anyway.
let cached: string[] | null = null

/** For tests. */
export function resetHospitalAreasCache() {
  cached = null
}

// Resolved per call (not at module load), like api.ts, so a missing env var is a request error.
function getUrl(): string {
  const base = process.env.NEXT_PUBLIC_GIS_URL?.trim()
  if (!base) throw new HospitalAreasError(NOT_CONFIGURED_MESSAGE)
  return `${matchPageScheme(base).replace(/\/+$/, '')}/api/hospital-areas`
}

/** Area names from `{ result: { areas: [{ name }] } }`: trimmed, blanks and repeats dropped, GIS order kept. */
export function parseHospitalAreas(body: unknown): string[] {
  const areas = (body as { result?: { areas?: unknown } } | null)?.result?.areas
  if (!Array.isArray(areas)) throw new HospitalAreasError(LOAD_FAILED_MESSAGE)
  const names = areas
    .map(a => (typeof (a as { name?: unknown } | null)?.name === 'string' ? (a as { name: string }).name.trim() : ''))
    .filter(Boolean)
  return [...new Set(names)]
}

export async function getHospitalAreas(signal?: AbortSignal): Promise<string[]> {
  if (cached) return cached
  const url = getUrl()

  let names: string[]
  try {
    const res = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' }, credentials: 'omit', signal })
    if (!res.ok) throw new HospitalAreasError(LOAD_FAILED_MESSAGE)
    names = parseHospitalAreas(await res.json())
  } catch (err) {
    if (isAbortError(err) || err instanceof HospitalAreasError) throw err
    throw new HospitalAreasError(LOAD_FAILED_MESSAGE)
  }

  cached = names
  return names
}
