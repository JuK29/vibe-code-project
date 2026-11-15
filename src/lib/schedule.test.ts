import { describe, expect, it } from 'vitest'
import type { Attempt, Task } from '../types'
import { TASKS } from '../content'
import { DAY, buildQueue, calibration, finalScore, momentum, nextReviewAt, selfScore, taskStatus, weekStart, weekStreak } from './schedule'

const NOW = new Date(2026, 10, 18, 12).getTime() // a Wednesday

function attempt(taskId: string, daysAgo: number, score: number, confidence: number | null = null): Attempt {
  return { id: `${taskId}-${daysAgo}`, taskId, finishedAt: NOW - daysAgo * DAY, durationSec: 600, answer: 'x', confidence, grades: [score as 0 | 0.5 | 1], takeaway: '' }
}

const task = (id: string, track: Task['track'], level: Task['level'] = 1): Task => ({ id, track, mode: 'explain', level, minutes: 15, title: id, prompt: '', rubric: ['a'], reference: '' })

describe('scores', () => {
  it('averages graded points and ignores ungraded ones', () => {
    expect(selfScore({ ...attempt('a', 0, 1), grades: [1, 0.5, null, 0] })).toBe(0.5)
    expect(selfScore({ ...attempt('a', 0, 1), grades: [null, null] })).toBeNull()
  })
  it('prefers the AI score when there is one', () => {
    const ai = { score: 0.4, verdict: '', rubric: [], strengths: [], gaps: [], misconceptions: [], followUp: '', model: 'm', at: 0 }
    expect(finalScore({ ...attempt('a', 0, 1), ai })).toBe(0.4)
  })
})

describe('review spacing', () => {
  it('brings weak attempts back sooner than strong ones', () => {
    expect(nextReviewAt([attempt('a', 0, 0)])).toBe(NOW + 2 * DAY)
    expect(nextReviewAt([attempt('a', 0, 0.5)])).toBe(NOW + 4 * DAY)
    expect(nextReviewAt([attempt('a', 0, 1)])).toBe(NOW + 10 * DAY)
  })
  it('stretches the interval with each consecutive pass, and resets after a miss', () => {
    expect(nextReviewAt([attempt('a', 20, 1), attempt('a', 0, 1)])).toBe(NOW + 25 * DAY)
    expect(nextReviewAt([attempt('a', 40, 1), attempt('a', 20, 0), attempt('a', 0, 1)])).toBe(NOW + 10 * DAY)
  })
  it('reports status', () => {
    const t = task('a', 'data')
    expect(taskStatus(t, [], NOW)).toBe('new')
    expect(taskStatus(t, [attempt('a', 1, 0)], NOW)).toBe('done')
    expect(taskStatus(t, [attempt('a', 3, 0)], NOW)).toBe('due')
  })
  it('offers bring-your-own-topic tasks again after a week', () => {
    const t = { ...task('f', 'craft'), freeTopic: 'x' }
    expect(taskStatus(t, [attempt('f', 3, 0)], NOW)).toBe('done')
    expect(taskStatus(t, [attempt('f', 8, 1)], NOW)).toBe('new')
  })
})

describe('queue', () => {
  const tasks = [task('d1', 'data'), task('d2', 'data', 2), task('n1', 'networking'), task('n2', 'networking', 3)]
  const all: Task['track'][] = ['data', 'networking']

  it('puts a weak, due review first', () => {
    const q = buildQueue(tasks, [attempt('n2', 5, 0.5)], all, NOW)
    expect(q[0].id).toBe('n2')
  })
  it('rotates new tasks across tracks, least practised track first, easiest first', () => {
    const q = buildQueue(tasks, [attempt('d1', 1, 1)], all, NOW)
    expect(q.map((t) => t.id)).toEqual(['n1', 'd2', 'n2', 'd1'])
  })
  it('only draws from the tracks switched on', () => {
    const q = buildQueue(tasks, [], ['data'], NOW)
    expect(q.map((t) => t.id)).toEqual(['d1', 'd2'])
  })
  it('contains every task exactly once', () => {
    const q = buildQueue(tasks, [attempt('d1', 30, 1), attempt('n1', 3, 0)], all, NOW)
    expect([...q.map((t) => t.id)].sort()).toEqual(['d1', 'd2', 'n1', 'n2'])
  })
})

describe('momentum', () => {
  it('is zero at rest and halves after a week away', () => {
    expect(momentum([], NOW)).toBe(0)
    const a = [attempt('a', 0, 1)]
    expect(momentum(a, NOW)).toBeCloseTo(15)
    expect(momentum(a, NOW + 7 * DAY)).toBeCloseTo(7.5)
  })
  it('rewards a good session more than a poor one', () => {
    expect(momentum([attempt('a', 0, 1)], NOW)).toBeGreaterThan(momentum([attempt('a', 0, 0)], NOW))
  })
})

describe('weeks', () => {
  it('starts weeks on Monday', () => {
    expect(new Date(weekStart(NOW)).getDay()).toBe(1)
    expect(weekStart(NOW)).toBeLessThanOrEqual(NOW)
  })
  it('counts consecutive weeks that met the goal, not breaking on an unfinished current week', () => {
    const lastWeek = [attempt('a', 7, 1), attempt('b', 8, 1)]
    expect(weekStreak(lastWeek, 2, NOW)).toBe(1)
    expect(weekStreak([...lastWeek, attempt('c', 0, 1), attempt('d', 1, 1)], 2, NOW)).toBe(2)
    expect(weekStreak([attempt('a', 15, 1), attempt('b', 16, 1)], 2, NOW)).toBe(0)
  })
})

describe('calibration', () => {
  it('needs a few sessions before it says anything', () => {
    expect(calibration([attempt('a', 0, 1, 5)])).toBeNull()
  })
  it('is positive when confidence runs ahead of results', () => {
    const rows = [attempt('a', 3, 0.5, 5), attempt('b', 2, 0.5, 5), attempt('c', 1, 0.5, 5)]
    expect(calibration(rows)).toBeCloseTo(0.5)
  })
})

describe('task bank', () => {
  it('has unique ids and complete tasks', () => {
    expect(new Set(TASKS.map((t) => t.id)).size).toBe(TASKS.length)
    for (const t of TASKS) {
      expect(t.rubric.length, t.id).toBeGreaterThanOrEqual(5)
      expect(t.prompt.length, t.id).toBeGreaterThan(100)
      expect(t.reference.length, t.id).toBeGreaterThan(300)
    }
  })
})
