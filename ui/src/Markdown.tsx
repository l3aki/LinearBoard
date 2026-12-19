import { MarkdownRenderer, Skeleton } from '@kirocrew/app-sdk/ui'
import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import type { LinearApi } from './api'

// Linear uploads need the workspace key, and the host's Markdown view refuses media served
// by the dashboard's own server. So images of Linear uploads are cut out of the Markdown and
// drawn here from the app's /image route; links and everything else stay in the Markdown.
const UPLOAD_IMAGE = /!\[([^\]]*)\]\((https:\/\/uploads\.linear\.app\/[^\s)]+)(?:\s+"[^"]*")?\)/g

type Part = { kind: 'md'; text: string } | { kind: 'img'; url: string; alt: string }

export function splitUploadImages(md: string): Part[] {
  const parts: Part[] = []
  let last = 0
  for (const m of md.matchAll(UPLOAD_IMAGE)) {
    const at = m.index ?? 0
    if (at > last) parts.push({ kind: 'md', text: md.slice(last, at) })
    parts.push({ kind: 'img', url: m[2], alt: m[1] })
    last = at + m[0].length
  }
  if (last < md.length) parts.push({ kind: 'md', text: md.slice(last) })
  return parts
}

function UploadImage({ api, url, alt }: { api: LinearApi; url: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    let objectUrl: string | null = null
    setSrc(null)
    setFailed(false)
    api.image(url).then(
      (blob) => {
        objectUrl = URL.createObjectURL(blob)
        if (live) setSrc(objectUrl)
        else URL.revokeObjectURL(objectUrl)
      },
      () => { if (live) setFailed(true) },
    )
    return () => {
      live = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [api, url])

  if (failed) {
    return (
      <a className="lk-img-link" href={url} target="_blank" rel="noopener noreferrer">
        {alt || 'Image'} (open in Linear)
      </a>
    )
  }
  if (!src) return <Skeleton className="lk-img-skel" />
  return <img className="lk-img" src={src} alt={alt} />
}

// Obsidian-style [[target]], [[target|label]] and [[target#heading]] links become links the
// page opens itself (see onNote), so a PRD or TRD named in an issue opens inside the app.
const WIKI_LINK = /(?<!!)\[\[([^\]\n|]+?)(?:\|([^\]\n]+))?\]\]/g
const NOTE_HREF = '#lk-note='

export function wikiLinksToMarkdown(md: string): string {
  return md.replace(WIKI_LINK, (_m, target: string, label?: string) => {
    const name = label?.trim() || target.split('#')[0].split('/').pop()?.trim() || target
    return `[${name.replace(/[[\]]/g, '')}](${NOTE_HREF}${encodeURIComponent(target.trim())})`
  })
}

export function LinearMarkdown({ api, content, onNote }: { api: LinearApi; content: string; onNote?: (link: string) => void }) {
  const parts = useMemo(() => splitUploadImages(onNote ? wikiLinksToMarkdown(content) : content), [content, onNote])
  // A Markdown file path chip (e.g. a note's full path in backticks) opens as a note too.
  const onFileOpen = onNote ? (path: string) => { if (/\.md$/i.test(path)) onNote(path) } : undefined
  const onClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a')
    const href = a?.getAttribute('href') || ''
    if (!onNote || !href.startsWith(NOTE_HREF)) return
    e.preventDefault()
    e.stopPropagation()
    onNote(decodeURIComponent(href.slice(NOTE_HREF.length)))
  }
  return (
    <div className="lk-md" onClickCapture={onClickCapture}>
      {parts.map((p, i) =>
        p.kind === 'img'
          ? <UploadImage key={i} api={api} url={p.url} alt={p.alt} />
          : p.text.trim() ? <MarkdownRenderer key={i} content={p.text} onFileOpen={onFileOpen} /> : null,
      )}
    </div>
  )
}
