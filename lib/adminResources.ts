import { AdminRow, buildQuery } from '@/lib/admin'
import { ADMIN_ROLE_KEY, hasRoleKey, type AuthUser } from '@/lib/auth'

// Declarative config for the admin CRUD pages: one entry per resource, rendered
// by <AdminResourcePage>. Endpoints and fields follow the BE contract
// (Phase 2, section (c)).

// Where a <select> gets its options. `endpoint` receives the current form
// values so dependent selects can scope themselves (return null until ready).
export interface OptionsSource {
  endpoint: (values: Record<string, string>) => string | null
  resultKey: string
  valueKey: string
  labelKey: string
}

export interface AdminField {
  name: string
  label: string
  type: 'text' | 'email' | 'password' | 'number' | 'select'
  required?: boolean
  /** Only required (and only sent) when creating; optional on edit when blank. */
  requiredOnCreateOnly?: boolean
  help?: string
  min?: number
  options?: OptionsSource
  /** Changing this parent field clears this one (e.g. department → designation). */
  dependsOn?: string
}

export interface AdminFilter {
  param: string
  label: string
  allLabel: string
  options: OptionsSource
}

export interface RowContext {
  /** department id → name, loaded when `needsDepartments` is set. */
  departments: Record<number, string>
}

export interface AdminColumn {
  header: string
  value: (row: AdminRow, ctx: RowContext) => string
}

/** An extra per-row button that PATCHes `body` onto the row (e.g. "Set as default"). */
export interface RowAction {
  key: string
  label: string
  /** Shown while the request is in flight. */
  busyLabel: string
  visible: (row: AdminRow) => boolean
  body: Record<string, unknown>
  success: (title: string) => string
}

export interface RowLock {
  /** Reason the row can't be edited; disables the Edit button. */
  edit?: string
  /** Reason the row can't be deactivated; disables the Deactivate button. */
  deactivate?: string
}

// Server pages hand a client component only this string key: the config below
// holds functions, which can't cross the server → client boundary.
export const ADMIN_RESOURCE_KEYS = [
  'users',
  'roles',
  'departments',
  'designations',
  'priorities',
  'concern-types',
  'nature-of-work',
  'report-signatories',
  'form-codes',
] as const
export type AdminResourceKey = (typeof ADMIN_RESOURCE_KEYS)[number]

export interface AdminResource {
  slug: AdminResourceKey
  title: string
  singular: string
  description: string
  endpoint: string
  /** POST target when it differs from `endpoint` (designations). */
  createEndpoint?: string
  /** Key under `result` that holds the paginator. */
  listKey: string
  searchPlaceholder: string
  columns: AdminColumn[]
  fields: AdminField[]
  filters?: AdminFilter[]
  needsDepartments?: boolean
  /**
   * Creating works even when the list route is missing (404/405). The page then
   * keeps its Add button in the "Not available yet" state. Only users today:
   * POST /admin/users shipped before GET /admin/users.
   */
  createWorksWithoutList?: boolean
  /**
   * The rows are fixed (seeded by the API): no Add, no status filter or column,
   * no Deactivate / Reactivate. Only Edit. Form codes today.
   */
  editOnly?: boolean
  rowTitle: (row: AdminRow) => string
  deactivateNote?: string
  lock?: (row: AdminRow, me: AuthUser | null) => RowLock | null
  rowActions?: RowAction[]
}

export const OTHERS_NATURE_OF_WORK = 'Others'

export const SET_ANOTHER_DEFAULT_FIRST = 'Set another signatory as default first.'

const str = (v: unknown) => (v == null ? '' : String(v))

const departmentOptions: OptionsSource = {
  // Active departments only, available to any authenticated user.
  endpoint: () => '/lookups/departments',
  resultKey: 'departments',
  valueKey: 'id',
  labelKey: 'name',
}

const departmentFilter: AdminFilter = {
  param: 'department_id',
  label: 'Department',
  allLabel: 'All departments',
  options: departmentOptions,
}

const departmentField: AdminField = {
  name: 'department_id',
  label: 'Department',
  type: 'select',
  required: true,
  options: departmentOptions,
}

const nested = (row: AdminRow, key: string) => str((row[key] as { name?: unknown } | undefined)?.name)

