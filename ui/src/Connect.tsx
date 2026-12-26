import { Badge, Btn, EmptyState, Input, Modal } from '@kirocrew/app-sdk/ui'
import { useEffect, useState } from 'react'
import { NO_PROJECT, failureOf, orgLabel, type Connection, type LinearApi, type ProjectRef, type ProjectsAnswer } from './api'

const KEY_HELP = 'Create one in Linear: Settings > Security & access > Personal API keys. One key connects one workspace. Kiro keeps it in its own storage, never in chat or logs.'

/** Linear's mark, the same asset Kiro Crew's Connections page ships (pages/connections/logos/linear.svg). */
function LinearMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#5E6AD2" aria-hidden>
      <path d="M2.886 4.18A11.982 11.982 0 0 1 11.99 0C18.624 0 24 5.376 24 12.009c0 3.64-1.62 6.903-4.18 9.105L2.887 4.18ZM1.817 5.626l16.556 16.556c-.524.33-1.075.62-1.65.866L.951 7.277c.247-.575.537-1.126.866-1.65ZM.322 9.163l14.515 14.515c-.71.172-1.443.282-2.195.322L0 11.358a12 12 0 0 1 .322-2.195Zm-.17 4.862 9.823 9.824a12.02 12.02 0 0 1-9.824-9.824Z" />
    </svg>
  )
}

export function NotConnected({ onConnect }: { onConnect: () => void }) {
  return (
    <div className="lk-center">
      <LinearMark />
      <EmptyState icon={null} title="Linear is not connected" subtitle="Connect your Linear workspace to see and move issues here." />
      <Btn primary onClick={onConnect}>Connect Linear</Btn>
    </div>
  )
}

/** Paste one workspace's key (Figma 07, 07.1, 07.2). Mounted only while open. */
export function ConnectDialog({ api, title, onClose, onConnected }: {
  api: LinearApi
  title: string
  onClose: () => void
  onConnected: (answer: ProjectsAnswer) => void
}) {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!key.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      onConnected(await api.connect(key.trim()))
    } catch (err) {
      const f = failureOf(err)
      setError(f.code === 'invalid_key'
        ? 'Linear did not accept this key. Check that it is a personal API key and has not been revoked.'
        : f.error || 'Could not reach Linear. Try again.')
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      maxWidth={512}
      dismissDisabled={busy}
      footer={
        <div className="lk-footer">
          <Btn onClick={onClose} disabled={busy}>Cancel</Btn>
          <Btn primary onClick={submit} disabled={!key.trim() || busy} busy={busy}>{busy ? 'Connecting...' : 'Connect'}</Btn>
        </div>
      }
    >
      <form className="lk-dialog-body" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <p className="lk-intro">Paste a personal API key from Linear. Kiro uses it to read your issues and move them between states.</p>
        <label className={`lk-field${error ? ' is-error' : ''}`}>
          <span className="lk-field-label">Personal API key</span>
          <Input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="lin_api_..." disabled={busy} aria-invalid={!!error} />
          <span className="lk-field-help">{busy ? 'Checking the key with Linear...' : error || KEY_HELP}</span>
        </label>
        {busy && <div className="lk-progress" role="progressbar" aria-label="Checking the key" />}
      </form>
    </Modal>
  )
}

function ProjectList({ available, chosen, onToggle }: { available: ProjectRef[]; chosen: Set<string>; onToggle: (id: string) => void }) {
  return (
    <div className="lk-projects">
      {available.map((p) => (
        <label key={p.id} className="lk-check">
          <input type="checkbox" checked={chosen.has(p.id)} onChange={() => onToggle(p.id)} />
          {p.name}
        </label>
      ))}
      <label className="lk-check">
        <input type="checkbox" checked={chosen.has(NO_PROJECT)} onChange={() => onToggle(NO_PROJECT)} />
        No project
      </label>
    </div>
  )
}

