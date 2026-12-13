'use client'

import { useEffect, useRef, useState } from 'react'
import { Play, Upload } from 'lucide-react'
import AdminShell from '@/components/admin/AdminShell'
import ConfirmModal from '@/components/ConfirmModal'
import SoundPicker from '@/components/SoundPicker'
import { toast } from '@/components/Toast'
import ErrorState from '@/components/ui/ErrorState'
import Field, { fieldClass } from '@/components/ui/Field'
import { TableSkeleton } from '@/components/ui/Skeleton'
import { previewSound } from '@/lib/alarm'
import { safeErrorMessage } from '@/lib/adminErrors'
import { FieldErrors, isAbortError, isApiError } from '@/lib/api'
import {
  RINGTONE_ACCEPT,
  RINGTONE_NAME_MAX,
  deactivateRingtone,
  getRingtoneDefault,
  listDepartments,
  listRingtones,
  saveRingtoneDefault,
  uploadRingtone,
  validateRingtoneFile,
  validateRingtoneName,
  type RingtoneOption,
} from '@/lib/ringtones'
import { DEFAULT_FOLLOWUP_SOUND, DEFAULT_SOUND, DEFAULT_URGENT_SOUND } from '@/lib/alarm'
import { badgeBase, btnPrimary, btnSecondary, btnSm } from '@/lib/styles'

function UploadCard({ onUploaded }: { onUploaded: () => void }) {
  const [name, setName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [uploading, setUploading] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (uploading) return
    const next: FieldErrors = {}
    const nameProblem = validateRingtoneName(name)
    if (nameProblem) next.name = [nameProblem]
    if (!file) next.audio = ['Choose a sound file.']
    else {
      const fileProblem = validateRingtoneFile(file)
      if (fileProblem) next.audio = [fileProblem]
    }
    if (next.name || next.audio) {
      setErrors(next)
      return
    }

    setUploading(true)
    setErrors({})
    try {
      await uploadRingtone({ name, audio: file! })
      toast(`Sound "${name.trim()}" uploaded`)
      setName('')
      setFile(null)
      if (fileInput.current) fileInput.current.value = ''
      onUploaded()
    } catch (err) {
      console.error(err)
      // 422: show each message next to its field. Anything else: one message under the form.
      if (isApiError(err) && err.status === 422 && err.errors) setErrors(err.errors)
      else setErrors({ form: [safeErrorMessage(err, "Couldn't upload the sound.")] })
    } finally {
      setUploading(false)
    }
  }

  return (
    <section aria-labelledby="upload-heading" className="rounded-xl border border-gray-200 bg-white p-5">
      <h2 id="upload-heading" className="mb-1 text-sm font-semibold text-gray-800">
        Upload a sound
      </h2>
      <p className="mb-4 text-xs text-gray-500">MP3, OGG or WAV, up to 500 KB. Keep it short; it rings for each new ticket.</p>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Field id="ringtone_name" label="Name" required error={errors.name?.[0]}>
          {control => (
            <input
              {...control}
              type="text"
              value={name}
              maxLength={RINGTONE_NAME_MAX}
              onChange={e => {
                setName(e.target.value)
                setErrors(prev => ({ ...prev, name: [] }))
              }}
              className={fieldClass(!!errors.name?.[0])}
            />
          )}
        </Field>
        <Field id="ringtone_audio" label="Sound file" required error={errors.audio?.[0]}>
          {control => (
            <input
              {...control}
              ref={fileInput}
              type="file"
              accept={RINGTONE_ACCEPT}
              onChange={e => {
                setFile(e.target.files?.[0] ?? null)
                setErrors(prev => ({ ...prev, audio: [] }))
              }}
              className={fieldClass(!!errors.audio?.[0])}
            />
          )}
        </Field>
        {errors.form?.[0] && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {errors.form[0]}
          </p>
        )}
        <div className="flex justify-end">
          <button type="submit" disabled={uploading} className={btnPrimary}>
            <Upload size={14} aria-hidden="true" />
            {uploading ? 'Uploading…' : 'Upload sound'}
          </button>
        </div>
      </form>
    </section>
  )
}

