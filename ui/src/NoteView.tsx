import { Btn, ErrorNotice, Input, Modal, Skeleton } from '@kirocrew/app-sdk/ui'
import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { failureOf, type LinearApi, type Note } from './api'
import { LinearMarkdown } from './Markdown'

/** A note linked from an issue (a PRD, a TRD), read from the owner's notes folder. */
export function NoteView({ api, link, back, onBack, onNote }: {
  api: LinearApi
  link: string
  back: string
  onBack: () => void
  onNote: (link: string) => void
}) {
  const [note, setNote] = useState<Note | null>(null)
  const [error, setError] = useState<{ code?: string; error?: string } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    setNote(null)
    setError(null)
    api.note(link).then((r) => { if (live) setNote(r.note) }, (err) => { if (live) setError(failureOf(err)) })
    return () => { live = false }
  }, [api, link, attempt])

  return (
    <div className="lk-root">
      <div className="lk-issue-bar">
        <Btn onClick={onBack}><ArrowLeft size={14} aria-hidden /> {back}</Btn>
        <span className="lk-crumb">{note?.relative ?? link}</span>
      </div>
      <div className="lk-issue">
        <div className="lk-issue-main">
          {error?.code !== 'no_notes_folder' && <h1 className="lk-issue-title">{note?.title ?? link.split('|')[0].split('#')[0].split('/').pop()}</h1>}
          {!note && !error && <Skeleton style={{ height: 120 }} />}
          {error && error.code !== 'no_notes_folder' && <ErrorNotice impact="partial" title="Could not open the note" message={error.error || 'Try again.'} />}
          {note && <LinearMarkdown api={api} content={note.content} onNote={onNote} />}
        </div>
      </div>
      {error?.code === 'no_notes_folder' && (
        <NotesFolderDialog api={api} onClose={onBack} onSaved={() => setAttempt((n) => n + 1)} />
      )}
    </div>
  )
}

function NotesFolderDialog({ api, onClose, onSaved }: { api: LinearApi; onClose: () => void; onSaved: () => void }) {
  const [folder, setFolder] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.saveNotesFolder(folder.trim())
      onSaved()
    } catch (err) {
      setError(failureOf(err).error || 'Could not save the folder')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Choose your notes folder"
      maxWidth={512}
      dismissDisabled={busy}
      footer={
        <div className="lk-footer">
          <Btn onClick={onClose} disabled={busy}>Cancel</Btn>
          <Btn primary onClick={() => void save()} disabled={!folder.trim() || busy} busy={busy}>Open note</Btn>
        </div>
      }
    >
      <div className="lk-dialog-body">
        <p className="lk-intro">Links like [[Specs/PRD]] in an issue point to Markdown notes, for example in an Obsidian vault. Enter the full path of that folder. Only .md files inside it are opened.</p>
        <div className={`lk-field${error ? ' is-error' : ''}`}>
          <label className="lk-field-label" htmlFor="lk-notes-folder">Notes folder</label>
          <Input id="lk-notes-folder" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="/Users/you/Documents/Vault" onKeyDown={(e) => { if (e.key === 'Enter' && folder.trim()) void save() }} />
          {error && <span className="lk-field-help">{error}</span>}
        </div>
      </div>
    </Modal>
  )
}
