// components/RingtoneSettingsSection.tsx
'use client'

import { useEffect, useState } from 'react'
import { applyRingtoneSettings } from '@/lib/alarm'
import SoundPicker from '@/components/SoundPicker'
import { toast } from '@/components/Toast'
import ErrorState from '@/components/ui/ErrorState'
import Field from '@/components/ui/Field'
import { CardSkeleton } from '@/components/ui/Skeleton'
import { FieldErrors, getErrorMessage, isAbortError, isApiError } from '@/lib/api'
import {
  getMyRingtone,
  listRingtones,
  saveMyRingtone,
  type RingtoneInput,
  type RingtoneOption,
  type RingtoneSettings,
} from '@/lib/ringtones'
import { btnPrimary } from '@/lib/styles'

const checkbox = 'h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500'

/**
 * Profile > "Notification sound": which sound rings for a new ticket (and for an
 * Urgent one), how loud, whether it repeats, and on/off. Saved with PUT /me/ringtone.
 */
export default function RingtoneSettingsSection() {
  const [saved, setSaved] = useState<RingtoneSettings | null>(null)
  // null sound = "Use department default" (sent as null, which clears the user's own choice).
  const [draft, setDraft] = useState<RingtoneInput & Pick<RingtoneSettings, 'volume' | 'repeat' | 'enabled'> | null>(null)
  const [uploads, setUploads] = useState<RingtoneOption[]>([])
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})

  useEffect(() => {
    const controller = new AbortController()
    getMyRingtone(controller.signal)
      .then(res => {
        setSaved(res.result.ringtone)
        setDraft(res.result.ringtone)
        setLoadError('')
      })
      .catch(err => {
        if (isAbortError(err)) return
        console.error(err)
        setLoadError(getErrorMessage(err, "Couldn't load your sound settings."))
      })
    // The list of uploads only adds choices; without it the built-in sounds still work.
    listRingtones(controller.signal)
      .then(res => setUploads(Array.isArray(res.result) ? res.result : []))
      .catch(err => {
        if (!isAbortError(err)) console.error(err)
      })
    return () => controller.abort()
  }, [reload])

  function change(patch: RingtoneInput) {
    setDraft(prev => (prev ? { ...prev, ...patch } : prev))
    setErrors(prev => {
      const next = { ...prev }
      for (const k of Object.keys(patch)) delete next[k]
      return next
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!draft || saving) return
    setSaving(true)
    setErrors({})
    try {
      const res = await saveMyRingtone(draft)
      // The answer is the saved effective settings (a cleared choice shows the default now in force).
      const next = res.result?.ringtone ?? { ...draft, sound: draft.sound ?? saved?.sound ?? 'chime', sound_urgent: draft.sound_urgent ?? saved?.sound_urgent ?? 'alert', sound_followup: draft.sound_followup ?? saved?.sound_followup ?? 'ding-dong' }
      setSaved(next)
      setDraft(next)
      applyRingtoneSettings(next)
      toast('Notification sound saved')
    } catch (err) {
      console.error(err)
      if (isApiError(err) && err.status === 422 && err.errors) setErrors(err.errors)
      else toast(getErrorMessage(err, "Couldn't save your sound settings."), 'error')
    } finally {
      setSaving(false)
    }
  }

  const changed = !!draft && !!saved && JSON.stringify(draft) !== JSON.stringify(saved)
  const savedSound = saved?.sound
  const savedUrgent = saved?.sound_urgent
  const savedFollowup = saved?.sound_followup

  return (
    <section aria-labelledby="sound-heading" className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <h2 id="sound-heading" className="mb-1 text-sm font-semibold text-gray-800">
        Notification sound
      </h2>
      <p className="mb-4 text-xs text-gray-500">The sound that rings when a new ticket arrives.</p>

      {loadError ? (
        <ErrorState message={loadError} onRetry={() => setReload(n => n + 1)} />
      ) : !draft ? (
        <CardSkeleton lines={3} className="border-0 p-0" />
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={e => change({ enabled: e.target.checked })}
              className={checkbox}
            />
            Play a sound for new tickets
          </label>

          <SoundPicker
            id="ringtone_sound"
            label="Sound"
            value={draft.sound ?? ''}
            onChange={sound => change({ sound: sound || null })}
            defaultLabel="Use department default"
            fallbackKey={savedSound}
            uploads={uploads}
            volume={draft.volume}
            disabled={saving}
            error={errors.sound?.[0]}
          />
          <SoundPicker
            id="ringtone_sound_urgent"
            label="Urgent tickets"
            value={draft.sound_urgent ?? ''}
            onChange={sound_urgent => change({ sound_urgent: sound_urgent || null })}
            defaultLabel="Use department default"
            fallbackKey={savedUrgent}
            uploads={uploads}
            volume={draft.volume}
            disabled={saving}
            error={errors.sound_urgent?.[0]}
            hint="Rings instead of the sound above when the new ticket is Urgent."
          />

          <SoundPicker
            id="ringtone_sound_followup"
            label="Requester follow-ups"
            value={draft.sound_followup ?? ''}
            onChange={sound_followup => change({ sound_followup: sound_followup || null })}
            defaultLabel="Use department default"
            fallbackKey={savedFollowup}
            uploads={uploads}
            volume={draft.volume}
            disabled={saving}
            error={errors.sound_followup?.[0]}
            hint="Rings when a requester follows up on a ticket you are handling."
          />

          <Field
            id="ringtone_volume"
            label="Volume"
            error={errors.volume?.[0]}
            hint={<span aria-live="polite">{draft.volume}%</span>}
          >
            {control => (
              <input
                {...control}
                type="range"
                min={0}
                max={100}
                step={5}
                value={draft.volume}
                onChange={e => change({ volume: Number(e.target.value) })}
                disabled={saving}
                className="w-full accent-blue-600"
              />
            )}
          </Field>

          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={draft.repeat}
              onChange={e => change({ repeat: e.target.checked })}
              className={checkbox}
            />
            Repeat until I open it
          </label>
          <p className="-mt-2 text-xs text-gray-500">
            Rings again every 10 seconds, for up to 2 minutes, until you open the bell or a ticket.
          </p>

          <div className="flex items-center justify-end gap-3">
            <button type="submit" disabled={saving || !changed} className={btnPrimary}>
              {saving ? 'Saving…' : 'Save sound settings'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
