import { useAppApi, useChatLauncher } from '@kirocrew/app-sdk'
import { Btn, ErrorNotice, Modal, Select } from '@kirocrew/app-sdk/ui'
import { useState } from 'react'
import { failureOf, type Card } from './api'

// The person's chat folders. A folder with a project directory starts its chats there,
// so a session opened in the issue's folder works in that project's code.
interface Folder { id: string; name: string; project_dir?: string | null }

// Linear project id -> chat folder id, chosen once per project in this browser.
const FOLDER_KEY = 'linear-kanban:chat-folders'
const readMap = (): Record<string, string> => { try { return JSON.parse(window.localStorage.getItem(FOLDER_KEY) || '{}') } catch { return {} } }
const remember = (projectId: string, folderId: string) => {
  try { window.localStorage.setItem(FOLDER_KEY, JSON.stringify({ ...readMap(), [projectId]: folderId })) } catch { /* storage blocked */ }
}
const norm = (s: string | null | undefined) => (s || '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** The folder this issue belongs to: the one chosen before for its project, else the
 *  folder named like its project, else the one named like its workspace. */
export function folderFor(folders: Folder[], issue: Card, workspace: string): Folder | undefined {
  const saved = issue.project ? readMap()[issue.project.id] : undefined
  const byId = folders.find((f) => f.id === saved)
  if (byId) return byId
  for (const name of [issue.project?.name, workspace]) {
    const n = norm(name)
    const hit = n && folders.find((f) => norm(f.name) === n)
    if (hit) return hit
  }
  return undefined
}

// The first message of the new chat. A closed issue (completed or canceled) is
// summarised; any other state (triage, backlog, unstarted, started) is worked on.
export function sessionPrompt(issue: Card, description: string): string {
  const closed = issue.state.type === 'completed' || issue.state.type === 'canceled'
  const task = closed
    ? `This issue is ${issue.state.name}. Summarize it: what it was about, what was decided and what was done. Do not change any code.`
    : `This issue is in ${issue.state.name}. Start working on it: read it, find the code it touches, and do the work it describes.`
  const lines = [`Linear issue ${issue.identifier}: ${issue.title}`, issue.url]
  if (issue.project?.name) lines.push(`Project: ${issue.project.name}`)
  lines.push('', task)
  if (description.trim()) lines.push('', 'Description:', description.trim())
  return lines.join('\n')
}

export function StartSessionButton({ issue, description, workspace }: { issue: Card; description: string | null; workspace: string }) {
  const app = useAppApi()
  const { openChat } = useChatLauncher()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [choose, setChoose] = useState<Folder[] | null>(null)
  const [picked, setPicked] = useState('')

  const start = async (folder: Folder) => {
    setBusy(true)
    setError(null)
    try {
      const slot = await app.post<{ key: string }>('/api/chat/slots', { folder_id: folder.id, title: `${issue.identifier} ${issue.title}` })
      if (issue.project) remember(issue.project.id, folder.id)
      setChoose(null)
      // A draft: the message waits in the composer until the person presses Send,
      // so an issue description written by someone else is not sent on one click.
      openChat({ slotKey: slot.key, message: sessionPrompt(issue, description ?? ''), autoSend: false })
    } catch (err) {
      setError(failureOf(err).error || 'Could not start the session')
    } finally {
      setBusy(false)
    }
  }

  const onClick = async () => {
    setBusy(true)
    setError(null)
    let folders: Folder[]
    try {
      folders = await app.get<Folder[]>('/api/chat/folders')
    } catch (err) {
      setBusy(false)
      setError(failureOf(err).error || 'Could not read your chat folders')
      return
    }
    setBusy(false)
    const folder = folderFor(folders, issue, workspace)
    if (folder) { void start(folder); return }
    setPicked(folders[0]?.id ?? '')
    setChoose(folders)
  }

  return (
    <>
      <Btn onClick={() => void onClick()} disabled={description === null || busy} busy={busy && !choose}>Start session</Btn>
      {error && !choose && (
        <div className="lk-toast" role="status">
          <ErrorNotice impact="partial" title="Could not start the session" message={error} onDismiss={() => setError(null)} />
        </div>
      )}
      {choose && (
        <Modal
          open
          onClose={() => setChoose(null)}
          title="Choose a folder"
          maxWidth={448}
          dismissDisabled={busy}
          footer={
            <div className="lk-footer">
              <Btn onClick={() => setChoose(null)} disabled={busy}>Cancel</Btn>
              <Btn primary disabled={!picked || busy} busy={busy} onClick={() => { const f = choose.find((x) => x.id === picked); if (f) void start(f) }}>Start session</Btn>
            </div>
          }
        >
          <div className="lk-dialog-body">
            <p className="lk-intro">
              {`No chat folder matches ${issue.project?.name ?? workspace}. The session opens in the folder you choose and works in its project. Kiro remembers the choice for this project.`}
            </p>
            {choose.length ? (
              <Select aria-label="Folder" options={choose.map((f) => f.id)} optionLabels={choose.map((f) => f.name)} value={picked} onChange={setPicked} />
            ) : (
              <p className="lk-error-text">You have no chat folders. Create one in the chat sidebar first.</p>
            )}
            {error && <p className="lk-error-text">{error}</p>}
          </div>
        </Modal>
      )}
    </>
  )
}
