import { useSyncExternalStore } from 'react'
import type { AppState, Attempt, Settings, Task } from '../types'
import { TRACKS } from '../types'
import { TASKS } from '../content'
import { dayKey } from './schedule'

const KEY = 'momentum:v1'
const DRAFT_KEY = 'momentum:draft'

export const MODELS = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
]

function defaults(): AppState {
  return {
    version: 1,
    settings: { weeklyGoal: 3, tracks: TRACKS.map((t) => t.id), apiKey: '', model: MODELS[0].id },
    attempts: [],
    customTasks: [],
    skip: { day: '', n: 0 },
  }
}

/** Accepts anything shaped like a saved state; throws if it is not one. */
export function parseState(raw: unknown): AppState {
  const d = defaults()
  if (!raw || typeof raw !== 'object') throw new Error('Not a Momentum backup.')
  const r = raw as Partial<AppState>
  if (r.version !== 1 || !Array.isArray(r.attempts)) throw new Error('Not a Momentum backup.')
  return {
    version: 1,
    settings: { ...d.settings, ...r.settings },
    attempts: r.attempts,
    customTasks: Array.isArray(r.customTasks) ? r.customTasks : [],
    skip: r.skip ?? d.skip,
  }
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return parseState(JSON.parse(raw))
  } catch {
    // Unreadable storage: start clean rather than crash. Nothing is overwritten until the first change.
  }
  return defaults()
}

let state = load()
const listeners = new Set<() => void>()

export function getState(): AppState {
  return state
}

export function update(fn: (s: AppState) => AppState): void {
  state = fn(state)
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Storage full or blocked; the session keeps working in memory.
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useStore(): AppState {
  return useSyncExternalStore(subscribe, getState)
}

export function allTasks(s: AppState): Task[] {
  return [...TASKS, ...s.customTasks]
}

export function findTask(s: AppState, id: string): Task | undefined {
  return allTasks(s).find((t) => t.id === id)
}

export const actions = {
  saveAttempt(a: Attempt) {
    update((s) => ({ ...s, attempts: [...s.attempts.filter((x) => x.id !== a.id), a] }))
  },
  patchAttempt(id: string, patch: Partial<Attempt>) {
    update((s) => ({ ...s, attempts: s.attempts.map((a) => (a.id === id ? { ...a, ...patch } : a)) }))
  },
  deleteAttempt(id: string) {
    update((s) => ({ ...s, attempts: s.attempts.filter((a) => a.id !== id) }))
  },
  settings(patch: Partial<Settings>) {
    update((s) => ({ ...s, settings: { ...s.settings, ...patch } }))
  },
  addTask(t: Task) {
    update((s) => ({ ...s, customTasks: [...s.customTasks, t] }))
  },
  deleteTask(id: string) {
    update((s) => ({ ...s, customTasks: s.customTasks.filter((t) => t.id !== id) }))
  },
  skipToday() {
    const day = dayKey(Date.now())
    update((s) => ({ ...s, skip: { day, n: s.skip.day === day ? s.skip.n + 1 : 1 } }))
  },
  replace(next: AppState) {
    update(() => next)
  },
  reset() {
    update(() => defaults())
  },
}

/** The answer in progress. Kept apart from the main state so per-keystroke saves stay cheap. */
export interface Draft {
  taskId: string
  topic: string
  answer: string
  elapsedSec: number
}

export function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    return raw ? (JSON.parse(raw) as Draft) : null
  } catch {
    return null
  }
}

export function saveDraft(d: Draft | null): void {
  try {
    if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    else localStorage.removeItem(DRAFT_KEY)
  } catch {
    // Ignore: the draft still lives in component state.
  }
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}
