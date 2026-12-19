import { MarkdownRenderer, Skeleton } from '@kirocrew/app-sdk/ui'
import { useEffect, useMemo, useState } from 'react'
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

export function LinearMarkdown({ api, content }: { api: LinearApi; content: string }) {
  const parts = useMemo(() => splitUploadImages(content), [content])
  return (
    <>
      {parts.map((p, i) =>
        p.kind === 'img'
          ? <UploadImage key={i} api={api} url={p.url} alt={p.alt} />
          : p.text.trim() ? <MarkdownRenderer key={i} content={p.text} /> : null,
      )}
    </>
  )
}
