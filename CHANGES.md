# Changelog

## 2026-12-16 — Buddy system: more than one handler on a ticket

**Needs the API's buddy system (migrations `create_buddy_system_tables` and `add_help_date_categories`, help requests, buddies, `GET /help-events`, `help_needed=1`, `buddy_ids`, `handlers` on Consolidation rows). Release the API first and run `migrate --force`.**

- **Handlers on the ticket:** a Handlers section shows the lead and the helpers. The lead can "Ask for help" with an optional note (255 characters) and sees "Waiting for a helper…" with Cancel. Other department staff, the Section Secretary included, see "<lead> needs a hand" with Accept. A Section Head can "Add handler" (up to 5 helpers) and remove one; a helper can Leave.
- **Helpers when assigning:** an optional Helpers picker on Create Ticket, on a Section Head's Assign and on filling in a blank job order (`buddy_ids`). Changing the lead says the current lead stays on as a helper.
- **Lists and reports:** "Help needed" and "Helper" pills on Department Tickets, a "Help needed" filter pill (`help_needed=1`), and helpers listed under the lead in the Consolidation preview. Help is shown in violet, apart from Pending's orange.

- **Who may handle:** a ticket has one lead (the assignee) plus up to 5 buddies, with the same rights. Complete and the comment box now accept the lead or a buddy (a Section Secretary only as a buddy). Hold, resume and the chat reply still follow the API's `can_hold`, `can_resume` and `can_reply`.
- **Help requests:** `lib/handlers.ts` holds the rules (`canHandle`, `canRequestHelp`, `canAcceptHelp`, `canManageBuddies`, a cap of 5) and the calls. A 409 on a request reads "A help request is already open" or "Help can only be requested on Processing, Overdue or Pending tickets", by the server's words; accepting too late reads "Someone already accepted".
- **Bell and alarm:** a new help feed joins the follow-up feed. "Help needed on <no>: <note>" and "You were added as helper on <no>" ring the new-ticket sound; "<name> joined <no> as helper" is quiet. A help request has an Accept button in the bell.
- **Timeline:** "Help requested", "Helper joined" and "Helper removed" entries with their own icons.

## 2026-12-15 — Conversation with the requester, and follow-ups

**Needs the API's chat (ce07666: GET and POST /tickets/{id}/messages, GET /tickets/follow-ups, `follow_up_pending`, `messages_count`, `follow_up=1`, `overview.follow_ups`) and `sound_followup` (b78b704). Release the API first.**

