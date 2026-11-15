import type { Attempt, Task, Track } from '../types'
import { TRACKS } from '../types'

export const DAY = 86_400_000
const HALF_LIFE_DAYS = 7
const PASS = 0.7
/** Bring-your-own-topic tasks come back around after this long. */
const FREE_TOPIC_COOLDOWN = 7 * DAY

export function selfScore(a: Attempt): number | null {
  const graded = a.grades.filter((g): g is 0 | 0.5 | 1 => g !== null)
  if (graded.length === 0) return null
  return graded.reduce((s: number, g) => s + g, 0) / graded.length
}

/** An AI review, when present, overrides the self-grade. */
export function finalScore(a: Attempt): number | null {
  return a.ai ? a.ai.score : selfScore(a)
}

export function dayKey(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Local Monday 00:00 of the week containing t. */
export function weekStart(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

function previousWeekStart(ws: number): number {
  // Step via the calendar, not by 7×24h, so DST changes do not drift the boundary.
  return weekStart(ws - DAY)
}

function byTask(attempts: Attempt[]): Map<string, Attempt[]> {
  const m = new Map<string, Attempt[]>()
  for (const a of [...attempts].sort((x, y) => x.finishedAt - y.finishedAt)) {
    const list = m.get(a.taskId)
    if (list) list.push(a)
    else m.set(a.taskId, [a])
  }
  return m
}

/**
 * When a task should come back. Weak attempts return quickly; each consecutive
 * pass pushes the next review further out (10, 25, 62… days).
 */
export function nextReviewAt(history: Attempt[]): number | null {
  if (history.length === 0) return null
  const last = history[history.length - 1]
  const score = finalScore(last) ?? 0.5
  let days: number
  if (score < 0.5) days = 2
  else if (score < PASS) days = 4
  else {
    let streak = 0
    for (let i = history.length - 1; i >= 0 && (finalScore(history[i]) ?? 0.5) >= PASS; i--) streak++
    days = 10 * Math.pow(2.5, streak - 1)
  }
  return last.finishedAt + days * DAY
}

export type TaskStatus = 'new' | 'due' | 'done'

export function taskStatus(task: Task, history: Attempt[], now: number): TaskStatus {
  if (history.length === 0) return 'new'
  const last = history[history.length - 1]
  if (task.freeTopic) return now - last.finishedAt >= FREE_TOPIC_COOLDOWN ? 'new' : 'done'
  const due = nextReviewAt(history)
  return due !== null && due <= now ? 'due' : 'done'
}

/**
 * The order in which tasks should be offered. First anything due that went
 * badly last time, then unseen tasks rotated across the tracks practised least
 * recently, then due reviews that went well, then everything else, oldest first.
 */
export function buildQueue(tasks: Task[], attempts: Attempt[], tracks: Track[], now: number): Task[] {
  const pool = tasks.filter((t) => tracks.includes(t.track))
  const hist = byTask(attempts)
  const h = (t: Task) => hist.get(t.id) ?? []
  const lastAt = (t: Task) => h(t).at(-1)?.finishedAt ?? 0
  const lastScore = (t: Task) => {
    const last = h(t).at(-1)
    return last ? (finalScore(last) ?? 0.5) : 0
  }

  const weakDue: Task[] = []
  const strongDue: Task[] = []
  const fresh: Task[] = []
  const rest: Task[] = []
  for (const t of pool) {
    const s = taskStatus(t, h(t), now)
    if (s === 'new') fresh.push(t)
    else if (s === 'due') (lastScore(t) < PASS ? weakDue : strongDue).push(t)
    else rest.push(t)
  }
  const overdueFirst = (a: Task, b: Task) => (nextReviewAt(h(a)) ?? 0) - (nextReviewAt(h(b)) ?? 0)
  weakDue.sort(overdueFirst)
  strongDue.sort(overdueFirst)
  rest.sort((a, b) => lastAt(a) - lastAt(b))

  // Rotate unseen tasks across tracks, least-practised track first.
  const taskTrack = new Map(tasks.map((t) => [t.id, t.track]))
  const recent = new Map<Track, number>()
  for (const a of attempts) {
    const tr = taskTrack.get(a.taskId)
    if (tr && now - a.finishedAt < 30 * DAY) recent.set(tr, (recent.get(tr) ?? 0) + 1)
  }
  const order = TRACKS.map((t) => t.id)
  const trackOrder = [...tracks].sort(
    (a, b) => (recent.get(a) ?? 0) - (recent.get(b) ?? 0) || order.indexOf(a) - order.indexOf(b),
  )
  const lanes = trackOrder.map((tr) => fresh.filter((t) => t.track === tr).sort((a, b) => a.level - b.level))
  const rotated: Task[] = []
  for (let i = 0; lanes.some((l) => i < l.length); i++) {
    for (const lane of lanes) if (i < lane.length) rotated.push(lane[i])
  }

  return [...weakDue, ...rotated, ...strongDue, ...rest]
}

/**
 * Momentum: every session adds 5–15 points depending on how it went, and the
 * total halves every week you stay away. Three decent sessions a week settles
 * around 50.
 */
export function momentum(attempts: Attempt[], now: number): number {
  let m = 0
  for (const a of attempts) {
    if (a.finishedAt > now) continue
    const points = 10 * (0.5 + (finalScore(a) ?? 0.5))
    m += points * Math.pow(0.5, (now - a.finishedAt) / DAY / HALF_LIFE_DAYS)
  }
  return m
}

export function momentumLabel(m: number): string {
  if (m < 3) return 'At rest'
  if (m < 15) return 'Starting to roll'
  if (m < 35) return 'Moving'
  if (m < 55) return 'Carrying speed'
  return 'Hard to stop'
}

export function sessionsInWeek(attempts: Attempt[], ws: number): number {
  return attempts.filter((a) => weekStart(a.finishedAt) === ws).length
}

/** Consecutive weeks that met the goal, counting this week only once it has. */
export function weekStreak(attempts: Attempt[], goal: number, now: number): number {
  let ws = weekStart(now)
  let streak = 0
  if (sessionsInWeek(attempts, ws) >= goal) streak++
  for (;;) {
    ws = previousWeekStart(ws)
    if (sessionsInWeek(attempts, ws) >= goal) streak++
    else return streak
  }
}

export interface TrackStat {
  track: Track
  total: number
  attempted: number
  /** Mean of the latest score per task, unattempted tasks counting as zero. */
  mastery: number
}

export function trackStats(tasks: Task[], attempts: Attempt[]): TrackStat[] {
  const hist = byTask(attempts)
  return TRACKS.map(({ id }) => {
    const mine = tasks.filter((t) => t.track === id)
    let attempted = 0
    let sum = 0
    for (const t of mine) {
      const last = hist.get(t.id)?.at(-1)
      if (!last) continue
      attempted++
      sum += finalScore(last) ?? 0.5
    }
    return { track: id, total: mine.length, attempted, mastery: mine.length ? sum / mine.length : 0 }
  })
}

/**
 * How far your gut feeling before the reveal sits from the score afterwards,
 * over the last 20 scored sessions. Positive means overconfident. Null until
 * there are at least 3 sessions to go on.
 */
export function calibration(attempts: Attempt[]): number | null {
  const rows = attempts
    .filter((a) => a.confidence !== null && finalScore(a) !== null)
    .sort((a, b) => a.finishedAt - b.finishedAt)
    .slice(-20)
  if (rows.length < 3) return null
  const gap = rows.reduce((s, a) => s + ((a.confidence! - 1) / 4 - finalScore(a)!), 0) / rows.length
  return gap
}
