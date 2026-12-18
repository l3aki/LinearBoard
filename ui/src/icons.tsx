import { CircleSlash, Ellipsis, SignalHigh, SignalLow, SignalMedium } from 'lucide-react'

/** Linear workflow-state mark (Figma "Status icon"): a 14 px ring, filled by state type. */
export function StatusIcon({ type }: { type: string }) {
  if (type === 'canceled' || type === 'duplicate') {
    return (
      <span aria-hidden style={{ display: 'inline-flex', width: 16, height: 20, alignItems: 'center', flex: '0 0 16px' }}>
        <CircleSlash size={16} style={{ color: 'var(--muted)' }} />
      </span>
    )
  }
  const color = type === 'started' ? 'var(--warn)' : type === 'completed' ? 'var(--accent)' : 'var(--muted)'
  const dashed = type === 'backlog'
  return (
    <svg aria-hidden width={16} height={20} viewBox="0 0 16 20" style={{ flex: '0 0 16px' }}>
      <circle cx={8} cy={10} r={6} fill={type === 'completed' ? color : 'none'} stroke={color} strokeWidth={2} strokeDasharray={dashed ? '2 2' : undefined} />
      {type === 'started' && <path d="M8 6 A4 4 0 0 1 8 14 Z" fill={color} />}
      {type === 'completed' && <path d="M5.2 10.2 L7.2 12 L10.8 8.2" fill="none" stroke="var(--accent-fg)" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}

/** lucide square-exclamation-point (not in the host's lucide-react 1.7.0), drawn inline. */
function Urgent({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--danger)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect width={18} height={18} x={3} y={3} rx={2} />
      <line x1={12} x2={12} y1={8} y2={12} />
      <line x1={12} x2={12.01} y1={16} y2={16} />
    </svg>
  )
}

export const PRIORITY_LABEL = ['No priority', 'Urgent', 'High', 'Medium', 'Low']

/** Linear priority: 0 none, 1 urgent, 2 high, 3 medium, 4 low. */
export function PriorityIcon({ priority, size = 16 }: { priority: number; size?: number }) {
  const style = { color: 'var(--muted)' }
  switch (priority) {
    case 1: return <Urgent size={size} />
    case 2: return <SignalHigh size={size} style={style} aria-hidden />
    case 3: return <SignalMedium size={size} style={style} aria-hidden />
    case 4: return <SignalLow size={size} style={style} aria-hidden />
    default: return <Ellipsis size={size} style={style} aria-hidden />
  }
}

/** GitHub's own mark (octicon mark-github), for GitHub attachments. */
export function GithubMark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="var(--text)" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}