export const ADMIN_RESOURCES: AdminResource[] = [
  {
    slug: 'users',
    createWorksWithoutList: true,
    title: 'Users',
    singular: 'user',
    description: 'Create accounts and manage who can sign in.',
    endpoint: '/admin/users',
    listKey: 'users',
    searchPlaceholder: 'Name or email',
    columns: [
      { header: 'Name', value: r => `${str(r.first_name)} ${str(r.last_name)}`.trim() },
      { header: 'Email', value: r => str(r.email) },
      { header: 'Department', value: r => nested(r, 'department') },
      { header: 'Designation', value: r => nested(r, 'designation') },
      { header: 'Role', value: r => nested(r, 'role') },
    ],
    fields: [
      { name: 'first_name', label: 'First name', type: 'text', required: true },
      { name: 'last_name', label: 'Last name', type: 'text', required: true },
      { name: 'email', label: 'Email', type: 'email', required: true },
      {
        name: 'password',
        label: 'Password',
        type: 'password',
        requiredOnCreateOnly: true,
        min: 8,
        help: 'At least 8 characters. Leave blank when editing to keep the current password.',
      },
      departmentField,
      {
        name: 'designation_id',
        label: 'Designation',
        type: 'select',
        required: true,
        dependsOn: 'department_id',
        options: {
          endpoint: v =>
            v.department_id
              ? `/admin/designations${buildQuery({ department_id: v.department_id, status: 'active', per_page: 100 })}`
              : null,
          resultKey: 'designations',
          valueKey: 'id',
          labelKey: 'designation',
        },
      },
      {
        name: 'role_id',
        label: 'Role',
        type: 'select',
        required: true,
        options: { endpoint: () => '/roles', resultKey: 'roles', valueKey: 'id', labelKey: 'name' },
      },
    ],
    rowTitle: r => `${str(r.first_name)} ${str(r.last_name)}`.trim(),
    deactivateNote:
      'They will be signed out everywhere (their sessions are revoked) and cannot log in until reactivated.',
    lock: (row, me) =>
      me && row.id === me.id ? { deactivate: "You can't deactivate your own account." } : null,
  },
  {
    slug: 'roles',
    title: 'Roles',
    singular: 'role',
    description: 'Roles decide what a user can do. Section Head is the admin role.',
    endpoint: '/admin/roles',
    listKey: 'roles',
    searchPlaceholder: 'Role name',
    columns: [{ header: 'Name', value: r => str(r.name) }],
    fields: [{ name: 'name', label: 'Name', type: 'text', required: true }],
    rowTitle: r => str(r.name),
    deactivateNote: 'Roles that active users still hold cannot be deactivated.',
    // The admin role is protected by its key, whatever its display name.
    lock: row =>
      hasRoleKey({ name: str(row.name), key: row.key as string | null | undefined }, ADMIN_ROLE_KEY)
        ? {
            edit: 'The Section Head role is built in and cannot be renamed.',
            deactivate: 'The Section Head role is built in and cannot be deactivated.',
          }
        : null,
  },
  {
    slug: 'departments',
    title: 'Departments',
    singular: 'department',
    description: 'Departments that handle tickets.',
    endpoint: '/admin/departments',
    listKey: 'departments',
    searchPlaceholder: 'Department name',
    columns: [{ header: 'Name', value: r => str(r.name) }],
    fields: [{ name: 'name', label: 'Name', type: 'text', required: true }],
    rowTitle: r => str(r.name),
    deactivateNote: 'Existing tickets keep their department; it just stops appearing in lookups.',
  },
  {
    slug: 'designations',
    title: 'Designations',
    singular: 'designation',
    description: 'Job titles, scoped per department.',
    endpoint: '/admin/designations',
    // Creating stays on the public-contract route.
    createEndpoint: '/designations',
    listKey: 'designations',
    searchPlaceholder: 'Designation',
    needsDepartments: true,
    filters: [departmentFilter],
    columns: [
      { header: 'Designation', value: r => str(r.designation) },
      { header: 'Department', value: (r, ctx) => ctx.departments[Number(r.department_id)] ?? '' },
    ],
    fields: [departmentField, { name: 'designation', label: 'Designation', type: 'text', required: true }],
    rowTitle: r => str(r.designation),
  },
  {
    slug: 'priorities',
    title: 'Priorities',
    singular: 'priority',
    description: 'Priority levels and their SLA per department.',
    endpoint: '/admin/priorities',
    listKey: 'priorities',
    searchPlaceholder: 'Priority level',
    needsDepartments: true,
    filters: [departmentFilter],
    columns: [
      { header: 'Level', value: r => str(r.level) },
      { header: 'SLA (days)', value: r => str(r.sla_days) },
      { header: 'Department', value: (r, ctx) => ctx.departments[Number(r.department_id)] ?? '' },
    ],
    fields: [
      departmentField,
      { name: 'level', label: 'Level', type: 'text', required: true },
      { name: 'sla_days', label: 'SLA (days)', type: 'number', required: true, min: 0 },
    ],
    rowTitle: r => str(r.level),
  },
  {
    slug: 'concern-types',
    title: 'Concern types',
    singular: 'concern type',
    description: 'Types of concern users can pick when raising an IT ticket.',
    endpoint: '/admin/concern-types',
    listKey: 'concern_types',
    searchPlaceholder: 'Label',
    columns: [{ header: 'Label', value: r => str(r.label) }],
    fields: [{ name: 'label', label: 'Label', type: 'text', required: true }],
    rowTitle: r => str(r.label),
  },
  {
    slug: 'nature-of-work',
    title: 'Nature of work',
    singular: 'nature of work',
    description: 'Kinds of work users can pick when raising an Engineering ticket.',
    endpoint: '/admin/nature-of-work',
    listKey: 'nature_of_work',
    searchPlaceholder: 'Label',
    columns: [{ header: 'Label', value: r => str(r.label) }],
    fields: [{ name: 'label', label: 'Label', type: 'text', required: true }],
    rowTitle: r => str(r.label),
    // The catch-all option tickets fall back to; the API answers 409 for it.
    lock: row =>
      row.label === OTHERS_NATURE_OF_WORK
        ? {
            edit: 'The "Others" option is built in and cannot be renamed.',
            deactivate: 'The "Others" option is built in and cannot be deactivated.',
          }
        : null,
  },
  {
    slug: 'report-signatories',
    title: 'Report signatories',
    singular: 'signatory',
    description: 'Who signs the “Approved by” block of the accomplishment report.',
    endpoint: '/admin/report-signatories',
    listKey: 'signatories',
    searchPlaceholder: 'Name or title',
    columns: [
      { header: 'Name', value: r => str(r.name) },
      { header: 'Title', value: r => str(r.title) },
      { header: 'Default', value: r => (r.is_default === true ? 'Default' : '') },
    ],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'title', label: 'Title', type: 'text', required: true },
    ],
    rowTitle: r => str(r.name),
    deactivateNote: 'Reports can still be downloaded; they just stop offering this person.',
    // The API answers 422 for the default, but there is no point offering the click.
    lock: row =>
      row.is_default === true && row.status !== false
        ? { deactivate: SET_ANOTHER_DEFAULT_FIRST }
        : null,
    rowActions: [
      {
        key: 'set-default',
        label: 'Set as default',
        busyLabel: 'Setting…',
        visible: row => row.status !== false && row.is_default !== true,
        body: { is_default: true },
        success: title => `${title} is now the default signatory`,
      },
    ],
  },
  {
    // The ISO form code box printed on system-generated forms (the Job Order today).
    // The API seeds the rows and draws these values onto the printout at download time.
    slug: 'form-codes',
    title: 'Form codes',
    singular: 'form code',
    description: 'The document code and effectivity date printed on the Job Order forms.',
    endpoint: '/admin/form-codes',
    listKey: 'form_codes',
    searchPlaceholder: 'Form name',
    columns: [
      { header: 'Form', value: r => str(r.name) },
      { header: 'Document code', value: r => str(r.document_code) },
      { header: 'Effectivity date', value: r => str(r.effectivity_date) },
    ],
    fields: [
      {
        name: 'document_code',
        label: 'Document code',
        type: 'text',
        required: true,
        help: 'As registered with the QMO, e.g. GBTRGHSC-ICTS-04-0003-0000.',
      },
      {
        name: 'effectivity_date',
        label: 'Effectivity date',
        type: 'text',
        required: true,
        help: 'Use (TBA) until the QMO sets the date, e.g. December 1, 2026.',
      },
    ],
    rowTitle: r => str(r.name),
    editOnly: true,
  },
]

export function getAdminResource(slug: AdminResourceKey): AdminResource {
  const resource = ADMIN_RESOURCES.find(r => r.slug === slug)
  if (!resource) throw new Error(`Unknown admin resource: ${slug}`)
  return resource
}

/** Admin pages with their own screen (not driven by ADMIN_RESOURCES); the /admin index lists them after the resources. */
export const ADMIN_EXTRA_PAGES: { slug: string; title: string; description: string }[] = [
  {
    slug: 'deleted-tickets',
    title: 'Deleted tickets',
    description: 'Tickets a Section Head deleted. Restore one to put it back.',
  },
  {
    slug: 'ringtones',
    title: 'Ringtones',
    description: 'Sounds for the new-ticket alarm. Upload your own and set the default for each department.',
  },
]
