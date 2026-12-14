'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { toast } from '@/components/Toast'
import {
  applyRingtoneSettings,
  getAlarmState,
  playAlarm,
  resetRingtoneSettings,
  subscribeAlarm,
  unlockAudio,
  type AlarmState,
} from '@/lib/alarm'
import { getToken, subscribeAuth } from '@/lib/auth'
import { describeFollowUps, getFollowUps, type FollowUp } from '@/lib/followUps'
import { describeHelpEvents, getHelpEvents, helpEventRings, type HelpEvent } from '@/lib/helpEvents'
import {
  addFollowUps,
  addHelpEvents,
  addNotifications,
  clearNotifications,
  getNotifications,
  getServerNotifications,
  subscribeNotifications,
} from '@/lib/notifications'
import {
  canReceiveTicketAlarm,
  describeNewTickets,
  getNewTickets,
  isUrgentTicket,
  type NewTicket,
} from '@/lib/newTickets'
import { getMyRingtone } from '@/lib/ringtones'
import { createNewTicketWatcher } from '@/lib/newTicketWatcher'
import { useUser } from '@/hooks/useUser'

const TOAST_MS = 6_000
const TOAST_SUBJECT_MAX = 60

// Every new ticket goes on the bell's list. The ding plays once per poll when
// sound is on; the OS notification only when the page isn't in front of the
// user, since the toast already covers that case.
function announce(tickets: NewTicket[]) {
  addNotifications(tickets)
  playAlarm({ urgent: tickets.some(isUrgentTicket) })
  toast(describeNewTickets(tickets, TOAST_SUBJECT_MAX), 'info', TOAST_MS)
  browserNotify(tickets.length === 1 ? 'New ticket' : `${tickets.length} new tickets`, describeNewTickets(tickets), 'new-ticket')
}

// The OS notification only when the page isn't in front of the user: the toast already covers that case.
function browserNotify(title: string, body: string, tag: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  if (document.visibilityState === 'visible' && document.hasFocus()) return
  try {
    const n = new Notification(title, { body, tag })
    n.onclick = () => {
      window.focus()
      n.close()
    }
  } catch {
    // Some mobile browsers only allow notifications from a service worker.
  }
}

// Requester messages: every one goes on the bell's list. Only a follow-up rings,
// toasts and notifies; an ordinary message stays quiet. A repeating alarm is never
// stacked (playAlarm leaves a running loop alone for a follow-up).
export function announceFollowUps(rows: FollowUp[]) {
  addFollowUps(rows)
  const followUps = rows.filter(r => r.is_follow_up)
  if (followUps.length === 0) return
  playAlarm({ followUp: true })
  toast(describeFollowUps(followUps), 'info', TOAST_MS)
  browserNotify(
    followUps.length === 1 ? 'Requester follow-up' : `${followUps.length} requester follow-ups`,
    describeFollowUps(followUps, 120),
    'follow-up'
  )
}

// Buddy-system events: all go on the bell's list. A help request or an addition rings the
// new-ticket sound and toasts; someone accepting a request stays quiet.
export function announceHelpEvents(events: HelpEvent[]) {
  addHelpEvents(events)
  const loud = events.filter(helpEventRings)
  if (loud.length === 0) return
  playAlarm()
  toast(describeHelpEvents(loud), 'info', TOAST_MS)
  browserNotify(loud.length === 1 ? 'Help needed' : `${loud.length} help updates`, describeHelpEvents(loud), 'help')
}

// The user's ringtone settings are loaded once per sign-in; an error leaves the
// on/off in localStorage and the default sounds in place.
let settingsLoaded = false

function loadRingtoneSettings() {
  if (settingsLoaded) return
  settingsLoaded = true
  getMyRingtone()
    .then(res => applyRingtoneSettings(res.result.ringtone))
    .catch(() => {
      settingsLoaded = false
    })
}

// One watcher for the whole app: every page mounts its own NavBar, and a
// per-component poller would lose its baseline on each navigation.
let watcher: ReturnType<typeof createNewTicketWatcher> | null = null

function getWatcher() {
  watcher ??= createNewTicketWatcher({
    fetchNew: getNewTickets,
    onNew: announce,
    hasToken: () => !!getToken(),
    isHidden: () => document.visibilityState === 'hidden',
    subscribeAuth,
  })
  return watcher
}

let followUpWatcher: ReturnType<typeof createNewTicketWatcher<FollowUp>> | null = null

function getFollowUpWatcher() {
  followUpWatcher ??= createNewTicketWatcher<FollowUp>({
    fetchNew: getFollowUps,
    onNew: announceFollowUps,
    hasToken: () => !!getToken(),
    isHidden: () => document.visibilityState === 'hidden',
    subscribeAuth,
  })
  return followUpWatcher
}

let helpWatcher: ReturnType<typeof createNewTicketWatcher<HelpEvent>> | null = null

function getHelpWatcher() {
  helpWatcher ??= createNewTicketWatcher<HelpEvent>({
    fetchNew: getHelpEvents,
    onNew: announceHelpEvents,
    hasToken: () => !!getToken(),
    isHidden: () => document.visibilityState === 'hidden',
    subscribeAuth,
  })
  return helpWatcher
}

/** Runs the new-ticket poller for eligible users and exposes the sound state for the NavBar bell. */
export function useNewTicketAlarm(): { eligible: boolean; state: AlarmState } {
  const user = useUser()
  const items = useSyncExternalStore(subscribeNotifications, getNotifications, getServerNotifications)
  // IT staff and Section Heads always get the bell. Anyone else (e.g. the assignee of
  // another department's ticket) gets it once a requester message has reached them:
  // the server decides who receives follow-ups, so there is no role check for those.
  const eligible = canReceiveTicketAlarm(user) || items.length > 0
  const state = useSyncExternalStore(subscribeAlarm, getAlarmState, () => 'on' as AlarmState)

  // No cleanup on unmount: navigating remounts the NavBar. The watchers stop
  // themselves on logout or a 403.
  const canSeeNewTickets = canReceiveTicketAlarm(user)
  useEffect(() => {
    if (canSeeNewTickets && getToken()) getWatcher().start()
    else watcher?.stop()
  }, [canSeeNewTickets])

  // Requester follow-ups go to whoever the server picks (the assignee, or the handling
  // department when nobody is assigned), so every signed-in user polls; a 403 stops it.
  const signedIn = !!user
  useEffect(() => {
    if (signedIn && getToken()) getFollowUpWatcher().start()
    else followUpWatcher?.stop()
  }, [signedIn])

  // Help requests go to the whole department, Section Secretary included.
  useEffect(() => {
    if (signedIn && getToken()) getHelpWatcher().start()
    else helpWatcher?.stop()
  }, [signedIn])

  useEffect(() => {
    if (eligible && getToken()) loadRingtoneSettings()
  }, [eligible])

  // The next person to sign in on this browser must not see this list or hear these sounds.
  useEffect(() => {
    if (!eligible) return
    return subscribeAuth(() => {
      if (getToken()) return
      clearNotifications()
      resetRingtoneSettings()
      settingsLoaded = false
    })
  }, [eligible])

  // Browsers only let audio play after a gesture; any first click or keypress
  // unlocks it, so the alarm works after a reload without touching the toggle.
  useEffect(() => {
    if (!eligible) return
    const unlock = () => void unlockAudio()
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [eligible])

  return { eligible, state }
}
