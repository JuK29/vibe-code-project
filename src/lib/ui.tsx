import { useEffect, useState } from 'react'
import type { Task } from '../types'
import { MODES, TRACKS } from '../types'

export function useRoute(): string {
  const read = () => window.location.hash.slice(1) || '/'
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const onChange = () => {
      setRoute(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

export function go(path: string): void {
  window.location.hash = path
}

export const pct = (x: number) => `${Math.round(x * 100)}%`

export function clock(sec: number): string {
  const m = Math.floor(sec / 60)
  return `${m}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
}

export function words(s: string): number {
  const t = s.trim()
  return t ? t.split(/\s+/).length : 0
}

export const trackName = (id: string) => TRACKS.find((t) => t.id === id)?.name ?? id

export function TaskMeta({ task }: { task: Task }) {
  return (
    <div className="meta">
      <span className={`chip mode-${task.mode}`}>{MODES[task.mode].name}</span>
      <span>{trackName(task.track)}</span>
      <span>{task.minutes} min</span>
      <span aria-label={`Level ${task.level} of 3`} title={`Level ${task.level} of 3`}>
        {'●'.repeat(task.level)}
        {'○'.repeat(3 - task.level)}
      </span>
    </div>
  )
}

export function download(filename: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
