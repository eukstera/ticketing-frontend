export interface User {
  id: number
  first_name: string
  last_name: string
  email: string
  designation_id: number
  department_id: number
  role_id: number
  status: boolean
}

export interface AuthResponse {
  success: boolean
  message: string
  result:{
    user: User,
    token: string
  }
  errors?: Record<string, string[]>
}

// types/index.ts
export interface DateActivity {
  id: number
  ticket_id: number
  date_category_id: number
  user_id: number
  status: number
  created_at: string
  date_category: { id: number; category: string }
  user: string | null
  /** Only the "False Alarm Date" entry carries one: the reason it was rejected. */
  remarks?: string | null
}

/** Who works a ticket: the one lead (the assignee) plus up to 5 buddies. */
export interface Handler {
  id: number
  name: string
  role: 'lead' | 'buddy'
  /** How a buddy joined: 'request' or 'assigned' (the lead is 'assigned'). */
  added_via: string
  added_at: string
}

/** The lead's open call for help on a ticket; null when none. */
export interface HelpRequest {
  id: number
  note: string | null
  requested_by: string | { id: number; name: string } | null
  created_at: string
}

/** What list rows and the detail say about the buddy system (all optional: an older API has none). */
export interface TicketBuddyFlags {
  /** The signed-in user is the lead / a buddy of this ticket. */
  is_lead?: boolean
  is_buddy?: boolean
  /** The API's say on Complete: lead or buddy, in a status that allows it. Absent on an older server. */
  can_complete?: boolean
}

export interface DepartmentTicket extends TicketClocks, TicketBuddyFlags {
  id: number
  ticket_number: string
  type_of_tech_support: string | null
  type_of_concern: string | null
  nature_of_work: string | null
  scope_of_work: string | null
  name_of_area: string
  remarks: string
  area_supervisor: string
  status: string
  priority: string
  department: string
  department_id: number
  status_id?: number // Phase 2 BE
  /** The API's say on the Put on hold / Resume buttons for this user; absent on an older server. */
  can_hold?: boolean
  can_resume?: boolean
  /** Working days on hold so far. */
  on_hold_days?: number
  /** The hold itself; list rows only carry it from phase 2, and carry no date_activities, so a Pending row may have none. */
  hold?: HoldInfo | null
  priority_id?: number // Phase 2 BE
  date_activities: DateActivity[]
  requested_activity: ActivityInfo | null
  assigned_activity: ActivityInfo | null
  completed_activity: ActivityInfo | null
  /** The rejection (who, when, reason) for a False Alarm row; null otherwise. */
  false_alarm_activity?: FalseAlarmActivity | null
  /** The latest reopen (who, when, why); null if never reopened. */
  reopened_activity?: FalseAlarmActivity | null
  /** Where the confirmation email goes (staff only). null = none on file; undefined = an older server. */
  requester_email?: string | null
  priority_sla?: number | null
  /** List rows: whether a help request is open (the detail carries the request itself). */
  open_help_request?: boolean
  comments_count?: number
  /** The void (who, when, remarks = the reason) for a Void row; null otherwise. */
  void_activity?: FalseAlarmActivity | null
  devices: Device[]
}

/** A "False Alarm Date" or "Reopened Date" entry as list rows carry it (remarks = the reason). */
export interface FalseAlarmActivity {
  created_at: string
  user: string | null
  remarks: string | null
}

export interface ActivityInfo {
  id: number
  created_at: string
  user: string
  user_id: number
}

export interface PaginatedResponse<T> {
  current_page: number
  data: T[]
  last_page: number
  total: number
  per_page: number
}

export interface Device {
  id: number
  ticket_id: number
  device: string
  qty: number
  status: number
}

export interface LoginForm {
  email: string,
  password: string
}

export interface RegisterForm {
  first_name: string
  last_name: string
  email: string
  password: string
  designation_id: number
  department_id: number
  role_id: number
}


// GET /tickets/{ticket} (Phase 2 contract)
export interface PersonRef {
  id: number
  first_name: string
  last_name: string
}

export interface FalseAlarmInfo {
  reason: string
  /** null when the user who rejected it no longer exists. */
  marked_by: PersonRef | null
  marked_at: string
}

export type ConfirmationState =
  | 'pending'
  | 'confirmed'
  | 'disputed'
  | 'auto_closed'
  | 'head_closed'
  | 'superseded'

export type MailStatus = 'none' | 'pending' | 'sent' | 'failed'

export interface ConfirmationMail {
  status: MailStatus
  attempts?: number
  sent_at?: string | null
  error?: string | null
}

export type SurveyCategory =
  | 'service'
  | 'assurance'
  | 'reliability'
  | 'communication'
  | 'access_facilities'
  | 'integrity'
  | 'outcome'

/** Each area is 1-5, or absent/null when the requester skipped it. */
export type SurveyRatings = Partial<Record<SurveyCategory, number | null>>

/** GET /tickets/{id} `confirmation`: the latest request for the requester to confirm a completion. */
export interface ConfirmationInfo {
  state: ConfirmationState
  completion_notes: string | null
  completed_by: PersonRef | null
  completed_at: string
  auto_close_at: string | null
  channel: 'email' | 'track' | 'head' | 'auto' | null
  responded_at: string | null
  dispute_reason: string | null
  requester_email: string | null
  mail: ConfirmationMail
  survey: {
    submitted: boolean
    submitted_at: string | null
    /** The Customer Satisfaction Survey answers (staff only); absent on older responses. */
    ratings?: SurveyRatings | null
    comments?: string | null
  }
}

