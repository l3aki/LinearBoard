import { Btn, ErrorNotice, Skeleton } from '@kirocrew/app-sdk/ui'
import { ArrowLeft, Calendar, Diamond, ExternalLink, FileText, Hexagon, Link as LinkIcon, ListTree, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { failureOf, relativeTime, shortDate, type Card, type IssueDetail, type LinearApi } from './api'
import { Avatar, Chip, LabelChip, PriorityChip, ProjectChip } from './Card'
import { LinearMarkdown } from './Markdown'
import { NoteView } from './NoteView'
import { StartSessionButton } from './StartSession'
import { GithubMark, PRIORITY_LABEL, PriorityIcon, StatusIcon } from './icons'

const muted = { color: 'var(--muted)' }


function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="lk-prop">
      <span className="lk-prop-label">{label}</span>
      <div className="lk-prop-value">{children}</div>
    </div>
  )
}

function attachmentIcon(source: string | null, url: string) {
  if (source === 'github' || /github\.com/.test(url)) return <GithubMark />
  if (/\.(png|jpe?g|gif|webp|pdf|zip)(\?|$)/i.test(url) || /uploads\.linear\.app/.test(url)) return <FileText size={16} style={muted} aria-hidden />
  return <LinkIcon size={16} style={muted} aria-hidden />
}

