import { useAppApi } from '@kirocrew/app-sdk'
import { Badge, Btn, EmptyState, ErrorNotice, PageHeader, SegmentedControl, Skeleton } from '@kirocrew/app-sdk/ui'
import { Eye, EyeOff, Inbox, Settings } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  failureOf, linearApi, orgLabel,
  type Board, type Card, type Column, type Connection, type ProjectsAnswer, type Status, type WorkspaceError,
} from './api'
import { KanbanCard } from './Card'
import { ChooseProjectsDialog, ConnectDialog, ConnectionDialog, NotConnected } from './Connect'
import { IssueView } from './IssueView'
import { CSS } from './styles'

const POLL_MS = 15_000
const PICK_KEY = 'linear-kanban:workspace'
const readPick = () => { try { return window.localStorage.getItem(PICK_KEY) } catch { return null } }
const savePick = (id: string) => { try { window.localStorage.setItem(PICK_KEY, id) } catch { /* storage blocked */ } }
// Hidden column names, per workspace (connection id).
type Hidden = Record<string, string[]>
const HIDDEN_KEY = 'linear-kanban:hidden-columns'
const readHidden = (): Hidden => { try { return JSON.parse(window.localStorage.getItem(HIDDEN_KEY) || '{}') as Hidden } catch { return {} } }
const saveHidden = (h: Hidden) => { try { window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(h)) } catch { /* storage blocked */ } }
type Sync = 'synced' | 'syncing' | 'failed'
type Dialog = { kind: 'connect'; adding: boolean } | { kind: 'projects'; answer: ProjectsAnswer } | { kind: 'connection' } | null
interface Toast { title: string; message: string }

function useStyles() {
  useEffect(() => {
    const el = document.createElement('style')
    el.dataset.app = 'linear-kanban'
    el.textContent = CSS
    document.head.appendChild(el)
    return () => el.remove()
  }, [])
}

// The last board seen in this dashboard tab, so coming back to the page draws it at once.
let lastStatus: Status | null = null
let lastBoard: Board | null = null

/** `https://linear.app/<workspace>/issue/<ID>/...` from the page's ?url=, else null. */
export function linkedIssue(search: string): { workspace: string; identifier: string } | null {
  const raw = new URLSearchParams(search).get('url')
  if (!raw) return null
  try {
    const u = new URL(raw)
    const m = u.hostname === 'linear.app' && u.pathname.match(/^\/([^/]+)\/issue\/([A-Za-z][A-Za-z0-9]*-\d+)(?:\/|$)/)
    return m ? { workspace: m[1], identifier: m[2].toUpperCase() } : null
  } catch {
    return null
  }
}

const openExternal = (url: string) => window.open(url, '_blank', 'noopener,noreferrer')
const subtitle = (connections: Connection[]) => `Issues from ${connections.map(orgLabel).join(', ') || 'Linear'}, by workflow state`

