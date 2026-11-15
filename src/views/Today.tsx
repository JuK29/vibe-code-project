import { actions, allTasks, findTask, loadDraft, useStore } from '../lib/store'
import {
  DAY, buildQueue, calibration, dayKey, finalScore, momentum, momentumLabel, sessionsInWeek, taskStatus, trackStats, weekStart, weekStreak,
} from '../lib/schedule'
import { TaskMeta, clock, go, pct, trackName } from '../lib/ui'

export function Today() {
  const s = useStore()
  const now = Date.now()
  const tasks = allTasks(s)
  const { attempts, settings } = s

  const queue = buildQueue(tasks, attempts, settings.tracks, now)
  const skip = s.skip.day === dayKey(now) ? s.skip.n : 0
  const task = queue.length ? queue[skip % queue.length] : undefined
  const history = task ? attempts.filter((a) => a.taskId === task.id).sort((a, b) => a.finishedAt - b.finishedAt) : []
  const last = history.at(-1)
  const status = task ? taskStatus(task, history, now) : 'new'

  const draft = loadDraft()
  const draftTask = draft ? findTask(s, draft.taskId) : undefined

  const m = momentum(attempts, now)
  const delta = m - momentum(attempts, now - 7 * DAY)
  const thisWeek = sessionsInWeek(attempts, weekStart(now))
  const streak = weekStreak(attempts, settings.weeklyGoal, now)
  const doneToday = attempts.some((a) => dayKey(a.finishedAt) === dayKey(now))
  const cal = calibration(attempts)
  const stats = trackStats(tasks, attempts).filter((t) => settings.tracks.includes(t.track))

  return (
    <div className="today">
      <section className="hero">
        <div>
          <p className="eyebrow">{doneToday ? 'Done for today' : 'Today'}</p>
          <h1>{doneToday ? 'You made something. Want another?' : 'Close the assistant. Make something.'}</h1>
        </div>

        {draft && draftTask ? (
          <article className="card session-card">
            <p className="eyebrow">In progress · {clock(draft.elapsedSec)} in</p>
            <h2>{draftTask.title}</h2>
            <TaskMeta task={draftTask} />
            <div className="row">
              <button className="primary" onClick={() => go(`/session/${draftTask.id}`)}>
                Resume writing
              </button>
            </div>
          </article>
        ) : task ? (
          <article className="card session-card">
            <p className="eyebrow">
              {status === 'due' && last
                ? `Back for another go · last time ${pct(finalScore(last) ?? 0.5)}`
                : task.freeTopic
                  ? 'From your own week'
                  : 'New to you'}
            </p>
            <h2>{task.title}</h2>
            <TaskMeta task={task} />
            <div className="row">
              <button className="primary" onClick={() => go(`/session/${task.id}`)}>
                Start session
              </button>
              <button className="ghost" onClick={actions.skipToday}>
                Give me another
              </button>
            </div>
          </article>
        ) : (
          <article className="card">
            <p>No tracks are switched on. Pick at least one in <a href="#/settings">Settings</a>.</p>
          </article>
        )}
      </section>

      <section className="grid-2">
        <article className="card">
          <p className="eyebrow">Momentum</p>
          <div className="big">
            <span className="num">{Math.round(m)}</span>
            <span className="label">{momentumLabel(m)}</span>
          </div>
          <p className="muted">
            {attempts.length === 0
              ? 'Every session adds to it. It halves each week you stay away.'
              : `${delta >= 0 ? '+' : '−'}${Math.abs(Math.round(delta))} since a week ago. It halves each week you stay away.`}
          </p>
          <div className="week">
            <div className="pips" role="img" aria-label={`${thisWeek} of ${settings.weeklyGoal} sessions this week`}>
              {Array.from({ length: Math.max(settings.weeklyGoal, thisWeek) }, (_, i) => (
                <span key={i} className={i < thisWeek ? 'pip on' : 'pip'} />
              ))}
            </div>
            <span>
              {thisWeek} of {settings.weeklyGoal} this week
              {streak > 0 && ` · ${streak}-week streak`}
            </span>
          </div>
          {cal !== null && (
            <p className="muted">
              <strong>Judgement check:</strong>{' '}
              {Math.abs(cal) < 0.08
                ? 'your gut feeling before the reveal matches your scores closely.'
                : cal > 0
                  ? `you expect to do about ${Math.round(cal * 100)} points better than you score. The gaps are where you feel sure.`
                  : `you score about ${Math.round(-cal * 100)} points better than you expect. You know more than you think.`}
            </p>
          )}
        </article>

        <article className="card">
          <p className="eyebrow">Ground covered</p>
          <ul className="tracks">
            {stats.map((t) => (
              <li key={t.track}>
                <div className="track-head">
                  <span>{trackName(t.track)}</span>
                  <span className="muted">
                    {t.attempted}/{t.total}
                  </span>
                </div>
                <div className="bar" role="img" aria-label={`${trackName(t.track)}: ${pct(t.mastery)} mastery`}>
                  <span style={{ width: pct(t.mastery) }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="muted">Bars fill with your latest score on each task, so breadth and depth both count.</p>
        </article>
      </section>

      {attempts.length === 0 && (
        <section className="how">
          <h2>How a session works</h2>
          <ol>
            <li>
              <strong>You get a task.</strong> Design a system, explain a mechanism, find the flaws in a confident proposal, run the numbers, diagnose an incident, or make a call.
            </li>
            <li>
              <strong>You write the answer yourself.</strong> A timer, an empty page, pasting switched off. Paper for sketches is fine. Looking things up is not.
            </li>
            <li>
              <strong>You judge it.</strong> First your gut feeling, then point by point against what a strong answer contains. Then, if you want, a blunt second opinion from an AI reviewer.
            </li>
            <li>
              <strong>It comes back.</strong> What went badly returns in days, what went well in weeks.
            </li>
          </ol>
        </section>
      )}
    </div>
  )
}