function DefaultCard({ uploads, ownDepartmentId }: { uploads: RingtoneOption[]; ownDepartmentId?: number | null }) {
  const [departments, setDepartments] = useState<{ id: number; name: string }[]>([])
  // The Section Head's own department unless they pick another (the API defaults to it too).
  const [picked, setPicked] = useState<string | null>(null)
  const departmentId = picked ?? (ownDepartmentId ? String(ownDepartmentId) : '')
  // "" = no default set for the department (sent as null).
  const [sound, setSound] = useState('')
  const [urgent, setUrgent] = useState('')
  const [followup, setFollowup] = useState('')
  const [loadedFor, setLoadedFor] = useState('')
  const [loadError, setLoadError] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    listDepartments(controller.signal)
      .then(res => setDepartments(res.result?.departments ?? []))
      .catch(err => {
        if (!isAbortError(err)) console.error(err)
      })
    return () => controller.abort()
  }, [])

  // Pre-fill from what the department has now; again whenever another department is chosen.
  useEffect(() => {
    if (!departmentId) return
    const controller = new AbortController()
    getRingtoneDefault(Number(departmentId), controller.signal)
      .then(res => {
        const d = res.result?.ringtone_default
        setSound(d?.sound ?? '')
        setUrgent(d?.sound_urgent ?? '')
        setFollowup(d?.sound_followup ?? '')
        setLoadError('')
        setLoadedFor(departmentId)
      })
      .catch(err => {
        if (isAbortError(err)) return
        console.error(err)
        setLoadError(`Couldn't load this department's default. ${safeErrorMessage(err, 'Try again.')}`)
        setLoadedFor('')
      })
    return () => controller.abort()
  }, [departmentId])

  const ready = !!departmentId && loadedFor === departmentId

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (saving) return
    if (!departmentId) {
      setErrors({ department_id: ['Choose a department.'] })
      return
    }
    // Never save over a default that was not read (it could replace what is there).
    if (!ready) return
    setSaving(true)
    setErrors({})
    try {
      const res = await saveRingtoneDefault({
        department_id: Number(departmentId),
        sound: sound || null,
        sound_urgent: urgent || null,
        sound_followup: followup || null,
      })
      const d = res.result?.ringtone_default
      if (d) {
        setSound(d.sound ?? '')
        setUrgent(d.sound_urgent ?? '')
        setFollowup(d.sound_followup ?? '')
      }
      const name = departments.find(x => String(x.id) === departmentId)?.name ?? 'the department'
      toast(`Default sounds saved for ${name}`)
    } catch (err) {
      console.error(err)
      if (isApiError(err) && err.status === 422 && err.errors) setErrors(err.errors)
      else toast(safeErrorMessage(err, "Couldn't save the default sounds."), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby="default-heading" className="rounded-xl border border-gray-200 bg-white p-5">
      <h2 id="default-heading" className="mb-1 text-sm font-semibold text-gray-800">
        Department default
      </h2>
      <p className="mb-4 text-xs text-gray-500">
        What a department&apos;s staff hear until they pick their own sound on their profile.
      </p>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Field id="default_department" label="Department" required error={errors.department_id?.[0]}>
          {control => (
            <select
              {...control}
              value={departmentId}
              onChange={e => {
                setPicked(e.target.value)
                setErrors(prev => ({ ...prev, department_id: [] }))
              }}
              className={fieldClass(!!errors.department_id?.[0])}
            >
              <option value="">Select department</option>
              {departments.map(d => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        {loadError && <ErrorState message={loadError} />}
        <SoundPicker
          id="default_sound"
          label="Sound"
          value={sound}
          onChange={setSound}
          uploads={uploads}
          disabled={saving || !ready}
          error={errors.sound?.[0]}
          defaultLabel="No default (Chime)"
          fallbackKey={DEFAULT_SOUND}
        />
        <SoundPicker
          id="default_sound_urgent"
          label="Urgent tickets"
          value={urgent}
          onChange={setUrgent}
          uploads={uploads}
          disabled={saving || !ready}
          error={errors.sound_urgent?.[0]}
          defaultLabel="No default (Alert)"
          fallbackKey={DEFAULT_URGENT_SOUND}
        />
        <SoundPicker
          id="default_sound_followup"
          label="Requester follow-ups"
          value={followup}
          onChange={setFollowup}
          uploads={uploads}
          disabled={saving || !ready}
          error={errors.sound_followup?.[0]}
          defaultLabel="No default (Ding-dong)"
          fallbackKey={DEFAULT_FOLLOWUP_SOUND}
        />
        <div className="flex justify-end">
          <button type="submit" disabled={saving || (!!departmentId && !ready)} className={btnPrimary}>
            {saving ? 'Saving…' : 'Save default'}
          </button>
        </div>
      </form>
    </section>
  )
}

// The "Ringtones" admin screen: upload new-ticket sounds, preview or deactivate
// them, and set a department's default sounds. Section Heads only (AdminShell).
export default function RingtonesPage() {
  const [rows, setRows] = useState<RingtoneOption[] | null>(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [toDeactivate, setToDeactivate] = useState<RingtoneOption | null>(null)
  const [deactivating, setDeactivating] = useState(false)
  const [deactivateError, setDeactivateError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    listRingtones(controller.signal)
      .then(res => {
        setRows(Array.isArray(res.result) ? res.result : [])
        setError('')
      })
      .catch(err => {
        if (isAbortError(err)) return
        console.error(err)
        setError(`Couldn't load the sounds. ${safeErrorMessage(err, 'Try again.')}`)
      })
    return () => controller.abort()
  }, [reload])

  async function handleDeactivate() {
    if (!toDeactivate || deactivating || toDeactivate.id === null) return
    setDeactivating(true)
    setDeactivateError('')
    try {
      await deactivateRingtone(toDeactivate.id)
      toast(`Sound "${toDeactivate.name}" deactivated`)
      setToDeactivate(null)
      setReload(n => n + 1)
    } catch (err) {
      console.error(err)
      setDeactivateError(safeErrorMessage(err, "Couldn't deactivate the sound."))
    } finally {
      setDeactivating(false)
    }
  }

  const uploaded = (rows ?? []).filter(r => r.type === 'uploaded')

  return (
    <AdminShell
      title="Ringtones"
      subtitle="Sounds for the new-ticket alarm. Upload your own, and set what each department hears by default."
      back
    >
      {user => (
        <div className="mx-auto max-w-3xl space-y-5">
          <UploadCard onUploaded={() => setReload(n => n + 1)} />

          <section aria-labelledby="sounds-heading" className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 id="sounds-heading" className="mb-3 text-sm font-semibold text-gray-800">
              Uploaded sounds
            </h2>
            {error ? (
              <ErrorState message={error} onRetry={() => setReload(n => n + 1)} />
            ) : rows === null ? (
              <TableSkeleton rows={3} columns={3} />
            ) : uploaded.length === 0 ? (
              <p className="text-sm text-gray-500">No uploaded sounds yet. The built-in sounds are always available.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {uploaded.map(r => (
                  <li key={r.key} className="flex flex-wrap items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-sm text-gray-800">{r.name}</span>
                    <span
                      className={`${badgeBase} ${r.active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}
                    >
                      {r.active ? 'Active' : 'Deactivated'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void previewSound(r.key)}
                      aria-label={`Preview ${r.name}`}
                      className={`${btnSecondary} ${btnSm}`}
                    >
                      <Play size={12} aria-hidden="true" />
                      Preview
                    </button>
                    {r.active && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeactivateError('')
                          setToDeactivate(r)
                        }}
                        aria-label={`Deactivate ${r.name}`}
                        className={`${btnSecondary} ${btnSm} !text-red-700`}
                      >
                        Deactivate
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <DefaultCard uploads={rows ?? []} ownDepartmentId={user.department_id} />

          <ConfirmModal
            isOpen={toDeactivate !== null}
            title={`Deactivate "${toDeactivate?.name ?? ''}"?`}
            message="It stops being offered. Anyone who picked it hears the default sound instead."
            confirmLabel="Deactivate"
            loadingLabel="Deactivating…"
            variant="danger"
            loading={deactivating}
            error={deactivateError}
            onConfirm={handleDeactivate}
            onCancel={() => setToDeactivate(null)}
          />
        </div>
      )}
    </AdminShell>
  )
}
