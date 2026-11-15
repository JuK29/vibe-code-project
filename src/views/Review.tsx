import { useState } from 'react'
import type { Grade } from '../types'
import { actions, findTask, useStore } from '../lib/store'
import { finalScore, nextReviewAt, selfScore, DAY } from '../lib/schedule'
import { reviewPromptForClipboard } from '../lib/prompt'
import { Md } from '../lib/md'
import { TaskMeta, clock, go, pct } from '../lib/ui'

const GRADES: { value: Exclude<Grade, null>; label: string }[] = [
  { value: 0, label: 'Missed' },
  { value: 0.5, label: 'Partly' },
  { value: 1, label: 'Nailed' },
]
const AI_STATUS = { covered: 'Covered', partial: 'Partly', missed: 'Missed' }

export function Review({ attemptId }: { attemptId: string }) {
  const s = useStore()
  const attempt = s.attempts.find((a) => a.id === attemptId)
  const task = attempt && findTask(s, attempt.taskId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  if (!attempt || !task) {
    return (
      <div className="narrow">
        <p>That session could not be found.</p>
        <a href="#/journal">Back to the journal</a>
      </div>
    )
  }

  const self = selfScore(attempt)
  const allGraded = attempt.grades.every((g) => g !== null)
  const score = finalScore(attempt)
  const gut = attempt.confidence !== null ? (attempt.confidence - 1) / 4 : null
  const history = s.attempts.filter((a) => a.taskId === task.id).sort((a, b) => a.finishedAt - b.finishedAt)
  const isLatest = history.at(-1)?.id === attempt.id
  const due = nextReviewAt(history)
  const dueDays = due !== null ? Math.max(1, Math.round((due - Date.now()) / DAY)) : null

  function grade(i: number, value: Grade) {
    const grades = attempt!.grades.map((g, j) => (j === i ? value : g))
    actions.patchAttempt(attempt!.id, { grades })
  }

  async function askAi() {
    setBusy(true)
    setError('')
    try {
      // Loaded on demand so the SDK is not part of the first page load.
      const { reviewAttempt } = await import('../lib/ai')
      const ai = await reviewAttempt(s.settings, task!, attempt!)
      actions.patchAttempt(attempt!.id, { ai })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(reviewPromptForClipboard(task!, attempt!))
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setError('Could not copy to the clipboard in this browser.')
    }
  }

  const ai = attempt.ai

  return (
    <div className="review">
      <header>
        <p className="eyebrow">
          Review · {new Date(attempt.finishedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} · {clock(attempt.durationSec)} of {task.minutes}:00
        </p>
        <h1>{task.title}</h1>
        {attempt.topic && <p className="topic">{attempt.topic}</p>}
        <TaskMeta task={task} />
      </header>

      <div className="scores">
        <div>
          <span className="k">Gut feeling</span>
          <span className="v">{gut !== null ? pct(gut) : '–'}</span>
        </div>
        <div>
          <span className="k">Your grading</span>
          <span className="v">{self !== null ? pct(self) : '–'}</span>
        </div>
        <div>
          <span className="k">AI reviewer</span>
          <span className="v">{ai ? pct(ai.score) : '–'}</span>
        </div>
      </div>

      <div className="review-cols">
        <section>
          <h2>What you wrote</h2>
          <div className="answer">{attempt.answer}</div>
          <details>
            <summary>The task</summary>
            <Md text={task.prompt} />
          </details>
        </section>

        <section>
          <h2>Grade it yourself</h2>
          <p className="muted">A strong answer contains each of these. Be as strict as you would be with someone else's work.</p>
          <ol className="rubric">
            {task.rubric.map((point, i) => (
              <li key={i}>
                <p>{point}</p>
                <div className="seg" role="group" aria-label={`Grade for point ${i + 1}`}>
                  {GRADES.map((g) => (
                    <button key={g.label} className={`g${g.value * 2}`} aria-pressed={attempt.grades[i] === g.value} onClick={() => grade(i, attempt.grades[i] === g.value ? null : g.value)}>
                      {g.label}
                    </button>
                  ))}
                </div>
                {ai?.rubric[i] && (
                  <p className={`ai-note ${ai.rubric[i].status}`}>
                    <strong>Reviewer: {AI_STATUS[ai.rubric[i].status]}.</strong> {ai.rubric[i].note}
                  </p>
                )}
              </li>
            ))}
          </ol>

          <details className="reference">
            <summary>Reference notes{!allGraded && ' (grade first, then compare)'}</summary>
            <Md text={task.reference} />
          </details>
        </section>
      </div>

      <section className="card ai">
        <h2>Second opinion</h2>
        {ai ? (
          <>
            <p className="verdict">{ai.verdict}</p>
            {self !== null && Math.abs(self - ai.score) >= 0.15 && (
              <p className="callout">
                You gave yourself {pct(self)}; the reviewer says {pct(ai.score)}.{' '}
                {self > ai.score ? 'Look at where you were generous.' : 'You were harder on yourself than you needed to be.'}
              </p>
            )}
            <div className="grid-3">
              <AiList title="Strong" items={ai.strengths} />
              <AiList title="Missing" items={ai.gaps} />
              <AiList title="Wrong" items={ai.misconceptions} empty="Nothing incorrect found." />
            </div>
            {ai.followUp && (
              <div className="followup">
                <p className="eyebrow">Chew on this next</p>
                <p>{ai.followUp}</p>
              </div>
            )}
            <p className="muted small">
              Reviewed by {ai.model}. It can be wrong too; where you disagree, look it up.{' '}
              <button className="link" onClick={askAi} disabled={busy}>
                {busy ? 'Reviewing…' : 'Review again'}
              </button>
            </p>
          </>
        ) : (
          <>
            <p className="muted">
              The writing was yours. Now an AI reviewer can check it against the rubric, point at gaps and errors, and ask the follow-up question an interviewer would. It will not rewrite your answer.
            </p>
            <div className="row">
              {s.settings.apiKey ? (
                <button className="primary" onClick={askAi} disabled={busy}>
                  {busy ? 'Reviewing… this takes up to a minute' : 'Get AI review'}
                </button>
              ) : (
                <a className="button" href="#/settings">
                  Add an API key to review here
                </a>
              )}
              <button className="ghost" onClick={copyPrompt}>
                {copied ? 'Copied' : 'Copy review prompt'}
              </button>
            </div>
            {!s.settings.apiKey && <p className="muted small">No key? Copy the prompt and paste it into whichever assistant you use.</p>}
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      <section className="takeaway">
        <label className="field">
          <span>One thing to carry forward</span>
          <textarea
            rows={2}
            defaultValue={attempt.takeaway}
            onBlur={(e) => actions.patchAttempt(attempt.id, { takeaway: e.target.value.trim() })}
            placeholder="What will you do differently next time? What do you need to look up?"
          />
        </label>
        <div className="row">
          <button className="primary" onClick={() => go('/')}>
            Done
          </button>
          {score !== null && isLatest && dueDays !== null && !task.freeTopic && (
            <span className="muted">
              This one comes back in about {dueDays} {dueDays === 1 ? 'day' : 'days'}.
            </span>
          )}
        </div>
      </section>
    </div>
  )
}

function AiList({ title, items, empty = 'Nothing noted.' }: { title: string; items: string[]; empty?: string }) {
  return (
    <div>
      <h3>{title}</h3>
      {items.length ? (
        <ul>
          {items.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      ) : (
        <p className="muted">{empty}</p>
      )}
    </div>
  )
}