const toggled = (set: Set<string>, id: string) => {
  const next = new Set(set)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/** Projects first chosen for a workspace: the saved ones, else all of them. */
const initialChoice = (a: ProjectsAnswer) => {
  const first = !a.selected.length && !a.connection.noProject
  const ids = (first ? a.available : a.selected).map((p) => p.id)
  if (first || a.connection.noProject) ids.push(NO_PROJECT)
  return new Set(ids)
}
const projectCount = (chosen: Set<string>) => chosen.size - (chosen.has(NO_PROJECT) ? 1 : 0)

const ConnectedBadge = ({ connection }: { connection: Connection }) => (
  <span><Badge variant="ok">{`Connected to ${orgLabel(connection)}`}</Badge></span>
)

/** Project choice right after a key is connected (Figma 08 / 08.1). Mounted only while open. */
export function ChooseProjectsDialog({ api, answer, onBack, onSaved }: {
  api: LinearApi
  answer: ProjectsAnswer
  onBack: () => void
  onSaved: () => void
}) {
  const [chosen, setChosen] = useState(() => initialChoice(answer))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.saveProjects(answer.connection.id, answer.available.filter((p) => chosen.has(p.id)), chosen.has(NO_PROJECT))
      onSaved()
    } catch (err) {
      setError(failureOf(err).error || 'Could not save the projects')
      setBusy(false)
    }
  }
  const n = projectCount(chosen)
  return (
    <Modal
      open
      onClose={onBack}
      title="Choose projects"
      maxWidth={512}
      footer={
        <div className="lk-footer">
          <Btn onClick={onBack} disabled={busy}>Back</Btn>
          <Btn primary onClick={save} disabled={!chosen.size || busy} busy={busy}>{n ? `Show ${n} project${n === 1 ? '' : 's'}` : 'Show projects'}</Btn>
        </div>
      }
    >
      <div className="lk-dialog-body">
        <ConnectedBadge connection={answer.connection} />
        <p className="lk-intro">Choose the projects to show on your board. You can change this later.</p>
        <ProjectList available={answer.available} chosen={chosen} onToggle={(id) => setChosen((s) => toggled(s, id))} />
        {!chosen.size && <p className="lk-error-text">Choose at least one project.</p>}
        {error && <p className="lk-error-text">{error}</p>}
      </div>
    </Modal>
  )
}

/** Manage every connected workspace (Figma 11, 12). Mounted only while open. */
export function ConnectionDialog({ api, connections, onClose, onSaved, onDisconnected }: {
  api: LinearApi
  connections: Connection[]
  onClose: () => void
  onSaved: () => void
  onDisconnected: () => void
}) {
  const [answers, setAnswers] = useState<Record<string, ProjectsAnswer>>({})
  const [chosen, setChosen] = useState<Record<string, Set<string>>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<Connection | null>(null)

  useEffect(() => {
    let live = true
    for (const c of connections) {
      api.projects(c.id).then(
        (a) => {
          if (!live) return
          setAnswers((s) => ({ ...s, [c.id]: a }))
          setChosen((s) => ({ ...s, [c.id]: initialChoice(a) }))
        },
        (err) => { if (live) setErrors((s) => ({ ...s, [c.id]: failureOf(err).error || 'Could not load projects' })) },
      )
    }
    return () => { live = false }
  }, [api, connections])

  const total = Object.values(chosen).reduce((n, s) => n + s.size, 0)
  const save = async () => {
    setBusy(true)
    try {
      await Promise.all(Object.entries(answers).map(([cid, a]) =>
        api.saveProjects(cid, a.available.filter((p) => chosen[cid]?.has(p.id)), !!chosen[cid]?.has(NO_PROJECT))))
      onSaved()
    } catch (err) {
      setErrors((s) => ({ ...s, save: failureOf(err).error || 'Could not save the projects' }))
      setBusy(false)
    }
  }
  const disconnect = async (c: Connection) => {
    setBusy(true)
    try {
      await api.disconnect(c.id)
      onDisconnected()
    } finally {
      setBusy(false)
    }
  }

  if (confirm) {
    return (
      <Modal
        open
        onClose={() => setConfirm(null)}
        title={`Disconnect ${orgLabel(confirm)}?`}
        maxWidth={448}
        footer={
          <div className="lk-footer">
            <Btn onClick={() => setConfirm(null)} disabled={busy}>Cancel</Btn>
            <Btn danger onClick={() => void disconnect(confirm)} busy={busy} disabled={busy}>Disconnect</Btn>
          </div>
        }
      >
        <p className="lk-intro" style={{ color: 'var(--text)' }}>
          Kiro stops showing issues from {orgLabel(confirm)}. Your issues in Linear are not changed. The key is removed from Kiro.
        </p>
      </Modal>
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Linear connection"
      maxWidth={512}
      footer={
        <div className="lk-footer">
          <Btn onClick={onClose} disabled={busy}>Cancel</Btn>
          <Btn primary onClick={save} disabled={!total || busy || !Object.keys(answers).length} busy={busy}>Save</Btn>
        </div>
      }
    >
      <div className="lk-dialog-body">
        {connections.map((c) => (
          <section key={c.id} className="lk-workspace">
            <div className="lk-workspace-head">
              <ConnectedBadge connection={c} />
              <span className="lk-spacer" />
              <Btn danger onClick={() => setConfirm(c)} disabled={busy}>Disconnect</Btn>
            </div>
            <p className="lk-intro">Projects shown on your board</p>
            {answers[c.id]
              ? <ProjectList available={answers[c.id].available} chosen={chosen[c.id] ?? new Set()} onToggle={(id) => setChosen((s) => ({ ...s, [c.id]: toggled(s[c.id] ?? new Set(), id) }))} />
              : !errors[c.id] && <p className="lk-intro">Loading projects...</p>}
            {errors[c.id] && <p className="lk-error-text">{errors[c.id]}</p>}
          </section>
        ))}
        {Object.keys(answers).length > 0 && !total && <p className="lk-error-text">Choose at least one project.</p>}
        {errors.save && <p className="lk-error-text">{errors.save}</p>}
      </div>
    </Modal>
  )
}