/** What completing a ticket returns (a subset of ConfirmationInfo). */
export interface CompletionResult {
  state: ConfirmationState
  completed_at: string
  auto_close_at: string | null
  requester_email: string | null
  mail: { status: MailStatus }
}

export interface ReopenInfo {
  reason: string | null
  /** null when the user who reopened it no longer exists. */
  reopened_by: PersonRef | null
  reopened_at: string
}

export interface TicketDetailDevice {
  name: string
  qty: number
}

// IT and Engineering tickets share one envelope; fields that belong to the
// other department are simply absent.
export interface TicketDetails {
  name_of_area?: string | null
  area_supervisor?: string | null
  // IT
  type_of_concern?: string | null
  type_of_tech_support?: string | null
  remarks?: string | null
  devices?: TicketDetailDevice[]
  // Engineering
  nature_of_work?: string | null
  other_nature_of_work?: string | null
  scope_of_work?: string | null
}

export interface TicketDetailComment {
  id: number
  comment: string
  user: PersonRef
  created_at: string
  updated_at: string
}

export interface VoidInfo {
  reason: string
  voided_by: { id: number; first_name: string; last_name: string }
  voided_at: string
}

export interface BlankJobOrderInfo {
  printed_by: string | { id: number; first_name: string; last_name: string } | null
  printed_at: string | null
  filled_in_at: string | null
}

/**
 * The two service clocks the API sends on list rows and the detail (all optional: an older API has none).
 * Take: working time from the request to the take target; resolve: due date with hold days added.
 */
export interface TicketClocks {
  /** The requester asked again and no staff reply has answered yet. */
  follow_up_pending?: boolean
  /** Messages in the conversation with the requester. */
  messages_count?: number
  /** The real instant the ticket must be taken by (working hours counted by the API). */
  take_due_at?: string | null
  /** Working minutes left to take it: negative once late, null once taken. */
  take_remaining_minutes?: number | null
  /** The take target in working minutes (240). */
  take_target_minutes?: number | null
  /** True only for an Open ticket past the target. */
  is_take_late?: boolean
  /** null while Open; whether it was taken late, once taken. */
  was_take_late?: boolean | null
  resolve_due_at?: string | null
  /** Wall-clock minutes from the request until it was taken; null until taken. */
  take_minutes?: number | null
  /** Minutes to resolve, net of holds; null until Completed or Pending Confirmation. */
  resolve_minutes?: number | null
}

/** A ticket put on hold (status Pending) while it waits for parts. */
export interface HoldInfo {
  reason: string
  /** YYYY-MM-DD, if the staff gave one. */
  expected_date: string | null
  held_at: string
  held_by: { id: number; name: string }
}

export interface TicketDetail extends TicketClocks, TicketBuddyFlags {
  id: number
  ticket_number: string
  department: { id: number; name: string }
  status: { id: number; label: string }
  /** Why and since when a Pending ticket is on hold; null otherwise. */
  hold?: HoldInfo | null
  /** Working days on hold so far. */
  on_hold_days?: number
  /** The API's say on the Put on hold / Resume buttons for this user. */
  can_hold?: boolean
  can_resume?: boolean
  /** The API's say on replying to the requester (the chat endpoint answers the same). */
  can_reply?: boolean
  priority: { id: number; level: string; sla_days: number }
  type: 'IT' | 'Engineering'
  details: TicketDetails
  /** Requestor-portal tickets only carry a name. */
  requester: PersonRef | { name: string }
  assignee: PersonRef | null
  /** The lead first, then the buddies. */
  handlers?: Handler[]
  open_help_request?: HelpRequest | null
  is_overdue: boolean
  due_at: string | null
  timeline: {
    id: number
    /** The timeline category's id (15 Help Requested, 16 Helper Joined, 17 Helper Removed). */
    category_id?: number
    category: 'Requested Date' | 'Assigned Date' | 'Completed Date' | 'False Alarm Date' | 'Reopened Date' | 'Confirmed Date' | 'Disputed Date' | 'Auto-closed Date' | 'Blank JO Printed Date' | 'Filled In Date' | 'Void Date' | 'On Hold Date' | 'Resumed Date' | 'Help Requested Date' | 'Helper Joined Date' | 'Helper Removed Date'
    user: string | null
    created_at: string
    remarks?: string | null
  }[]
  /** Why and by whom a Blank ticket was voided; null unless the status is Void. */
  void?: VoidInfo | null
  /** Print and fill-in dates of a blank job order; absent or null on ordinary tickets. */
  blank_job_order?: BlankJobOrderInfo | null
  /** Set once the request was rejected as a false alarm; null otherwise. */
  false_alarm?: FalseAlarmInfo | null
  /** The latest reopen of a rejected request; null if never reopened. The earlier rejection stays in `timeline`. */
  reopened?: ReopenInfo | null
  /** When the elapsed/SLA clock started (the latest reopen, else the request). */
  clock_started_at?: string
  /** Where the confirmation email goes (staff only). null = none on file. */
  requester_email?: string | null
  /** The latest completion confirmation; null if the ticket was never completed. */
  confirmation?: ConfirmationInfo | null
  comments: TicketDetailComment[]
  created_at: string
  updated_at: string
}
