import type { AppApi } from '@kirocrew/app-sdk'

export const BASE = '/api/apps/linear-kanban'

export interface Person { id: string; name: string; initials: string }
export interface Label { name: string; color: string }
export interface ProjectRef { id: string; name: string; color?: string | null }
export interface StateRef { id: string; name: string; type: string }
export interface Organization { id: string; name: string; urlKey: string }

/** One connected Linear workspace (one personal API key). */
export interface Connection { id: string; organization: Organization | null; projects: ProjectRef[]; noProject?: boolean }

export interface Card {
  id: string
  identifier: string
  title: string
  url: string
  priority: number
  sortOrder: number
  state: StateRef
  team: { id: string; key: string }
  assignee: Person | null
  labels: Label[]
  project: ProjectRef | null
  milestone: string | null
  cycle: string | null
  dueDate: string | null
  estimate: number | null
  subIssues: { done: number; total: number } | null
  createdAt: string
  updatedAt: string
  archived: boolean
  connection: string
}

export interface Column { name: string; type: string; states: Record<string, string>; connections?: string[] }

export type FieldKey =
  | 'id' | 'status' | 'assignee' | 'priority' | 'project' | 'labels' | 'milestone'
  | 'cycle' | 'dueDate' | 'estimate' | 'subIssues' | 'created' | 'updated'
export type Fields = Record<FieldKey, boolean>

export interface Status { connections: Connection[] }

/** A workspace whose board could not load (its key was rejected, Linear was down...). */
export interface WorkspaceError { connection: string; organization: Organization | null; code?: string; error?: string }

export interface Board {
  connections: Connection[]
  projects: ProjectRef[]
  columns: Column[]
  issues: Card[]
  fields: Fields
  fieldsFrom: string | null
  cursors: Record<string, string>
  errors: WorkspaceError[]
}

/** A Markdown note from the owner's notes folder, linked from an issue. */
export interface Note { path: string; relative: string; title: string; content: string }

export interface Changes { issues: Card[]; cursor: string; reload: boolean }

/** Choice id of the "No project" row: issues that belong to no project. */
export const NO_PROJECT = '__no_project__'

export interface ProjectsAnswer {
  connection: Connection
  available: (ProjectRef & { state?: string })[]
  selected: ProjectRef[]
}

export interface IssueDetail extends Card {
  description: string
  creator: Person | null
  children: { id: string; identifier: string; title: string; priority: number; state: StateRef; assignee: Person | null }[]
  attachments: { id: string; title: string; subtitle: string | null; url: string; source: string | null; createdAt: string }[]
  comments: { id: string; body: string; createdAt: string; user: Person | null }[]
  activity: { id: string; actor: Person | null; text: string; createdAt: string }[]
}

/** The answer body the backend sends with a non-2xx status. */
export interface ApiFailure { code?: string; error?: string; reset_at?: number; errors?: WorkspaceError[] }

/** AppApiError carries the response body as text; the backend always answers JSON. */
export function failureOf(err: unknown): ApiFailure & { status?: number } {
  const e = err as { body?: unknown; status?: number; message?: string }
  if (typeof e?.body === 'string') {
    try {
      const parsed = JSON.parse(e.body) as ApiFailure
      if (parsed && typeof parsed === 'object') return { ...parsed, status: e.status }
    } catch {
      /* not JSON: fall through */
    }
  }
  return { error: e?.message || 'Request failed', status: e?.status }
}

const q = encodeURIComponent

/** Takes a getter so the returned object stays the same across renders. */
export const linearApi = (get: () => AppApi) => ({
  status: () => get().get<Status>(`${BASE}/status`),
  connect: (apiKey: string) => get().post<ProjectsAnswer>(`${BASE}/connect`, { api_key: apiKey }),
  projects: (cid: string) => get().get<ProjectsAnswer>(`${BASE}/connections/${q(cid)}/projects`),
  saveProjects: (cid: string, projects: ProjectRef[], noProject = false) => get().post<{ connection: Connection }>(`${BASE}/connections/${q(cid)}/projects`, { projects, noProject }),
  disconnect: (cid: string) => get().del(`${BASE}/connections/${q(cid)}`),
  board: () => get().get<Board>(`${BASE}/board`),
  /** One Linear upload through the app's /image route (uploads need the key). */
  image: (url: string) => get().raw(`${BASE}/image?url=${q(url)}`).then((r) => r.blob()),
  cachedBoard: () => get().get<{ board: Board | null }>(`${BASE}/board/cached`),
  changes: (cid: string, since: string) => get().get<Changes>(`${BASE}/connections/${q(cid)}/changes?since=${q(since)}`),
  issue: (id: string, cid: string) => get().get<{ issue: IssueDetail }>(`${BASE}/issue/${q(id)}?connection=${q(cid)}`),
  notesFolder: () => get().get<{ folder: string }>(`${BASE}/notes`),
  saveNotesFolder: (folder: string) => get().post<{ folder: string }>(`${BASE}/notes`, { folder }),
  note: (link: string) => get().get<{ note: Note }>(`${BASE}/note?link=${q(link)}`),
  move: (id: string, cid: string, stateId: string) => get().post<{ issue: Card }>(`${BASE}/issue/${q(id)}/move`, { state_id: stateId, connection: cid }),
})

export type LinearApi = ReturnType<typeof linearApi>

export const orgLabel = (c: { organization: Organization | null } | null | undefined) =>
  c?.organization?.name || c?.organization?.urlKey || 'Linear'

const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
export const shortDate = (iso: string | null | undefined) => (iso ? DAY.format(new Date(iso)) : '')

export function relativeTime(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`
  return shortDate(iso)
}
