import { useChatLauncher } from '@kirocrew/app-sdk'
import { Btn, ErrorNotice, Skeleton } from '@kirocrew/app-sdk/ui'
import { ArrowLeft, Calendar, Diamond, ExternalLink, FileText, Hexagon, Link as LinkIcon, ListTree, RefreshCw } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { failureOf, relativeTime, shortDate, type Card, type IssueDetail, type LinearApi } from './api'
import { Avatar, Chip, LabelChip, PriorityChip, ProjectChip } from './Card'
import { LinearMarkdown } from './Markdown'
import { GithubMark, PRIORITY_LABEL, PriorityIcon, StatusIcon } from './icons'

const muted = { color: 'var(--muted)' }

// The first message of a new Kiro chat about this issue. A closed issue (completed or
// canceled) is summarised; any other state (triage, backlog, unstarted, started) is worked on.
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

export function IssueView({ api, card, onBack }: { api: LinearApi; card: Card; onBack: () => void }) {
  const { openChat } = useChatLauncher()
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
  const done = issue?.children.filter((c) => c.state.type === 'completed' || c.state.type === 'canceled').length ?? 0

  return (
    <div className="lk-root">
      <div className="lk-issue-bar">
        <Btn onClick={onBack}><ArrowLeft size={14} aria-hidden /> Board</Btn>
        <span className="lk-crumb">{shown.project?.name ? `${shown.project.name} / ` : ''}{shown.identifier}</span>
        <span className="lk-spacer" />
        <Btn disabled={!issue} onClick={() => issue && openChat({ message: sessionPrompt(shown, issue.description) })}>Start session</Btn>
        <Btn primary onClick={() => window.open(shown.url, '_blank', 'noopener,noreferrer')}>Open in Linear <ExternalLink size={14} aria-hidden /></Btn>
      </div>
      <div className="lk-issue">
        <div className="lk-issue-main">
          <h1 className="lk-issue-title">{shown.title}</h1>
          {error && <ErrorNotice title="Could not load the issue" message={error} impact="partial" />}
          {!issue && !error && <Skeleton style={{ height: 120 }} />}
          {issue?.description && (
            <div className="lk-section"><LinearMarkdown api={api} content={issue.description} /></div>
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
                  <LinearMarkdown api={api} content={c.body} />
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