- **Ticket page:** a "Conversation with requester" panel, separate from the internal Comments, with the note "Messages here are visible to the requester." Requester messages sit on the left, staff replies on the right (the requester sees them as "<First name> (ICTS)"). A follow-up is tagged "Follow-up requested", and "Answered" with the time once a reply answers it. Staff reply in a box (1–1000 characters); new messages arrive every 20 seconds while the tab is open. Once the ticket is Completed, Void, Blank or False Alarm it reads "Chat closed", and a Section Secretary can read but not reply. A link ending in `#conversation` scrolls to the panel.
- **Lists:** an amber "Follow-up" badge on a ticket whose requester is waiting, and a "Follow-up" filter pill on Department Tickets (`follow_up=1`).
- **Dashboard:** a "Follow-ups" tile (unanswered follow-ups in the department) that opens that list; hidden if the API doesn't send the number.
- **Feed and bell:** the app polls `/tickets/follow-ups` on the same interval as new tickets; the first poll only records where the feed stands, so old messages never ring. The server decides who receives rows (the assignee, or the handling department's staff and Section Heads when nobody is assigned). A follow-up shows amber as "Follow-up on <number>: <first 80 characters>"; an ordinary message shows quietly as "Message on <number>: …". Both link to the ticket's conversation and count as unread. The bell's heading now reads "Notifications". People outside IT get the bell once a message reaches them.
- **Alarm:** a follow-up plays its own sound (default Ding-dong) with the user's volume and on/off, a toast, and a browser notification when the tab is in the background. Ordinary messages never make a sound. With "Repeat until I open it", a new follow-up does not start a second loop.
- **Settings:** a third picker, "Requester follow-ups" (with "Use department default" and Preview), on Profile › Notification sound and in the department default on Admin › Ringtones.
- Checked with tsc, eslint and Vitest (1105 tests), and end to end on the local stack: a requester message and a follow-up sent through the public endpoint reached the assignee's bell (quiet message entry, amber follow-up with toast), a second follow-up within 5 minutes was refused, and the staff reply showed as "Sample (ICTS)" and marked the follow-up answered, clearing it from the Follow-up filter.

## 2026-12-14 — Ringtones for the new-ticket alarm

**Needs the API's ringtone endpoints (`/me/ringtone`, `/ringtones`, `/ringtones/{id}/file`, `/admin/ringtone-default`, `/admin/ringtones`). Release the API first; until then the alarm keeps working with the chime and the browser's on/off.**

- **Sounds:** the alarm now has five built-in sounds, all made in the browser (no files, no CDN): Chime (the current sound, unchanged), Bell, Beep, Ding-dong and Alert (sharper, for Urgent). A person can also pick a sound a Section Head uploaded.
- **Profile › Notification sound** (IT staff and Section Heads): a sound picker and a separate "Urgent tickets" picker, each with Preview; a volume slider; "Repeat until I open it" (rings again every 10 s for up to 2 minutes, until the bell or a ticket is opened); and on/off. Each picker also offers "Use department default" (clears the personal choice). Saved with PUT /me/ringtone.
- **Urgent tickets** ring the Urgent sound (Alert by default): both "Urgent" and "Urgent & IHOMIS Related" (not "Important but not urgent").
- **Admin › Ringtones** (Section Heads): upload a sound (MP3, OGG or WAV, up to 500 KB; type and size are checked before sending), preview or deactivate uploaded sounds, and set a department's default sounds (pre-filled from what the department has now; "No default" clears one).
- **The bell's Sound on/off** still works as before, and now also saves "enabled" to the account. If the account can't be reached, the browser setting still holds.
- The settings load after sign-in. If that fails, the alarm uses the chime and the browser's on/off.
- Uploaded sounds are fetched with the user's token (the files are not public) and kept decoded in memory, so each is downloaded once per page load.
- Checked with tsc, eslint and Vitest.

## 2026-12-14 — Time to take and time to resolve

**Needs the API's phase 2 (the take and resolve clocks on list rows and the ticket, `take_late=1` on the lists, `avg_take_minutes` / `avg_resolve_minutes` in Consolidation). Release the API first; until then none of the new lines show.**

- **Open tickets:** the lists show "Take within 2h 10m" (working time left) under the status; once late it becomes a red "Late to take" badge with "late by 1h 5m". The ticket page adds "Take by <date and time>". Open tickets are no longer styled Overdue: Overdue now means late to resolve.
- **Taken tickets:** the ticket page shows "Taken in 5h 20m" (with "(late)" when it was) and "N working days on hold". The due date shown is the new resolve due date, which includes the hold days.
- **Lists:** a "Late to take" filter pill (`take_late=1` in the page URL and the request).
- **Consolidation:** new tiles "Avg. time to take" and "Avg. time to resolve (excl. holds)" next to the existing "Avg. resolution time" (kept), and a "take … · resolve …" line on each requesting-area tile.
- Checked with tsc, eslint and Vitest. Not yet checked against the real API.

## 2026-12-13 — Pending (waiting for parts) and "Processing"

**Needs the API's hold/resume (new status "Pending" id 9, POST /tickets/{id}/hold and /resume, `can_hold` / `can_resume`, the "On Hold Date" and "Resumed Date" categories). Release the API first.**

- **Put on hold / Resume work:** where the API says `can_hold`, a Processing or Overdue ticket has a **Put on hold** button (ticket page and both lists). The dialog "Put ticket <number> on hold" takes a required reason (5-255, with a counter) and an optional expected date (not in the past); the API's field errors show under each field. A Pending ticket shows an orange banner "On hold since <date> by <name>: <reason>. Expected <date>." and, where the API says `can_resume`, **Resume work** (optional note). Complete is not offered while Pending.
- **Lists and dashboard:** an orange "Pending" status pill/filter, badge, Consolidation bar and filter option, and a Pending tile on the dashboard. The elapsed timer of a Pending ticket reads "On hold" and stays still. The ticket history shows "Put on hold by <name>" with the reason and expected date, and "Resumed by <name>" with the note. A Section Head can change the assigned personnel of a Pending ticket.
- **"In-progress" now reads "Processing"** everywhere people see it (badges, pills, filters, dashboard, Consolidation). The API and database keep "In-progress"; one helper (`statusLabel` in `lib/statuses.ts`) does the display.
- **Under the hood:** the status rules (complete, false alarm, job order, change assignee, the list actions and info) now compare status ids through one shared map (`lib/statuses.ts`) instead of label text. Behaviour is unchanged; a job order can also be downloaded for a Pending ticket.
- Checked with tsc, eslint and Vitest (984 tests). Not yet checked against the real API.

## 2026-12-08 — Consolidation: requesting-areas map and client remarks

**Needs the API's Consolidated report change (`area_stats`, the `has_survey_comment` filter, `survey_comment` on each ticket row). Release the API first; until then the map stays hidden.**

- **Requesting areas:** a heat-map card under the status and priority breakdowns. One tile per area that requested support, sorted by tickets (the top 3 are wide), shaded in 5 blue steps with a "Fewer … More tickets" legend. Each tile shows the ticket count, completed and overdue (red when above 0), ★ average satisfaction and average resolution time. Clicking a tile toggles that area in the requesting-area filter; the map still shows every area (it applies all other filters).
- **Client remarks:** a "With client remarks" filter (`remarks=1` in the page URL, sent as `has_survey_comment=1` to the report and the Excel export) with a removable chip, and a "Client remarks" column after Survey in the preview table (full text on hover). The export adds the same column and an "Areas" sheet (API side).
- Checked with tsc, eslint and Vitest (893 tests), and end to end on the local stack: tiles and numbers matched the API, clicking Pharmacy filtered to its 2 tickets and clicking again cleared it, the remarks filter listed the 2 tickets with a remark, and the phone layout shows 2 tiles per row.

## 2026-12-04 — Section Head changes the assigned personnel

**Needs the API's PATCH /tickets/{ticket}/assignee and the "Reassigned Date" timeline category (migration). Release the API first.**

- On the ticket page a Section Head sees **Change** next to "Assigned to" on In-progress, Overdue, Pending Confirmation and Completed tickets (Open tickets keep using Assign). The "Change assigned personnel" dialog lists the handling department's staff (not the current one) and takes an optional reason (max 255).
- On Pending Confirmation and Completed tickets the work is credited to the new person: "Completed by" and the Accomplishment Report move. Status, due dates and the requester's confirmation are unchanged; no email is sent.
- The ticket history shows "Reassigned by <Section Head>" with "Reassigned from … to …" and the reason.
- Checked with tsc, eslint and Vitest (876 tests), and end to end on the local stack: reassigning a Pending Confirmation ticket moved "Completed by" and the ticket from the old person's Accomplishment Report to the new person's.

## 2026-12-04 — Requester email on Create Ticket; add or change it later

**Needs the API's requester-email change (POST /saveRequestTicketIT validates `requestor_email`; new PATCH /tickets/{ticket}/requester-email). Release the API first.**

- **Create Ticket:** optional "Requester email" field (sent as `requestor_email`, omitted when blank). Submitting without one opens "No requester email?": add it there, or submit without (a Section Head then closes the ticket for the requester).
- **Existing tickets:** the ticket page shows "No email provided" with **Add email**, or the address with **Change**, for handling-department staff and Section Heads (never the Section Secretary; hidden on Blank and Void). The "Requester email" dialog saves the address; on a Pending Confirmation ticket "Send the confirmation email now" (on by default) also issues a new link and sends the confirmation.
- Checked with tsc, eslint and Vitest (841 tests), and end to end on the local stack (completed a ticket without email, added one with "send now": the confirmation went out).

## 2026-12-02 — Filter pills that sometimes did nothing

- **Cause:** `useTicketListParams.update` (and `clearFilters`) built the next URL from the params of the render that created the callback. `useSearchParams` only catches up after the navigation's server round trip, so a change could start from outdated filters:
  - typing in Search, then clicking a status pill within the 300 ms debounce: the debounced search pushed the old status back, so the pill un-highlighted and the list didn't filter;
  - two quick changes (e.g. status, then priority or a date): the second dropped the first.
- **Fix:** the hooks read the latest params through refs and remember a navigation the URL hasn't caught up with yet (up to 5 s), so every change builds on the newest state and stale callbacks are harmless. The same fix is in `useAdminListParams` (admin search, status pills, paging).
- Checked: a late-loading list can't revert a click (superseded requests are aborted). Next 16 turns a soft navigation that fails against a newer build into a full page load, so a tab left open across a deploy reloads on the next click instead of failing silently.
- Regression tests with a fake router that applies navigations after a delay (the new tests fail without the fix). Checked with tsc, eslint and Vitest (798 tests).

## 2026-12-02 — Area Concerned from GIS central

**Needs GIS central's `GET /api/hospital-areas` (intranet_app bde8b31, live on https://intranet.apps.gbtrghsc.local).**

- The Area Concerned dropdown (Create Ticket and filling in a blank Job Order) now loads the hospital areas from GIS central (`hospital_areas`) instead of a hard-coded list of 16. Production lists 40 areas.
- New setting `NEXT_PUBLIC_GIS_URL` (GIS central base URL, no `/api`; inlined at build time), set in `.env.production` to `https://intranet.apps.gbtrghsc.local`. The call uses plain `fetch` with no credentials or token; GIS central allows only the Ticketing origins (CORS).
- While loading, the select shows "Loading areas…"; if GIS central can't be reached it says so with "Try again", and the rest of the form stays usable. A ticket's existing area that GIS doesn't list stays selectable.
- `name_of_area` is still sent as the area name text, so the API contract and existing tickets are unchanged.
- Checked with tsc, eslint and Vitest (792 tests), and end to end: the local frontend loaded 40 areas from production GIS central.

## 2026-12-01 — Delete and restore tickets; slow Complete

**Needs the API soft delete (9b431ed, live) and the mail fix (0e3f93f, live).**

- **Delete a ticket** (Section Head only): a Delete button on the ticket page opens "Delete ticket <number>?" with an optional reason (max 255). On success the page goes back to Department Tickets. The ticket disappears from all lists, counts and reports; its number is never reused.
- **Admin › Deleted tickets**: lists deleted tickets (ticket no., status at deletion, department, dates, who deleted it, reason) with search by ticket number, and restores one with its old status and dates.
- **Deleted while open**: a 404 on the ticket page (loading it or any action) shows "This ticket was deleted or doesn't exist." with a link back; on the ticket lists an action on a deleted ticket toasts "That ticket was deleted." and refreshes.
- **Slow Complete**: production waited for the confirmation email before answering (about 11 s against an unreachable mail server, 0.6 s with the email queued). The dialog now shows "Still saving…" after 5 s and blocks double submits. If the response is lost (network error, 502/503/504), it re-checks the ticket and treats "Pending Confirmation" as success. The real fix is server-side: TICKET_MAIL_DELIVERY=queue with the queue worker service.
- Checked with tsc, eslint and Vitest (777 tests), and end to end on the local stack (delete → deleted page → restore).

## 2026-11-19 — Admin › Form codes

**Ship with the matching API change** (form_codes table and migration, /admin/form-codes, the Job Order header drawn at download time). The FE page shows "Not available yet" until the API is deployed.

- New **Admin › Form codes** page (Section Head only): lists the ISO form codes printed on the Job Order (ICTS Job Order Form = GBTRGHSC-ICTS-04-0003-0000, ICTS Job Order Form (Blank) = 04-0004) and edits each one's **document code** and **effectivity date**. The next Job Order download (PDF and Excel) prints the new values; no deploy needed.
- `AdminResource.editOnly`: a resource whose rows are fixed by the API. The page hides Add, the status filter and column, and Deactivate / Reactivate; only Edit remains. Used by Form codes.
- Checked with tsc, eslint and Vitest (724 tests), and end to end against the local API: an edit on the page showed on the next Job Order PDF.

## 2026-11-11 — Code comments for maintainers

**Comments only; no behaviour change.** Part of the GIS Systems Documentation round (`01-ticketing-system-frontend.html` in `D:\Admin Account\Desktop\GIS DOCUMENTS\GIS SYSTEMS DOCUMENTATION`).

- Module docblocks on 28 files that had none (pages, auth, dashboard and table components, small `lib/` modules, `useUser`): what each one does, its route or endpoint, and who can use it.
- Comments that still named the old roles or "dispute" now say Section Head, Section Secretary and "not fixed" (36 lines). Identifiers, strings and the API contract are unchanged.
- Files were chosen with the graphify graph; the graph was updated afterwards (1,292 nodes, 3,463 edges, 71 communities).
- Checked with tsc, eslint and Vitest (718 tests).

## 2026-11-06 — "Not fixed" instead of "dispute"

**Ship with the matching API change** (the Excel export, the email subject and the API message say "not fixed" too).

- User-facing text no longer says "dispute": the Consolidation tile is **Not fixed**, the confirmation label and timeline entry read **Reported as not fixed by the requester**, and the ticket info line reads **Reported as not fixed:**.
- Internal names are unchanged (`disputes`, `disputed`, `dispute_reason`, the "Disputed Date" category), so the API contract stays the same.
- AGENTS.md: ISO documents get a language check with the installed writing skills (write-edit, then proofread) and the user's review before upload.
- Checked with tsc, eslint and Vitest (718 tests).

## 2026-11-06 — Roles by key; Section Head and Section Secretary

**Ship before or with the matching API change** (roles.key and the display-name migrations; the API needs `php artisan migrate --force`).

- **Roles are compared by key, not name:** `isAdmin` and `isEncoder` read `role.key` (`department-head`, `encoder`), so the roles can be renamed. A role created in Admin has `key: null` and never counts as admin or encoder.
  - When the API sends no `key` (an older API, or a user stored before this release), the old names "Department Head" and "Encoder" are still recognised, so either side can deploy first.
  - The protected admin role in Admin › Roles is found by key, whatever it is called.
- **Wording:** user-facing text now says Section Head instead of Department Head (close on behalf, the no-email warnings, the confirmation labels, the Roles page). The API renames the roles themselves to "Section Head" and "Section Secretary".
- Checked with tsc, eslint and Vitest (718 tests). Not yet checked against the new API in a browser.

## 2026-10-29 — Production hardening

- **503 messages** (7066e3e): `getErrorMessage` now shows the API's own message for a 503 envelope, e.g. "PDF generation is not available on this server (missing PHP extension: gd)…". Other 5xx statuses, a 503 without an envelope, and a bare "Service Unavailable" still get the generic copy.
- **Production findings** (fixed on the API side or by server configuration):
  - Job Order PDFs failed because the PHP GD extension was not enabled.
  - An unauthenticated API request without an Accept header returned 500 "Route [login] not defined".
  - The API ran with `APP_DEBUG=true`, so error responses exposed stack traces. Set `APP_ENV=production` and `APP_DEBUG=false`.
  - On the API server, `php artisan tickets:check-server` reports missing extensions and unwritable folders.
- **SOP / WI documents:** GBTRGHSC-ICTS-02-0001-0000 and 03-0001…0005-0000 were generated from the hospital templates into `docs/sop/`. By user decision `/docs/sop` is git-ignored, so they are kept outside the repository.

## 2026-10-29 — Blank job orders

**Ship with the matching API changes.** The API needs `php artisan db:seed --class=ReferenceDataSeeder --force`, which adds the "Blank" and "Void" statuses and the "Blank JO Printed Date", "Filled In Date" and "Void Date" categories.

- **Print blank JO** (061bc59, e205cf8): IT staff and IT Department Heads only, never Encoders.
  - The ticket-list toolbar button reserves the next ticket number, after a confirm step, and downloads the blank PDF. It is PDF only, ref-guarded so a double click can't burn two numbers, and a "reserved but not downloaded" toast points to Reprint.
  - The printer owns the ticket: it is assigned to them at print time and shows "Printed by" on the row.
- **Blank and Void statuses** (4ebcc5b, 061bc59, 3ab05a1): new pills. Blank is slate with a dashed outline; Void is dark gray. Lists show "—" and "Not filled in yet" for empty fields.
  - Blank row actions: Fill in, Reprint JO, Void, False alarm. Fill in, Void and False alarm are for the owner or a Head; Reprint is for any department staff.
  - No Take, Assign or Complete on Blank or Void rows.
  - Void needs a 5–255 character reason. A Void ticket has no actions, and its pill tooltip and detail banner show the reason.
  - A Head's Reopen of a rejected blank returns it to Blank.
- **Fill in** (dbacc11, 4440616, 64ac4d6): `/tickets/{id}/fill` uses the Create Ticket form, now a shared `TicketForm` with a `mode` prop.
  - The reserved number is shown read-only, plus requester, optional email and the date/time from the paper form. The SLA counts from that time.
  - After saving, the ticket is In-progress with the owner. "Assign to" is Head-only.
- **Consolidation** (60ab3cb, 46ff6af): voided blank JOs count toward Total and get a ninth "Voided" tile; the tiles are now a 3×3 grid. Void rows show "Voided: {reason}". Voids are excluded from Completed, SLA, resolution, overdue, false-alarm rate and satisfaction. Unfilled Blank tickets are not counted.
- **Not yet verified live:** checked with tsc, eslint, Vitest (714 tests) and design review only. Create Ticket was refactored into `TicketForm`, so check it in a browser along with Print, Fill in, Void and Consolidation.

## 2026-10-28 — Encoder role and Consolidation report

**Ship with the matching API changes.** The API needs `composer install` (phpoffice/phpspreadsheet) and `php artisan db:seed --class=ReferenceDataSeeder --force`, which adds the "Encoder" role.

- **Encoder role** (bf1ab63): `isEncoder(user)` / `ENCODER_ROLE_NAME = 'Encoder'` in `lib/auth.ts`.
  - Encoders are read-only on their own department's tickets. Every action predicate returns false for them (Take, Assign, Complete, False alarm, Reopen, Close for requester, Resend), and CommentThread hides add/edit/delete.
  - Job-order download and creating tickets as a requester stay available.
- **Consolidation page** (e1101cc, plus the review-fix commit) at `/reports/consolidated`, for Encoders and Department Heads, own department only.
  - "Consolidation" nav link; everyone else is redirected to `/dashboard`.
  - URL-driven filters (draft, then Apply): date basis (requested/completed), from/to (default: last 30 days), requesting area, status, priority, concern type, staff.
  - 8 KPI tiles, status/priority bars, a paginated preview table (15 per page) and **Export to Excel**. The workbook is generated by the API with native charts and has Summary, Tickets, Staff and Satisfaction sheets.
  - New `components/ui/MultiSelect`, `formatDuration` in `lib/format.ts`, `hooks/useConsolidatedExport`.
- **Status colours** (60e3c39): `STATUS_STYLES[*].solid` gives one source of truth for bar fills. The Excel charts use the same palette.
- **Not yet verified live:** the page was checked with tsc, eslint, Vitest and a code review against the design spec. It has not yet been exercised in a browser against the live API.

## 2026-10-28 — Ticket workflow rules (Assign, False alarm, Complete, Action taken)

**Ship with the matching API changes; the FE and API must deploy together.**

- **Assign** (e8a5b5d): only a Department Head of the handling department sees Assign (`canAssign` in `lib/assign.ts`). Staff keep "Take ticket", which is a self-assign. The API returns 403 to non-heads assigning anyone else.
- **False alarm** (3f1fab2): available on Open, In-progress and Overdue tickets, taken or untaken, for the assignee, the handling department and heads (`canMarkFalseAlarm`). A head's Reopen returns the ticket to Open, untaken.
- **Complete** (3f1fab2): only the member who took the ticket sees Complete (`canCompleteTicket` in `lib/complete.ts`). Heads keep "Close for requester" on Pending Confirmation tickets.
- **Action taken** (0aa4507): the Complete dialog's text is labelled "Action taken" and is what the accomplishment report shows (latest completion only). Comments are plain "Comments" everywhere.
- **Repo rules:** `AGENTS.md` now covers session roles, back-end coordination, graphify-first code exploration, the "Commit and Push" steps and the styling rules (Tailwind, no redesign).

## Deploy notes

- **API URL:** production reads `NEXT_PUBLIC_API_URL` from `.env.production` (`https://backend_ticketing.apps.gbtrghsc.local/api`). `NEXT_PUBLIC_*` values are inlined at build time, so changing it requires a rebuild. If it is missing in production, every API call fails loudly instead of silently falling back.
- **Dev-only settings:** `NEXT_DEV_ALLOWED_ORIGINS` (LAN hosts allowed to load dev resources) and the `localhost:8000` API fallback have no effect in production. See README "LAN / dev setup" and `.env.local.example`. `.env.local` is git-ignored.
- **Process manager:** pm2 runs the app via `ecosystem.config.js` (`npm run start` in `C:\nginx\www\TicketingSystem-Frontend`).
- **A `next build` is required at deploy time.** By user decision, no `next build` was run during this cycle. Verification was `tsc`, `eslint` and Vitest (175 tests), plus live API smoke tests. **The first build on the server is the first full Next compile of these changes**, so check its output before restarting pm2.
- **Backend:** the backend must allow the production frontend origin in `CORS_ALLOWED_ORIGINS`.

## 2026-10-21 — Final live smoke test (admin users, profile, BE fixes)

**Result: 29/29 passed** against `http://localhost:8000/api` with the QA account. Together with the earlier 68/68 run, every frontend endpoint has now been exercised live.

**Backend fixes re-checked:**
- List `priority_sla` is now an int.
- List `priority_counts` and dashboard `priority_stats` include active priorities only.

**Admin users:**
- **Reads:** `GET /admin/users` works with search, status and department filters. Its rows have role, department and designation, and no password. `GET /admin/users/{id}` works, and an unknown id returns a 404 envelope.
- **Create and edit:**
  - Create returns 422 (empty body), 201 (success) and 422 (duplicate email).
  - PATCH works for names, role, department and designation, and for status false/true.
- **Permissions and deactivation:**
  - A non-admin gets 403 on `/admin/*` with "Only Department Heads can manage this.".
  - DELETE deactivates the user and revokes their token (401 afterwards). A deactivated user's login gets 403 with "This account has been deactivated.".
  - Deactivating yourself gets 409 with "You cannot deactivate your own account.".
- **Test data:** the "QA smoke User" account is left deactivated.

**Profile:**
- `PATCH /me` changed the names and then restored them to QA / Admin. An empty body gets 422.
- `PATCH /me/password` returns 422 on `current_password` for a wrong current password, and 422 on `password` listing all four rules. The QA password was **not** changed.

**Not exercised on purpose:**
- **Throttles (429):** these would have locked out the QA account. The frontend's 429 copy is unit-tested.
- **The user's own account (id 1):** untouched.

## 2026-10-21 — Never show raw server/framework errors to users

**Trigger.** A user saw "The GET method is not supported for route api/admin/users. Supported methods: POST." on `/admin/users`. That was a 405, because `GET /admin/users` isn't built yet.

**Fixes:**
- **`lib/api.ts` `getErrorMessage`** (`2dbb5b1`, `70669e3`): users now get friendly copy instead of the raw response for:
  - network errors (status 0);
  - 405, which shows "This feature isn't available yet.";
  - 5xx responses;
  - non-JSON bodies;
  - any message that looks like framework output (route not found, query results, SQLSTATE, class or vendor paths).

  Messages the backend writes for users (401, 403, 404, 409, 422, 429) still pass through.
- **Admin pages** (`c4e951b`, `5ce3ffb`):
  - A 405 now behaves like a 404 and shows "Not available yet", with no Retry.
  - "Add user" stays available, because `POST /admin/users` exists (the `createWorksWithoutList` flag).
  - `lib/adminErrors.ts` delegates to `getErrorMessage`, so there is one set of rules.
- **Last direct `err.message` displays** in AssignModal and LoginForm now go through `getErrorMessage` (`f41cbfe`).
- **User decisions recorded** in DESIGN.md (`436413d`): the auth accent `#D9522E` stays as is (accepted contrast exception), and no `next build` is run.

**Status at `5ce3ffb`** (checked in a clean worktree): tsc 0, lint 0, `npm test` 175/175 passing across 14 files.

## 2026-10-21 — Live API smoke test (logged in)

**Result: 68/68 passed.** Run against `http://localhost:8000/api` (DB `ticketing_api_v2`) with a dev-only QA account (Department Head, IT). Credentials were passed through the environment only and never committed.

**What was covered:**
- **Auth:** login, its 422 envelope, `/me`, logout and token revocation.
- **Lookups:** all lookup endpoints.
- **Ticket lists:** both lists, including the new count arrays, the id filters, search, and 422 on a bad page size or date range.
- **Ticket lifecycle:** create (and its 422), take, complete, and 409 on completing or assigning a completed ticket.
- **Ticket detail:** the detail page and 404, plus comment add, edit and delete.
- **Dashboard.**
- **Admin CRUD:** departments, roles, designations, priorities, concern types and nature of work.

**Test data left in the database:**
- The ticket "QA smoke test – safe to ignore" (10-001-2026) stays, as the user decided.
- The "QA smoke …" admin rows are left deactivated.

**Follow-ups:**
- **List `priority_sla` arrives as a string:** reported to the backend. The frontend now coerces it to a number (`b263891`).
- **Dashboard `priority_stats` includes inactive priorities:** reported to the backend.
- **Not tested yet:** profile (`PATCH /me`, `/me/password`) and the admin users list/edit, which the backend hasn't built yet.

## 2026-10-21 — Phase 3 (polish: keep the look, make it consistent)

**Status at `782179c`** (checked in a clean worktree): tsc 0, lint 0, `npm test` 161/161 passing across 13 files. No `next build`. The full log with shas per area is in `docs/DESIGN.md` → "Polish log".

- **One source for status/priority colours** (`1d2ea9d`, `906eed1`, `02d2a3a`): every caller now reads `STATUS_STYLES` / `PRIORITY_STYLES`, and 16 legacy maps were deleted. `formatDateTime` and `formatDateTimeText` live in `lib/format.ts` (`5d4d2f3`).
- **One form field component:**
  - `components/ui/Field` and `FieldGroup` handle label, hint, error and id/aria wiring (`4f59e58`, `ce4b010`).
  - It is used by AuthField, the profile forms, AdminFormModal and the create-ticket form (`8ea77d9`, `4907e55`, `fba9742`, `d236f1c`).
  - On create, 422 errors (including inactive department, priority, concern or assignee) show inline, or in a banner when no field matches, and focus moves to the first problem (`d177066`).
- **Responsive tickets table:** below md it becomes a card list (`f6a9052`).
- **Icons and tokens:**
  - lucide replaces every emoji and inline SVG, including the timeline (`c5a9e12`).
  - The auth palette is now Tailwind `auth.*` tokens with identical values (`72df7b1`).
- **a11y:** CommentButton names its ticket and comment count and is 40px (`a85bf99`, `a8dfb28`). The built-in "Others" nature-of-work row is locked (`2c7c7e6`).
- **Deliberate visual changes:**
  - The Complex priority is fuchsia everywhere, including the dashboard bar (it was purple).
  - Priority highlight labels are coloured, and an unknown priority falls back to gray instead of fuchsia (`11ed7b5`).
  - The comment form scrolls with the list inside CommentsModal.
  - There are small size and contrast increases.

**Open (non-blocking, see DESIGN.md):**
- **Auth error colour (needs a user decision):** `#D9522E` measures 3.9:1 on white at 12px, below AA. The fix is a darker accent, which is a visible change.
- **Admin tables on phones:** they scroll sideways instead of stacking into cards.
- **Page titles:** only the ticket detail page sets `document.title`.
- **Account menu:** it has no arrow-key navigation.
- **Manual checks not yet run:** a browser pass, a screen reader pass (NVDA/VoiceOver), an axe scan and `next build`.

## 2026-10-21 — Phase 2 (features)

Built to the backend Phase 2 contract (`../TicketingSystem-API/CHANGES.md`, Phase 2 + addenda + "List conventions" + "My profile" + "Validation details"). Work by fe-coder1 (admin, tests), fe-coder2 (lists, detail, profile) and fe-designer (shared UI, a11y reviews and fixes).

**Status at `5379516`** (checked in a clean worktree):
- tsc 0, lint 0, `npm test` 123/123 passing across 10 files.
- No `next build`.

**Live API status:**
- Unauthenticated checks against the live API passed: the 401 envelope, CORS for localhost:3000 and 192.168.117.86:3000, and the login 422.
- The logged-in smoke test of lists, detail, profile and admin is still pending. It needs the user, and for admin the backend's admin Gate.

### (a) Ticket lists with search & filters
- **One shared list (`f142dff`):** `components/tickets/TicketListPage.tsx` drives both `/tickets` and `/my-tickets`.
- **Everything in the URL (`hooks/useTicketListParams`):** keyword, status, priority, date range, page size, sort, direction and page are all URL parameters. Back and forward restore them.
- **Filter params and counts (`lib/ticketList.ts`):** requests send `status_id`/`priority_id`. The count normalizers accept both the old Record shape and the new `[{id,label,count}]` arrays.
- **Dashboard links:** dashboard cards link to `/tickets?status=…` and `/tickets?priority=…`. The list resolves those labels to ids.
- **"Take ticket" wired:** it self-assigns the ticket, with a pending state.
- **Loading and empty states:**
  - The table stays mounted during a refetch, so focus is kept.
  - With no tickets the page shows "No tickets yet" with a Create link; filters with no results show "No matches" with a Clear button.
  - A mobile card layout followed in Phase 3 (`f6a9052`).

### (b) Ticket detail — `app/tickets/[id]`
- **What the page shows (`d6714b3`):** status, priority and SLA ("No SLA" when it's 0), Overdue from `is_overdue`, `due_at`, IT or Engineering details, requester and assignee, the TimelineStepper and the actions (Take/Assign/Complete).
- **Shared comments:** `components/comments/CommentThread` handles add, author edit, and delete by the author or an admin. `CommentsModal` reuses it.
- **Errors:** a 404 shows "Ticket not found" and a 403 "You don't have access to this ticket", both as EmptyState, not an error with Retry (`897f1af`).
- **Tab title:** `document.title` is set to "Ticket <number>".

### (c) Admin pages (Department Head only)
- **One shared page:** a generic `components/admin/AdminResourcePage`, driven by the `lib/adminResources.ts` config (`c33b9ed`, `caa3ad4`). It covers users, roles, departments, designations, priorities+SLA, concern types and nature of work.
- **Lists:** search, Active/Inactive/All, a department filter and page, all in the URL. Department dropdowns use `/lookups/departments`.
- **Create and edit:** forms open in `ui/Modal`, with 422 errors shown per field and focus moved to the first invalid field.
- **Deactivate and Reactivate:** shown in a ConfirmModal, with any 409 message shown inside it. The "Department Head" role is locked, and you can't deactivate yourself.
- **Server/client boundary fix:** RSC boundary fix `4989484`.
- **Unavailable sections (`5379516`):** a 404 shows "Not available yet" and a 403 "You don't have access", neither with Retry, and both hide the controls. A 403 never logs the user out.

### My profile (`72ea29b`, `8271315`)
- **Name and account details:** edit your name with `PATCH /me`, which refreshes the stored user so the NavBar updates. Email, role, department and designation are shown read-only.
- **Change password:** `PATCH /me/password` validates the current password on the field, shows the four rules as a live checklist, has show/hide toggles, and includes a hidden username field for password managers.
- **Navigation:** reached from the NavBar user menu.

### Quality, a11y & security
- **Tests:** Vitest 3.2.7 and jsdom 29.1.1, pinned exactly (`daccb98`), with 123 tests:
  - `api`: error envelope, 401, non-JSON bodies, base URL.
  - `ticketList`, `adminList`, `admin` and `adminResources`.
  - `auth`: `isAdmin` by name, corrupt-safe `getUser`.
  - `format` and `profile`.
  - Admin page props are serializable.
  - LoginForm's pre-hydration HTML is safe.
- **a11y:** fixes from fe-designer's reviews, all applied:
  - field labels and errors linked to their inputs;
  - `role=alert` on errors;
  - keyboard-operable table expand, FilterPills listbox and NavBar menus;
  - accessible Pagination;
  - `aria-disabled` locks with reasons;
  - a skip link with one `<main id="main">` per page.
- **Empty-database states:** no NaN, clear empty-state copy, and the dashboard says "No tickets for <Month> yet".
- **Security:** see the 2026-10-21 credential-in-URL entry below.

### Open
- **Live smoke test:** run it with the user's account. For `/admin/*`, wait until be-apicoder registers the admin Gate.
- **Phase 3 polish (in progress):**
  - auth theme tokens, the lucide swap and `ui/Field` (fe-designer);
  - the mobile card layout is done (`f6a9052`);
  - still to do: `styles.ts` legacy-map consolidation and CommentButton sizing and labels.

## 2026-10-21 — Fix: admin pages crashed (functions passed across the RSC boundary)

**Symptom.** Every `/admin/<resource>` page threw "Functions cannot be passed directly to Client Components…".

**Cause.** The `app/admin/*/page.tsx` Server Components passed the `lib/adminResources.ts` config object as a prop to the client `AdminResourcePage`. That object holds functions (`options.endpoint`, `columns[].value`, `rowTitle`, `lock`), which cannot be serialized across the server/client boundary.

**Fix (`4989484`):**
- **Pass a key, not the config:** the pages now pass only a string key (`<AdminResourcePage resource="designations" />`, typed `AdminResourceKey`), and the client component looks up the config itself. The other server pages pass only primitive props.
- **Graceful failures:** the backend `/admin/*` endpoints don't exist yet, so a failing list now shows ErrorState "Couldn't load …" with Retry (a 404 explains that the endpoint isn't available yet), and a 401 still redirects to `/`. Failing filter-option loads show an inline note instead of failing silently.
- **Regression tests:** `components/admin/adminPages.test.tsx` (9 tests) checks that every admin page passes `structuredClone`-able props.

**Status at `4989484`** (checked in a clean worktree): tsc 0, lint 0, `npm test` 21/21 passing. No dev-server restart is needed; a hard refresh clears a stale error overlay.

## 2026-10-21 — Security fix: credentials in the URL on LAN login

**Symptom.** Logging in from `http://192.168.117.86:3000` reloaded the page as `/?email=…&password=…`, so the credentials ended up in the address bar and browser history, and the user was not logged in.

**Cause (confirmed).** Next 16 dev blocks cross-origin requests to its dev resources unless the origin is listed in `allowedDevOrigins`. The dev log showed `Blocked cross-origin request to Next.js dev resource /_next/webpack-hmr from "192.168.117.86"`. Only the ngrok host was allowed, so the client JS never hydrated, and the login `<form>` (no `method`, so it defaulted to GET) submitted natively.

**Fix:**
- **`10268bf`:** every password form never submits natively with credentials in the URL. This covers LoginForm, AdminFormModal (user create/edit) and the profile name and password forms:
  - each `<form>` uses `method="post"` and keeps `preventDefault`;
  - the submit button stays disabled until hydrated (`hooks/useHydrated.ts`, built on `useSyncExternalStore`);
  - the login and profile inputs have no `name` attributes, and `autoComplete` is kept.
- **`f5619c2`:**
  - `allowedDevOrigins` is now env-driven through `NEXT_DEV_ALLOWED_ORIGINS` (comma-separated), merged with the ngrok host.
  - The dev API fallback is now `http://localhost:8000/api`, with a one-time console warning when `NEXT_PUBLIC_API_URL` is unset. Production still fails loudly.
  - Added `.env.local.example`. `.env.local` stays git-ignored.
- **`da9481e`:** README sections "LAN / dev setup" and "Tests".
- **`f31abf4`:** Vitest regression tests: `lib/api.test.ts` (9 tests) and `components/auth/LoginForm.test.tsx` (3 tests). They assert that the pre-hydration HTML has `method="post"`, a disabled submit and no credential `name`s, and that `isApiError` exists at runtime.

**Status at `f31abf4`** (checked in a clean worktree): tsc 0, lint 0, `npm test` 12/12 passing.

**LAN dev setup:**
1. Copy `.env.local.example` to `.env.local` and set:
   ```
   NEXT_PUBLIC_API_URL=http://192.168.117.86:8000/api
   NEXT_DEV_ALLOWED_ORIGINS=192.168.117.86
   ```
2. Start the API with `php artisan serve --host=0.0.0.0 --port=8000`, and allow TCP 8000 in Windows Firewall.
3. Restart `npm run dev`.

Do not use the Laragon host `TicketingSystem-API.gbtrghsc.dev`. It serves a different, older copy of the API.

## 2026-10-20 — Phase 1 (stabilize)

Built to the backend Phase 1 contract (`../TicketingSystem-API/CHANGES.md`, BE commit 3ad3391). Work by fe-coder1 (auth, lint, modals), fe-coder2 (API layer, types, pages) and fe-designer (shared UI, a11y).

**Status at `78bbeb0`** (checked in a clean worktree):
- `npx tsc --noEmit` passes.
- `npm run lint` reports 0 problems, down from 37.
- `next build` was not run, per the deploy rule.
- Nothing has been run against the live backend yet, because the backend Phase 1 work is still being deployed.

### Auth & routing
- **Login redirects:** the broken `/auth/login` redirects are gone. Protected pages now use `useAuthGuard()`, built on `useSyncExternalStore`, with `useUser()` for a hydration-safe user read. Logged-out users go to `/` (`93d0ce7`, `aeb2829`, `b027b24`).
- **`lib/auth.ts`:** one `getToken`, a `getUser` that survives corrupt data, `fetchMe()` (`GET /me` refreshes the stored user and role once per page load), `logout()` (`POST /logout`, then clears storage), and `isAdmin` (role name "Department Head"). `register()` was removed (`0cc1d57`, `d99aa75`).
- **Login page:** `/` is login only; public sign-up is gone. LoginForm shows friendly messages for 429 (throttled) and 403 (deactivated account).
- **`user.id===1` checks removed:**
  - The NavBar shows an "Admin" link to Department Heads only.
  - "Create Ticket" is visible to all logged-in users.
  - "Take ticket", Assign and Complete are gated on the ticket's handling department (`606be06`).

### API layer
- **`lib/api.ts` (`28aae33`, `78bbeb0`):**
  - A typed `ApiError {status, message, errors?}`, thrown on non-2xx responses and on `{success:false}`.
  - Non-JSON bodies are read safely.
  - A 401 clears the token and redirects to `/`.
  - Every request accepts an AbortSignal.
  - Production fails loudly when `NEXT_PUBLIC_API_URL` is missing, and the ngrok header is sent in dev only.
  - The report filename comes from `Content-Disposition`, with a generic fallback.
  - `getErrorMessage` gives friendly text for 403, 409 and 429.
- **Types aligned with the backend:** `designation_id` is a number, `status` fields are booleans, activity `user` is `string|null`, and rows carry `department_id`. The legacy Ticket types were removed.
- **One shared list fetcher** now serves both department tickets and my tickets. `takeTicket()` assigns the ticket to the current user through `POST /tickets/{id}/assign`.
- **Lookups from the API:** `lib/lookups.ts` (`/priority`, `/lookups/concern-types`, `/lookups/nature-of-work`) and `getEmployees(departmentId)`. The hard-coded priority and SLA values are gone from the create page.

### Pages
- **Dashboard:** `CardSkeleton` while loading, an `ErrorState` with Retry instead of fake zeros, an abort guard, and a default month in local time.
- **Tickets and My Tickets:**
  - An abort and race guard on the debounced search.
  - `ErrorState` with Retry, and server error messages in toasts.
  - The My Tickets heading is fixed.
- **Create ticket (`299b9fe`):**
  - Priorities, employees and concern types are loaded from the API.
  - 422 errors appear next to each field (`aria-invalid`).
  - The false "created" toast is gone.
  - Lookups show skeletons while loading and a Retry on failure.

### Shared UI & a11y
- **`components/ui` (`5425364`):**
  - `Modal`: dialog role, focus trap and restore, Escape, scroll lock, and a bottom sheet on mobile.
  - `Skeleton`, `TableSkeleton` and `CardSkeleton`.
  - `EmptyState`, `ErrorState` and `Avatar`.
  - Button and input class constants in `lib/styles.ts`.
- **Modals on the shared shell:** Comments, Assign, Accomplishment and Confirm now use `Modal` (`125a101`, `c1aca12`). A 403 on comment edit shows a clear message.
- **Toast (`f60861a`):** an aria-live region, a dismiss button, pause on hover, a responsive width, and lucide icons.
- **TimelineStepper (`8932d9f`):** the invalid `w-25` is fixed, steps stack on mobile, and contrast is improved.
- **`docs/DESIGN.md`:** design tokens, patterns and page specs (`312f08b`), plus the Phase 3 polish list (`3f67e2f`).

### Open items carried into Phase 2
- The "Take ticket" UI is built, but the pages don't pass `onTake` to the table yet. fe-coder2 is wiring it in the shared list.
- The `/admin` link returns 404 until the Phase 2 admin pages land.

## 2026-10-20 — Baseline health scan

Read-only audit; no code changed. Audited by fe-coder1 (lint/hooks/auth), fe-coder2 (API layer and backend contract) and fe-designer (design/a11y/UX), compiled by fe-orchestrator.

### Versions & status
- Next.js 16.2.10, React 19.2.4, TypeScript 5, Tailwind 3.4, lucide-react. Deployed via pm2 (`ecosystem.config.js`).
- `.env.production`: `NEXT_PUBLIC_API_URL=https://backend_ticketing.apps.gbtrghsc.local/api`
- `npx tsc --noEmit`: passes.
- `npm run lint`: 37 problems (18 errors, 19 warnings):
  - `react-hooks/set-state-in-effect` ×13 (E)
  - `react-hooks/immutability` ×5 (E)
  - `react-hooks/exhaustive-deps` ×4 (W)
  - `no-unused-vars` ×14 (W)
  - unused eslint-disable ×1 (W)

### Critical
- **Logged-out redirect goes to a 404.** Protected pages call `router.push('/auth/login')` but no `app/auth/` exists; login lives at `/`. Affected: `app/dashboard/page.tsx:30`, `app/tickets/page.tsx:43`, `app/my-tickets/page.tsx:51`, `app/tickets/create/page.tsx:102`.
- **Create ticket always reports success.** The backend returns validation failures as HTTP 200 `{success:false, errors}` (`TicketingController.php:125-131`). `lib/api.ts:22-24` only throws on `!res.ok`, and `create/page.tsx:148-160` ignores the result, so it toasts "created" and redirects even when the ticket was rejected. Login and register follow the same pattern (`AuthController.php:36,56`; `lib/auth.ts:34`).
- **Backend security (backend team):**
  - `POST /register` is public and trusts the client's `role_id`/`department_id` (`AuthController.php:26-27`), so anyone can self-register with any role.
  - `GET /getTicketRequests` is public and filters by a client-supplied `requestorId`, which is an IDOR (`TicketingController.php:521`).
  - `/designations`, `/saveTicketIT` and `/saveTicketEngineering` are also outside `auth:sanctum` (`routes/api.php:12-25`).

### High
- **No 401 handling:** `lib/api.ts:22-23`. An expired or revoked token leaves broken pages, and the stale token stays in localStorage.
- **Route protection is client-only:** each page has its own `mounted`/`checked` effect, and there is no `proxy.ts` (Next 16 renamed middleware to proxy). The token lives in localStorage (`lib/auth.ts:4`), so the server cannot gate pages, and it is exposed to XSS.
- **Logout is local only:** `components/NavBar.tsx:29-32` never calls the server, so the token stays valid there.
- **Role gating by hard-coded user id 1:** `NavBar.tsx:27` and `ActionCell.tsx:14-26`. `/tickets/create` itself is unguarded.
- **Error contract is inconsistent:** 422 `{message,errors}`, 200 `{success:false}`, 401, and a 200 with only `{message}` (`CommentController.php:57-61`). The frontend has no `ApiError` type and shows generic strings. `updateTicketComment` returns `undefined` in that last case (`lib/tickets.ts:70-77`).
- **Priorities are hard-coded in the frontend:** ids 1-4 and SLA values (`create/page.tsx:43-48`), and `PRIORITY_STYLES` is keyed by label. The backend has per-department priorities with level and SLA, and `GET /priority?department_id` is unused.
- **Dashboard priority filter does nothing:** the backend has that filter commented out (`TicketingController.php:640,651`). The month default uses the UTC month (`dashboard/page.tsx:15`).
- **"Overdue" is only set by a state-changing `GET /overdueTickets`,** which nothing calls (`TicketingController.php:253-268`). Overdue counts are stale unless a cron job exists.
- **Assignee list mismatch:** `GET /employees` returns the caller's department, while create hard-codes `service_department=1` (`create/page.tsx:16,149`).
- **Backend assign/complete bugs:** each reassign adds another activity row, and complete uses the oldest assignee and can null-deref into a 500 (`TicketingController.php:585-611`).
- **Inaccessible modals:** none of them has role="dialog", aria-modal, a focus trap or focus restore, and only AccomplishmentModal closes on Escape. Affected: `ConfirmModal.tsx:44`, `AssignModal.tsx:78`, `CommentsModal.tsx:119`.
- **Unlabelled controls:**
  - Icon-only buttons (NavBar avatar/hamburger, CommentButton, CommentsModal ✕) have no labels.
  - The expandable table row is mouse-only (`TicketsTable.tsx:106-117`).
  - Form labels are not tied to their fields (`create/page.tsx:60-73,196,229`; `AuthField.tsx:26-37`).
  - Radio cards nest an `<input>` inside a `<button>` (`create/page.tsx:343-366`).
- **Mobile layout breaks:**
  - The 10-column `min-w-[900px]` table scrolls sideways with its actions off-screen (`TicketsTable.tsx:40`).
  - `TimelineStepper.tsx:30` uses `w-25`, which is not a Tailwind 3.4 class, so it overflows.
- **Duplicated style maps:** `lib/styles.ts` keeps legacy maps (`:6-75`) next to `STATUS_STYLES`/`PRIORITY_STYLES` (`:105/:152`), and they disagree (Complex is purple in one, fuchsia in the other).
- **Copy-pasted ticket pages:** `tickets/page.tsx` and `my-tickets/page.tsx` are about 95% the same, and my-tickets is mis-titled "Department Tickets" (`:163-165`).
- **Loading and errors:** loading is plain text with no skeletons, errors have no retry, and the modals swallow fetch errors (`AssignModal.tsx:53-55`, `CommentsModal.tsx:46-48`).

### Medium
- **Hydration risk:** `getUser()` is read during render (`CommentsModal.tsx:24`, `ActionCell.tsx:14`).
- **`getUser()` crashes on corrupt data:** it calls `JSON.parse` without try/catch (`lib/auth.ts:20-22`).
- **Duplicated helpers:** `getToken` exists in both `lib/api.ts:3` and `lib/auth.ts:9`, and `lib/tickets.ts:97-110` re-reads the user by hand.
- **Non-JSON responses crash parsing:** `res.json()` runs before the ok check, so a 502 or 204 throws `SyntaxError` (`lib/api.ts:22-23`).
- **Out-of-order results:** there is no abort or race guard on the debounced ticket and dashboard fetches (`tickets/page.tsx:59-90`, `my-tickets/page.tsx:67-98`, `dashboard/page.tsx:35-52`).
- **Dashboard hides failures:** after an error it shows `0`s that look like real data (`dashboard/page.tsx:81-94`).
- **Type drift in `types/index.ts`:**
  - Legacy `Ticket`/`TicketStatus`/`Priority` interfaces match nothing the backend returns.
  - `DepartmentTicket` lacks `priority_sla` and `type_of_tech_support`.
  - `User.designation_id` is typed as a string but RegisterForm uses a number.
  - Concern type is free text in the backend but a fixed union in the frontend.
- **Inconsistent styling:**
  - Three different input focus styles, and several inputs use `outline-none` with no visible focus.
  - Buttons are re-declared inline, and the modal shell is duplicated 4 times.
  - The avatar is duplicated 4 times, and the auth palette is hard-coded hex.
- **Contrast:** `text-gray-400` and `gray-300` are used for real content.
- **Accessibility:** the Toast has no live region, dropdowns lack aria-expanded and Escape, and the password toggle has `tabIndex=-1`.
- **Mobile:**
  - Pagination doesn't wrap.
  - `AssignModal` has a fixed `h-[600px]`.
  - The tickets pages use `px-6` while the dashboard uses `px-4 sm:px-6`.
- **Missing states:** empty results don't tell "no tickets" apart from "no matches", and the create form has no field-level validation messages.
- **Unused props:** DashboardFilters `priorityFilter/onPriorityChange` and StatCard `color` are dead, which suggests that functionality was dropped.

### Low
- **API URL fallback:** a missing `NEXT_PUBLIC_API_URL` silently falls back to `http://ticketing-api.test/api` (`lib/api.ts:1`), a dev host over http.
- **ngrok header in production:** `ngrok-skip-browser-warning` is sent on every request and forces a CORS preflight (`lib/api.ts:18,41`).
- **`next.config.ts`:** mixes CommonJS with imports, has `reactStrictMode:false`, and hard-codes an ngrok host in `allowedDevOrigins`.
- **Misnamed file:** `lib/departmentTickets.ts` only holds types.
- **Emoji icons:** they render differently per OS even though lucide-react is installed, and one inline SVG is copy-pasted 3 times.
- **Backend inconsistencies:**
  - Some GETs return 201, and `/priority` returns a bare array.
  - The comment update returns the full user record.
  - Search covers only `ticket_number` and `name_of_area`.
- **Login flash:** the login page renders blank until hydration (`app/page.tsx:20`).

### Current design (keep and polish, no redesign)
- **Tokens:** stock Tailwind. `theme.extend` is empty, and `globals.css` sets only the system font, a `#f5f5f5` background and `#1a1a1a` text.
- **App palette:** gray neutrals with blue-600 as primary. Cards are `bg-white rounded-xl border-gray-200`, modals `rounded-2xl` on a `bg-black/40` backdrop, and pages use `max-w-7xl` with `bg-gray-50`.
- **Auth palette:** teal and ink hex values with an orange accent and serif headings.
- **Status colours** (`STATUS_STYLES`): Open is blue, In-progress amber, Completed green, Overdue red.
- **Priority colours** (`PRIORITY_STYLES`): each priority has text, pill, badge, solid and highlight variants.
- **Patterns:**
  - Rounded-full status badges and filter pills, with `ring-2 ring-offset-1` marking the selected pill.
  - Tables with a gray-50 thead, then Pagination.
  - A global `toast()`.
  - Red-50 error banners.
  - The `tickets/create` form as the reference form.

### Missing backend endpoints (needed for Phase 2)
- Ticket by id (`GET /tickets/{id}`).
- CRUD for users/roles, departments, priorities+SLA, and concern types (only a priority list and an employee list exist).
- Comment delete, `per_page`/sort, a date-range filter, role checks, and logout/me.

### Planned
User decisions (relayed by master-orchestrator, 2026-10-20):
- Registration is admin-only. `/` becomes login only, and user creation moves to the admin pages, reusing the RegisterForm fields.
- Admin gating uses the role from `GET /me`, replacing the `user.id===1` check.
- Requestor routes are unchanged; the frontend doesn't use them.
- Any employee of the handling department may take any ticket. Add a "Take ticket" (self-assign) action next to assign-to-employee; assigning is not limited to Heads.
- The backend returns real 4xx errors `{success:false, message, errors?}` (422/403/404/401). The frontend builds one `ApiError` handler around that.
- Tokens expire after 7 days. A global 401 handler clears the token and redirects to `/`.

Contract confirmations from the backend:
- Activity `user` is `string | null`.
- `User.status` is a boolean, and `designation_id` is a number.
- Password is hidden in user payloads.
- Comment responses include `user {id, first_name, last_name}`.
- CORS exposes `Content-Disposition`, so the frontend's filename fallback can be removed.

Phases:
- **Phase 1 (stabilize):**
  - **Auth (fe-coder1):**
    - Fix the `/auth/login` redirects.
    - Add `useUser`/`useAuthGuard` hooks built on `useSyncExternalStore`.
    - Fix all lint errors and warnings.
    - Read the user in a hydration-safe way.
    - Use `GET /me` for the role, and gate the NavBar and pages on it.
    - Call `POST /logout`.
    - Make `/` login only.
  - **API layer (fe-coder2):**
    - Rework `request()` around a typed `ApiError` (422 errors, 401 → clear token and redirect), and handle non-JSON bodies safely.
    - Check that `NEXT_PUBLIC_API_URL` is set, and send the ngrok header in dev only.
    - Add abort and race guards to fetches.
    - Align types with the backend.
    - Load priorities and SLA from `/priority`, employees from `/employees?department_id`, and concern types and nature of work from `/lookups/*`.
    - Read the report filename from `Content-Disposition`.
    - Add the "Take ticket" action.
    - Stop sending the dashboard `priority` param (unless the backend implements it), and compute the default month in local time.
  - **Quick wins (fe-designer):** fix `TimelineStepper` `w-25`, correct the my-tickets title, show a dashboard error state instead of zeros, and turn the polish checklist into specs.
- **Phase 2 (features):** built against the backend's CHANGES.md "API contract".
  - A shared ticket list page with URL-synced filters (keyword, status, priority, date range, per_page, sort).
  - A ticket detail page at `app/tickets/[id]`, including comment delete.
  - Admin CRUD for users/roles (including user creation), departments, priorities+SLA, and concern types, shown in the NavBar only to admins.
  - fe-designer delivers the shared `<Modal>`, button/input constants and skeleton/empty/error states first.
- **Phase 3 (polish):**
  - Consolidate `styles.ts`.
  - Responsive table cards.
  - lucide icons.
  - Contrast and focus fixes.
  - Auth palette as theme tokens.