export default function LinearKanban() {
  useStyles()
  // useAppApi() may hand back a new object on every render; keep one stable client.
  const appApi = useAppApi()
  const appRef = useRef(appApi)
  appRef.current = appApi
  const api = useMemo(() => linearApi(() => appRef.current), [])

  const [status, setStatus] = useState<Status | null>(lastStatus)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [board, setBoard] = useState<Board | null>(lastBoard)
  const [boardError, setBoardError] = useState<{ code?: string; error?: string } | null>(null)
  const [sync, setSync] = useState<Sync>('syncing')
  const [picked, setPickedState] = useState<string | null>(readPick)
  const setPicked = (id: string) => { setPickedState(id); savePick(id) }
  const [open, setOpen] = useState<Card | null>(null)
  const [dragging, setDragging] = useState<Card | null>(null)
  const [dropCol, setDropCol] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [hidden, setHiddenState] = useState<Hidden>(readHidden)
  const setColumnHidden = (cid: string, name: string, hide: boolean) => setHiddenState((h) => {
    const rest = (h[cid] ?? []).filter((n) => n !== name)
    const next = { ...h, [cid]: hide ? [...rest, name] : rest }
    saveHidden(next)
    return next
  })
  const cursors = useRef<Record<string, string>>({})

  const loadStatus = useCallback(async () => {
    try {
      const s = await api.status()
      setStatus(s)
      // A workspace connected but with no projects yet: ask for them.
      const pending = s.connections.find((c) => !c.projects.length)
      if (pending && s.connections.every((c) => !c.projects.length)) {
        setDialog({ kind: 'projects', answer: await api.projects(pending.id) })
      }
    } catch (err) {
      setStatus({ connections: [] })
      setBoardError(failureOf(err))
    }
  }, [api])

  const loadBoard = useCallback(async () => {
    setSync('syncing')
    try {
      const b = await api.board()
      setBoard(b)
      setBoardError(null)
      const now = new Date().toISOString()
      cursors.current = Object.fromEntries(Object.entries(b.cursors).map(([cid, c]) => [cid, c || now]))
      setSync(b.errors.length ? 'failed' : 'synced')
    } catch (err) {
      setBoardError(failureOf(err))
      setSync('failed')
    }
  }, [api])

  useEffect(() => { void loadStatus() }, [loadStatus])
  // A Linear issue link opened in the app from a chat (manifest `contributes.linkOpen`):
  // the host loads this page at ?url=<link>.
  const [linked] = useState(() => linkedIssue(window.location.search))
  useEffect(() => {
    if (!linked) return
    const u = new URL(window.location.href)
    u.searchParams.delete('url')
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash)
  }, [linked])
  // First open after a reload: draw the last synced board from disk while /board loads.
  useEffect(() => {
    if (lastBoard) return
    api.cachedBoard().then((r) => { if (r.board) setBoard((b) => b ?? r.board) }).catch(() => {})
  }, [api])
  useEffect(() => { lastStatus = status }, [status])
  useEffect(() => { lastBoard = board }, [board])
  const connections = status?.connections ?? []
  const linkHandled = useRef(false)
  useEffect(() => {
    if (!linked || !status || linkHandled.current) return
    linkHandled.current = true
    const conn = status.connections.find((c) => c.organization?.urlKey === linked.workspace)
    if (!conn) {
      setToast({ title: `Could not open ${linked.identifier}`, message: `The Linear workspace "${linked.workspace}" is not connected. Add it with Add workspace, or open the link in your browser.` })
      return
    }
    api.issue(linked.identifier, conn.id).then(
      (r) => setOpen(r.issue),
      (err) => setToast({ title: `Could not open ${linked.identifier}`, message: failureOf(err).error || 'Try again.' }),
    )
  }, [linked, status, api])
  const ready = connections.some((c) => c.projects.length > 0)
  const statusKey = connections.map((c) => `${c.id}:${c.projects.map((p) => p.id).join(',')}`).join('|')
  useEffect(() => { if (ready) void loadBoard() }, [ready, statusKey, loadBoard])

  // Linear -> Kiro: every 15 s while the board is visible, ask each workspace for changes.
  const poll = useCallback(async () => {
    if (document.visibilityState !== 'visible') return
    const entries = Object.entries(cursors.current)
    if (!entries.length) return
    const results = await Promise.allSettled(entries.map(([cid, since]) => api.changes(cid, since).then((c) => [cid, c] as const)))
    let failed = false
    const changed: Card[] = []
    for (const r of results) {
      if (r.status === 'rejected') { failed = true; continue }
      const [cid, c] = r.value
      if (c.reload) { await loadBoard(); return }
      cursors.current[cid] = c.cursor
      changed.push(...c.issues)
    }
    if (changed.length) {
      setBoard((b) => {
        if (!b) return b
        const shown = new Set(b.projects.map((p) => p.id))
        const byId = new Map(b.issues.map((i) => [i.id, i]))
        for (const i of changed) {
          if (i.archived || !i.project || !shown.has(i.project.id)) byId.delete(i.id)
          else byId.set(i.id, i)
        }
        return { ...b, issues: [...byId.values()] }
      })
    }
    setSync(failed ? 'failed' : 'synced')
  }, [api, loadBoard])

  const hasBoard = board !== null
  useEffect(() => {
    if (!hasBoard) return
    const timer = window.setInterval(() => void poll(), POLL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') void poll() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [hasBoard, poll])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 6000)
    return () => window.clearTimeout(t)
  }, [toast])

  // Kiro -> Linear: move at once, put the card back if Linear refuses.
  const moveTo = async (issue: Card, col: Column) => {
    if (issue.state.name === col.name) return
    const stateId = col.states[issue.team.id]
    if (!stateId) {
      setToast({ title: `Could not move ${issue.identifier}`, message: `${issue.team.key} has no "${col.name}" state.` })
      return
    }
    const before = issue
    const moved: Card = { ...issue, state: { id: stateId, name: col.name, type: col.type } }
    setBoard((b) => b && { ...b, issues: b.issues.map((i) => (i.id === issue.id ? moved : i)) })
    try {
      const r = await api.move(issue.id, issue.connection, stateId)
      setBoard((b) => b && { ...b, issues: b.issues.map((i) => (i.id === issue.id ? r.issue : i)) })
    } catch (err) {
      setBoard((b) => b && { ...b, issues: b.issues.map((i) => (i.id === issue.id ? before : i)) })
      setSync('failed')
      const why = failureOf(err).error
      setToast({ title: `Could not move ${issue.identifier}`, message: why ? `${why.replace(/\.$/, '')}. The change was reverted.` : 'The change was reverted. Try again.' })
    }
  }

  const onDragStart = (issue: Card, e: DragEvent<HTMLDivElement>) => {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', issue.identifier)
    const el = e.currentTarget
    el.classList.add('is-dragging') // the browser snapshots the lifted look for the drag image
    window.setTimeout(() => { el.classList.remove('is-dragging'); setDragging(issue) }, 0)
  }
  const onDragEnd = () => { setDragging(null); setDropCol(null) }

  const refreshAll = () => { setDialog(null); setBoard(null); cursors.current = {}; void loadStatus() }

  // ---------------------------------------------------------------- render

  if (!status) return <div className="lk-root" />

  const connected = connections.length > 0
  // One workspace on the board at a time; the first one with projects until the user picks another.
  const withProjects = connections.filter((c) => c.projects.length || c.noProject)
  const current = withProjects.find((c) => c.id === picked) ?? withProjects[0] ?? connections[0]
  const header = (
    <PageHeader
      title="Linear"
      subtitle={connected ? subtitle(current ? [current] : connections) : 'Connect Linear to see your issues as a Kanban board'}
      actions={connected ? (
        <>
          <Btn onClick={() => void loadBoard()} disabled={sync === 'syncing'}>Refresh</Btn>
          <Btn onClick={() => setDialog({ kind: 'connect', adding: true })}>Add workspace</Btn>
          <Btn primary onClick={() => openExternal(`https://linear.app/${current?.organization?.urlKey ?? ''}`)}>Open in Linear</Btn>
        </>
      ) : undefined}
    />
  )

  const dialogs = (
    <>
      {dialog?.kind === 'connect' && (
        <ConnectDialog
          api={api}
          title={dialog.adding ? 'Add a Linear workspace' : 'Connect Linear'}
          onClose={() => setDialog(null)}
          onConnected={(answer) => setDialog({ kind: 'projects', answer })}
        />
      )}
      {dialog?.kind === 'projects' && (
        <ChooseProjectsDialog
          api={api}
          answer={dialog.answer}
          onBack={() => setDialog(connected && connections.some((c) => c.projects.length || c.noProject) ? null : { kind: 'connect', adding: false })}
          onSaved={refreshAll}
        />
      )}
      {dialog?.kind === 'connection' && (
        <ConnectionDialog
          api={api}
          connections={connections}
          onClose={() => setDialog(null)}
          onSaved={refreshAll}
          onDisconnected={refreshAll}
        />
      )}
    </>
  )

  if (!connected) {
    return (
      <div className="lk-root">
        {header}
        <NotConnected onConnect={() => setDialog({ kind: 'connect', adding: false })} />
        {dialogs}
      </div>
    )
  }

  if (open) {
    const fresh = board?.issues.find((i) => i.id === open.id) ?? open
    const ws = connections.find((c) => c.id === fresh.connection)
    return <IssueView api={api} card={fresh} workspace={ws?.organization?.name || orgLabel(ws)} onBack={() => setOpen(null)} />
  }

  const projects = current?.projects ?? []
  const segments = withProjects.map((c) => ({ key: c.id, label: c.organization?.name || orgLabel(c) }))
  const visible = (board?.issues ?? []).filter((i) => i.connection === current?.id)
  const allColumns = (board?.columns ?? []).filter((c) => !c.connections || c.connections.includes(current?.id ?? ''))
  const hiddenNames = new Set(hidden[current?.id ?? ''] ?? [])
  const columns = allColumns.filter((c) => !hiddenNames.has(c.name))
  const hiddenColumns = allColumns.filter((c) => hiddenNames.has(c.name))
  const countIn = (name: string) => visible.filter((i) => i.state.name === name).length
  const syncBadge = (
    <button type="button" className="lk-sync" onClick={() => setDialog({ kind: 'connection' })} title="Linear connection">
      {sync === 'failed' ? <Badge variant="err">Sync failed</Badge> : sync === 'syncing' ? <Badge variant="muted">Syncing</Badge> : <Badge variant="ok">Synced</Badge>}
    </button>
  )
  const settingsButton = (
    <button type="button" className="lk-icon-btn" aria-label="Linear connection" title="Linear connection" onClick={() => setDialog({ kind: 'connection' })}>
      <Settings size={16} aria-hidden />
    </button>
  )
  const reconnect = () => setDialog({ kind: 'connect', adding: true })
  const workspaceNotice = (e: WorkspaceError) => (
    <ErrorNotice
      key={e.connection}
      impact="partial"
      title={e.code === 'invalid_key' ? `Linear rejected the saved key for ${orgLabel(e)}` : `Could not load ${orgLabel(e)}`}
      message={e.code === 'invalid_key' ? 'The key may have been revoked. Connect it again to keep seeing its issues.' : e.error || 'Try Refresh.'}
      actions={e.code === 'invalid_key' ? <Btn onClick={reconnect}>Reconnect</Btn> : undefined}
    />
  )

  let content
  if (boardError?.code === 'invalid_key') {
    content = (
      <div className="lk-center">
        <div style={{ width: 384 }}>
          <ErrorNotice impact="blocking" title="Linear rejected the saved key" message="The key may have been revoked. Connect again to keep seeing your issues." />
        </div>
        <Btn primary onClick={reconnect}>Reconnect</Btn>
      </div>
    )
  } else if (boardError?.code === 'no_projects') {
    content = (
      <div className="lk-center">
        <EmptyState icon={<Inbox size={40} />} title="No projects chosen" subtitle="Choose the projects to show on your board." />
        <Btn primary onClick={() => setDialog({ kind: 'connection' })}>Choose projects</Btn>
      </div>
    )
  } else if (!board && boardError) {
    content = (
      <div className="lk-center">
        <div style={{ width: 384 }}><ErrorNotice impact="blocking" title="Could not load the board" message={boardError.error || 'Try again.'} /></div>
        <Btn onClick={() => void loadBoard()}>Try again</Btn>
      </div>
    )
  } else if (!board) {
    content = (
      <div className="lk-board" aria-busy>
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="lk-col">
            <div className="lk-col-head"><span className="lk-col-name">&nbsp;</span></div>
            <div className="lk-cards">{[0, 1, 2].map((k) => <Skeleton key={k} className="lk-skel" />)}</div>
          </div>
        ))}
      </div>
    )
  } else if (!visible.length) {
    content = (
      <div className="lk-center">
        <EmptyState icon={<Inbox size={40} />} title="No issues in these projects" subtitle={`Issues from ${projects.map((p) => p.name).join(', ')} show up here.`} />
      </div>
    )
  } else {
    content = (
      <div className="lk-board">
        {columns.map((col) => {
          const cards = visible.filter((i) => i.state.name === col.name).sort((a, b) => a.sortOrder - b.sortOrder)
          return (
            <section
              key={col.name}
              className={`lk-col${dropCol === col.name && dragging && dragging.state.name !== col.name ? ' is-drop' : ''}`}
              aria-label={col.name}
              onDragOver={(e) => { if (dragging) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dropCol !== col.name) setDropCol(col.name) } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropCol((c) => (c === col.name ? null : c)) }}
              onDrop={(e) => { e.preventDefault(); const d = dragging; onDragEnd(); if (d) void moveTo(d, col) }}
            >
              <div className="lk-col-head">
                <span className="lk-col-name">{col.name}</span>
                <span className="lk-col-count">{cards.length}</span>
                <span className="lk-spacer" />
                <button type="button" className="lk-col-hide" aria-label={`Hide ${col.name}`} title="Hide column" onClick={() => current && setColumnHidden(current.id, col.name, true)}>
                  <EyeOff size={16} />
                </button>
              </div>
              <div className="lk-cards">
                {cards.map((i) => (
                  <KanbanCard key={i.id} issue={i} fields={board.fields} ghost={dragging?.id === i.id} onOpen={setOpen} onDragStart={onDragStart} onDragEnd={onDragEnd} />
                ))}
              </div>
            </section>
          )
        })}
        {hiddenColumns.length > 0 && (
          <section className="lk-col" aria-label="Hidden columns">
            <div className="lk-col-head">
              <span className="lk-col-name">Hidden columns</span>
              <span className="lk-col-count">{hiddenColumns.length}</span>
            </div>
            <div className="lk-hidden-list">
              {hiddenColumns.map((col) => (
                <button
                  key={col.name}
                  type="button"
                  className="lk-hidden-row"
                  title="Show column"
                  aria-label={`Show ${col.name}`}
                  onClick={() => current && setColumnHidden(current.id, col.name, false)}
                >
                  <span className="lk-row-title">{col.name}</span>
                  <span className="lk-col-count">{countIn(col.name)}</span>
                  <Eye size={16} />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    )
  }

  return (
    <div className="lk-root">
      {header}
      <div className="lk-body">
        <div className="lk-filters">
          {segments.length > 1 && (
            <SegmentedControl ariaLabel="Workspace" segments={segments} value={current?.id ?? ''} onChange={setPicked} collapse={false} />
          )}
          <span className="lk-spacer" />
          {syncBadge}
          {connected && settingsButton}
        </div>
        {board && board.errors.some((e) => e.connection === current?.id) && <div className="lk-notices">{board.errors.filter((e) => e.connection === current?.id).map(workspaceNotice)}</div>}
        {content}
      </div>
      {toast && (
        <div className="lk-toast" role="status">
          <ErrorNotice impact="partial" title={toast.title} message={toast.message} onDismiss={() => setToast(null)} />
        </div>
      )}
      {dialogs}
    </div>
  )
}
