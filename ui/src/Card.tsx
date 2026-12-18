import { Box, Calendar, Diamond, Hexagon, ListTree, RefreshCw, UserRound } from 'lucide-react'
import type { DragEvent, ReactNode } from 'react'
import { shortDate, type Card, type Fields, type Person } from './api'
import { PRIORITY_LABEL, PriorityIcon, StatusIcon } from './icons'

export function Avatar({ person, small }: { person: Person | null; small?: boolean }) {
  if (!person) {
    return (
      <span className={`lk-avatar is-none${small ? ' is-sm' : ''}`} title="Unassigned">
        <UserRound size={14} aria-hidden />
      </span>
    )
  }
  return <span className={`lk-avatar${small ? ' is-sm' : ''}`} title={person.name}>{person.initials}</span>
}

export function Chip({ icon, children, danger, title }: { icon?: ReactNode; children?: ReactNode; danger?: boolean; title?: string }) {
  return <span className={`lk-chip${danger ? ' is-danger' : ''}`} title={title}>{icon}{children}</span>
}

export const PriorityChip = ({ priority }: { priority: number }) => (
  <Chip title={PRIORITY_LABEL[priority] ?? PRIORITY_LABEL[0]} icon={<PriorityIcon priority={priority} />} />
)

export const ProjectChip = ({ name, color }: { name: string; color?: string | null }) => (
  <Chip icon={<Box size={14} style={{ color: color || 'var(--muted)' }} aria-hidden />}>{name}</Chip>
)

export const LabelChip = ({ name, color }: { name: string; color: string }) => (
  <Chip icon={<span className="lk-dot" style={{ background: color || 'var(--muted)' }} />}>{name}</Chip>
)

const muted = { color: 'var(--muted)' }
const isOverdue = (due: string | null) => !!due && new Date(`${due}T23:59:59`) < new Date()

/** Chips shown below the title, in Linear's order, each behind its display toggle. */
export function CardProperties({ issue, fields }: { issue: Card; fields: Fields }) {
  const chips: ReactNode[] = []
  if (fields.priority) chips.push(<PriorityChip key="p" priority={issue.priority} />)
  if (fields.project && issue.project) chips.push(<ProjectChip key="pr" name={issue.project.name} color={issue.project.color} />)
  if (fields.labels) issue.labels.forEach((l) => chips.push(<LabelChip key={`l-${l.name}`} name={l.name} color={l.color} />))
  if (fields.milestone && issue.milestone) chips.push(<Chip key="m" icon={<Diamond size={14} style={muted} aria-hidden />}>{issue.milestone}</Chip>)
  if (fields.cycle && issue.cycle) chips.push(<Chip key="c" icon={<RefreshCw size={14} style={muted} aria-hidden />}>{issue.cycle}</Chip>)
  if (fields.dueDate && issue.dueDate) {
    const late = isOverdue(issue.dueDate) && issue.state.type !== 'completed' && issue.state.type !== 'canceled'
    chips.push(
      <Chip key="d" danger={late} icon={<Calendar size={14} style={late ? { color: 'var(--danger-text)' } : muted} aria-hidden />}>
        {shortDate(`${issue.dueDate}T12:00:00`)}
      </Chip>,
    )
  }
  if (fields.estimate && issue.estimate != null) chips.push(<Chip key="e" icon={<Hexagon size={14} style={muted} aria-hidden />}>{issue.estimate}</Chip>)
  if (fields.subIssues && issue.subIssues) chips.push(<Chip key="s" icon={<ListTree size={14} style={muted} aria-hidden />}>{issue.subIssues.done}/{issue.subIssues.total}</Chip>)
  return chips.length ? <div className="lk-props">{chips}</div> : null
}

interface CardProps {
  issue: Card
  fields: Fields
  ghost?: boolean
  onOpen: (issue: Card) => void
  onDragStart: (issue: Card, e: DragEvent<HTMLDivElement>) => void
  onDragEnd: () => void
}

export function KanbanCard({ issue, fields, ghost, onOpen, onDragStart, onDragEnd }: CardProps) {
  const dates = (fields.created || fields.updated) && (
    <div className="lk-dates">
      {fields.created && <span>Created {shortDate(issue.createdAt)}</span>}
      {fields.updated && <span>Updated {shortDate(issue.updatedAt)}</span>}
    </div>
  )
  return (
    <div
      className={`lk-card${ghost ? ' is-ghost' : ''}`}
      role="button"
      tabIndex={0}
      draggable
      aria-label={`${issue.identifier} ${issue.title}`}
      onClick={() => onOpen(issue)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(issue) } }}
      onDragStart={(e) => onDragStart(issue, e)}
      onDragEnd={onDragEnd}
    >
      {(fields.id || fields.assignee) && (
        <div className="lk-card-top">
          <span className="lk-id">{fields.id ? issue.identifier : ''}</span>
          {fields.assignee && <Avatar person={issue.assignee} />}
        </div>
      )}
      <div className="lk-title-row">
        {fields.status && <StatusIcon type={issue.state.type} />}
        <span className="lk-title">{issue.title}</span>
      </div>
      <CardProperties issue={issue} fields={fields} />
      {dates}
    </div>
  )
}