export function IssueView({ api, card, workspace, onBack }: { api: LinearApi; card: Card; workspace: string; onBack: () => void }) {
  const [issue, setIssue] = useState<IssueDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setIssue(null)
    setError(null)
    api.issue(card.id, card.connection).then((r) => { if (live) setIssue(r.issue) }, (err) => { if (live) setError(failureOf(err).error || 'Could not load the issue') })
    return () => { live = false }
  }, [api, card.id, card.connection, card.updatedAt])

  const shown = issue ?? card
  // Notes opened from this issue, newest last; Back walks back through them.
  const [notes, setNotes] = useState<string[]>([])
  const openNote = useCallback((link: string) => setNotes((n) => [...n, link]), [])
  useEffect(() => { setNotes([]) }, [card.id])
  if (notes.length) {
    const back = notes.length > 1 ? 'Back' : shown.identifier
    return <NoteView api={api} link={notes[notes.length - 1]} back={back} onBack={() => setNotes((n) => n.slice(0, -1))} onNote={openNote} />
  }
  const done = issue?.children.filter((c) => c.state.type === 'completed' || c.state.type === 'canceled').length ?? 0

  return (
    <div className="lk-root">
      <div className="lk-issue-bar">
        <Btn onClick={onBack}><ArrowLeft size={14} aria-hidden /> Board</Btn>
        <span className="lk-crumb">{shown.project?.name ? `${shown.project.name} / ` : ''}{shown.identifier}</span>
        <span className="lk-spacer" />
        <StartSessionButton issue={shown} description={issue ? issue.description : null} workspace={workspace} />
        <Btn primary onClick={() => window.open(shown.url, '_blank', 'noopener,noreferrer')}>Open in Linear <ExternalLink size={14} aria-hidden /></Btn>
      </div>
      <div className="lk-issue">
        <div className="lk-issue-main">
          <h1 className="lk-issue-title">{shown.title}</h1>
          {error && <ErrorNotice title="Could not load the issue" message={error} impact="partial" />}
          {!issue && !error && <Skeleton style={{ height: 120 }} />}
          {issue?.description && (
            <div className="lk-section"><LinearMarkdown api={api} content={issue.description} onNote={openNote} /></div>
          )}

          {issue && issue.children.length > 0 && (
            <section className="lk-section">
              <div className="lk-section-head">
                <span className="lk-section-title">Sub-issues</span>
                <span className="lk-section-count">{done}/{issue.children.length}</span>
              </div>
              <div className="lk-list">
                {issue.children.map((c) => (
                  <div key={c.id} className="lk-row">
                    <StatusIcon type={c.state.type} />
                    <span className="lk-id">{c.identifier}</span>
                    <span className="lk-row-title">{c.title}</span>
                    <PriorityChip priority={c.priority} />
                    <Avatar person={c.assignee} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {issue && issue.attachments.length > 0 && (
            <section className="lk-section">
              <div className="lk-section-head">
                <span className="lk-section-title">Attachments</span>
                <span className="lk-section-count">{issue.attachments.length}</span>
              </div>
              <div className="lk-list">
                {issue.attachments.map((a) => (
                  <a key={a.id} className="lk-row is-att" href={/^https?:\/\//.test(a.url) ? a.url : undefined} target="_blank" rel="noopener noreferrer">
                    {attachmentIcon(a.source, a.url)}
                    <span className="lk-texts">
                      <span className="lk-row-title">{a.title}</span>
                      <span className="lk-row-meta">{[a.subtitle, relativeTime(a.createdAt)].filter(Boolean).join(' · ')}</span>
                    </span>
                  </a>
                ))}
              </div>
            </section>
          )}

          {issue && (
            <>
              <div className="lk-sep" />
              <span className="lk-section-title">Activity</span>
              <div className="lk-activity">
                {issue.activity.map((a) => (
                  <div key={a.id} className="lk-act">
                    <Avatar person={a.actor} small />
                    <span>{a.actor?.name ?? 'Someone'} {a.text}</span>
                    <span>{relativeTime(a.createdAt)}</span>
                  </div>
                ))}
              </div>
              {issue.comments.map((c) => (
                <div key={c.id} className="lk-comment">
                  <div className="lk-comment-head">
                    <Avatar person={c.user} />
                    <span className="lk-author">{c.user?.name ?? 'Someone'}</span>
                    <span className="lk-time">{relativeTime(c.createdAt)}</span>
                  </div>
                  <LinearMarkdown api={api} content={c.body} onNote={openNote} />
                </div>
              ))}
            </>
          )}
        </div>

        <aside className="lk-side" aria-label="Properties">
          <span className="lk-side-head">Properties</span>
          <Prop label="Status"><StatusIcon type={shown.state.type} />{shown.state.name}</Prop>
          <Prop label="Priority"><PriorityIcon priority={shown.priority} />{PRIORITY_LABEL[shown.priority] ?? PRIORITY_LABEL[0]}</Prop>
          <Prop label="Assignee"><Avatar person={shown.assignee} />{shown.assignee?.name ?? 'Unassigned'}</Prop>
          {shown.labels.length > 0 && <Prop label="Labels">{shown.labels.map((l) => <LabelChip key={l.name} name={l.name} color={l.color} />)}</Prop>}
          {shown.project && <Prop label="Project"><ProjectChip name={shown.project.name} color={shown.project.color} /></Prop>}
          {shown.milestone && <Prop label="Milestone"><Chip icon={<Diamond size={14} style={muted} aria-hidden />}>{shown.milestone}</Chip></Prop>}
          {shown.cycle && <Prop label="Cycle"><Chip icon={<RefreshCw size={14} style={muted} aria-hidden />}>{shown.cycle}</Chip></Prop>}
          {shown.dueDate && <Prop label="Due date"><Chip icon={<Calendar size={14} style={muted} aria-hidden />}>{shortDate(`${shown.dueDate}T12:00:00`)}</Chip></Prop>}
          {shown.estimate != null && <Prop label="Estimate"><Chip icon={<Hexagon size={14} style={muted} aria-hidden />}>{shown.estimate}</Chip></Prop>}
          {issue && issue.children.length > 0 && <Prop label="Sub-issues"><Chip icon={<ListTree size={14} style={muted} aria-hidden />}>{done}/{issue.children.length}</Chip></Prop>}
          <Prop label="Created">{shortDate(shown.createdAt)}</Prop>
          <Prop label="Updated">{shortDate(shown.updatedAt)}</Prop>
        </aside>
      </div>
    </div>
  )
}
