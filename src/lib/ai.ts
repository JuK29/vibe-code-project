import Anthropic from '@anthropic-ai/sdk'
import type { AiReview, Attempt, Mode, Settings, Task, Track } from '../types'
import { GENERATE_SYSTEM, REVIEW_SYSTEM, generateUserPrompt, reviewUserPrompt } from './prompt'
import { uid } from './store'

const strings = { type: 'array', items: { type: 'string' } } as const

const REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['score', 'verdict', 'rubric', 'strengths', 'gaps', 'misconceptions', 'followUp'],
  properties: {
    score: { type: 'integer', description: '0 to 100' },
    verdict: { type: 'string', description: 'Two or three sentences.' },
    rubric: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['status', 'note'],
        properties: {
          status: { type: 'string', enum: ['covered', 'partial', 'missed'] },
          note: { type: 'string', description: 'One sentence pointing at the answer.' },
        },
      },
    },
    strengths: strings,
    gaps: strings,
    misconceptions: strings,
    followUp: { type: 'string' },
  },
}

const TASK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'prompt', 'minutes', 'level', 'rubric', 'reference'],
  properties: {
    title: { type: 'string' },
    prompt: { type: 'string' },
    minutes: { type: 'integer', enum: [15, 20, 25, 30, 40] },
    level: { type: 'integer', enum: [1, 2, 3] },
    rubric: strings,
    reference: { type: 'string' },
  },
}

/** Turns SDK failures into a sentence the person can act on. */
function explain(e: unknown): Error {
  if (e instanceof Anthropic.AuthenticationError) return new Error('The API key was rejected. Check it in Settings.')
  if (e instanceof Anthropic.PermissionDeniedError) return new Error('This API key is not allowed to use the selected model.')
  if (e instanceof Anthropic.RateLimitError) return new Error('Rate limited by the API. Wait a minute and try again.')
  if (e instanceof Anthropic.APIConnectionError) return new Error('Could not reach api.anthropic.com. Check your connection.')
  if (e instanceof Anthropic.APIError) return new Error(`The API returned an error (${e.status ?? 'unknown'}): ${e.message}`)
  return e instanceof Error ? e : new Error(String(e))
}

async function askJson(settings: Settings, system: string, user: string, schema: Record<string, unknown>): Promise<unknown> {
  if (!settings.apiKey) throw new Error('Add an Anthropic API key in Settings first.')
  // The key is the user's own, kept in this browser and sent only to Anthropic.
  const client = new Anthropic({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true })
  // Haiku has no server-side refusal fallback; the other models opt in.
  const withFallback = !settings.model.startsWith('claude-haiku')
  try {
    const res = await client.beta.messages.create({
      model: settings.model,
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      ...(withFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    })
    if (res.stop_reason === 'refusal') throw new Error('The model declined this request.')
    if (res.stop_reason === 'max_tokens') throw new Error('The response was cut off. Try again.')
    const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    return JSON.parse(text)
  } catch (e) {
    throw explain(e)
  }
}

export async function reviewAttempt(settings: Settings, task: Task, attempt: Attempt): Promise<AiReview> {
  const r = (await askJson(settings, REVIEW_SYSTEM, reviewUserPrompt(task, attempt), REVIEW_SCHEMA)) as Omit<AiReview, 'score' | 'model' | 'at'> & { score: number }
  return {
    ...r,
    score: Math.min(100, Math.max(0, r.score)) / 100,
    rubric: task.rubric.map((_, i) => r.rubric[i] ?? { status: 'missed', note: '' }),
    model: settings.model,
    at: Date.now(),
  }
}

export async function generateTask(settings: Settings, track: Track, mode: Mode, existingTitles: string[]): Promise<Task> {
  const t = (await askJson(settings, GENERATE_SYSTEM, generateUserPrompt(track, mode, existingTitles), TASK_SCHEMA)) as Pick<Task, 'title' | 'prompt' | 'minutes' | 'level' | 'rubric' | 'reference'>
  return { ...t, id: `custom-${uid()}`, track, mode, custom: true }
}
