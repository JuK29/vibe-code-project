export type Track = 'system-design' | 'networking' | 'distributed' | 'data' | 'reliability' | 'craft'
export type Mode = 'design' | 'explain' | 'critique' | 'estimate' | 'diagnose' | 'decide'

export interface Task {
  id: string
  track: Track
  mode: Mode
  level: 1 | 2 | 3
  minutes: number
  title: string
  /** The brief. Light markdown: paragraphs, "- " lists, "> " quotes, **bold**, `code`. */
  prompt: string
  /** What a strong answer covers. Each point is graded missed / partly / nailed. */
  rubric: string[]
  /** Model answer notes, shown only after the attempt is submitted. */
  reference: string
  /** Set on repeatable tasks where you bring your own subject; the value labels the input. */
  freeTopic?: string
  /** Generated with the AI task writer rather than shipped with the app. */
  custom?: boolean
}

export type Grade = 0 | 0.5 | 1 | null

export interface AiReview {
  /** 0..1 */
  score: number
  verdict: string
  rubric: { status: 'covered' | 'partial' | 'missed'; note: string }[]
  strengths: string[]
  gaps: string[]
  misconceptions: string[]
  followUp: string
  model: string
  at: number
}

export interface Attempt {
  id: string
  taskId: string
  topic?: string
  finishedAt: number
  durationSec: number
  answer: string
  /** 1..5, given before the rubric is revealed. */
  confidence: number | null
  grades: Grade[]
  takeaway: string
  ai?: AiReview
}

export interface Settings {
  weeklyGoal: number
  tracks: Track[]
  apiKey: string
  model: string
}

export interface AppState {
  version: 1
  settings: Settings
  attempts: Attempt[]
  customTasks: Task[]
  /** "Give me another" offset into today's queue. */
  skip: { day: string; n: number }
}

export const TRACKS: { id: Track; name: string; blurb: string }[] = [
  { id: 'system-design', name: 'System design', blurb: 'Shape a system from requirements to trade-offs.' },
  { id: 'networking', name: 'Networking', blurb: 'What actually happens on the wire.' },
  { id: 'distributed', name: 'Distributed systems', blurb: 'Consistency, consensus, time and failure.' },
  { id: 'data', name: 'Data & storage', blurb: 'Indexes, engines, transactions, scale.' },
  { id: 'reliability', name: 'Reliability', blurb: 'Overload, rollouts, SLOs, incidents.' },
  { id: 'craft', name: 'Your own work', blurb: 'Teach back and defend what crossed your desk.' },
]

export const MODES: Record<Mode, { name: string; verb: string; skeleton: string[] }> = {
  design: {
    name: 'Design',
    verb: 'Design it',
    skeleton: ['Requirements & scope', 'Rough numbers', 'API', 'Data model', 'Architecture & request flow', 'Failure modes', 'Trade-offs you chose'],
  },
  explain: {
    name: 'Explain',
    verb: 'Explain it',
    skeleton: ['The problem it solves', 'How it works, step by step', 'A concrete example', 'Where it breaks or costs you', 'The common misconception'],
  },
  critique: {
    name: 'Critique',
    verb: 'Find the flaws',
    skeleton: ['What it gets right', 'Each flaw: what goes wrong, and when', 'Severity order', 'What you would do instead', 'Questions you would ask the author'],
  },
  estimate: {
    name: 'Estimate',
    verb: 'Run the numbers',
    skeleton: ['Assumptions', 'The arithmetic, step by step', 'Peak vs average', 'Sanity check', 'What the number means for the design'],
  },
  diagnose: {
    name: 'Diagnose',
    verb: 'Find the cause',
    skeleton: ['What the symptoms rule in and out', 'Hypotheses, most likely first', 'How to confirm or kill each one', 'The fix', 'How to stop it recurring'],
  },
  decide: {
    name: 'Decide',
    verb: 'Make the call',
    skeleton: ['Context & constraints', 'Options considered', 'Decision', 'Consequences: what gets worse', 'When you would revisit'],
  },
}
