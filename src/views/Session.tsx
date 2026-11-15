import { useEffect, useRef, useState } from 'react'
import { actions, findTask, loadDraft, saveDraft, uid, useStore } from '../lib/store'
import { MODES } from '../types'
import { Md } from '../lib/md'
import { TaskMeta, clock, go, words } from '../lib/ui'

const CONFIDENCE = ['Lost', 'Shaky', 'Half of it', 'Solid', 'Nailed it']
const MIN_WORDS = 30

export function Session({ taskId }: { taskId: string }) {
  const s = useStore()
  const task = findTask(s, taskId)
  const saved = useRef(loadDraft()).current
  const resumed = saved?.taskId === taskId ? saved : null

  const [phase, setPhase] = useState<'brief' | 'write' | 'confidence'>(resumed ? 'write' : 'brief')
  const [topic, setTopic] = useState(resumed?.topic ?? '')
  const [answer, setAnswer] = useState(resumed?.answer ?? '')
  const [elapsed, setElapsed] = useState(resumed?.elapsedSec ?? 0)
  const [pasteNote, setPasteNote] = useState(false)

  // The clock only runs while the page is in front of you.
  useEffect(() => {
    if (phase !== 'write') return
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') setElapsed((e) => e + 1)
    }, 1000)
    return () => clearInterval(id)
  }, [phase])

  useEffect(() => {
    if (phase !== 'brief') saveDraft({ taskId, topic, answer, elapsedSec: elapsed })
  }, [phase, taskId, topic, answer, elapsed])

  useEffect(() => {
    if (!pasteNote) return
    const id = setTimeout(() => setPasteNote(false), 4000)
    return () => clearTimeout(id)
  }, [pasteNote])

  if (!task) {
    return (
      <div className="narrow">
        <p>That task no longer exists.</p>
        <a href="#/">Back to today</a>
      </div>
    )
  }

  const block = (e: React.SyntheticEvent) => {
    e.preventDefault()
    setPasteNote(true)
  }
  const count = words(answer)
  const over = elapsed > task.minutes * 60

  function discard() {
    if (answer.trim() && !window.confirm('Discard what you have written?')) return
    saveDraft(null)
    go('/')
  }

  function finish(confidence: number) {
    const id = uid()
    actions.saveAttempt({
      id,
      taskId,
      topic: topic.trim() || undefined,
      finishedAt: Date.now(),
      durationSec: elapsed,
      answer: answer.trim(),
      confidence,
      grades: task!.rubric.map(() => null),
      takeaway: '',
    })
    saveDraft(null)
    go(`/review/${id}`)
  }

  if (phase === 'brief') {
    const otherDraft = saved && saved.taskId !== taskId
    return (
      <div className="narrow">
        <p className="eyebrow">{MODES[task.mode].verb}</p>
        <h1>{task.title}</h1>
        <TaskMeta task={task} />
        <div className="card brief">
          <Md text={task.prompt} />
        </div>
        {task.freeTopic && (
          <label className="field">
            <span>Your subject</span>
            <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={task.freeTopic} autoFocus />
          </label>
        )}
        <ul className="rules">
          <li>No assistant, no search, no docs. Paper and pen are welcome.</li>
          <li>Pasting into the answer is switched off.</li>
          <li>
            Aim for {task.minutes} minutes. The clock is a guide; it will not cut you off.
          </li>
          <li>Being wrong on the page is the point. You will see what a strong answer contains afterwards.</li>
        </ul>
        {otherDraft && <p className="warn">Starting this will replace the unfinished answer you have on another task.</p>}
        <div className="row">
          <button className="primary" disabled={!!task.freeTopic && !topic.trim()} onClick={() => setPhase('write')}>
            Start the clock
          </button>
          <a className="ghost button" href="#/">
            Not now
          </a>
        </div>
      </div>
    )
  }

  if (phase === 'confidence') {
    return (
      <div className="narrow">
        <p className="eyebrow">Before you see anything</p>
        <h1>How did that go?</h1>
        <p className="muted">Commit to a gut feeling first. Comparing it with the result is how your judgement gets recalibrated.</p>
        <div className="confidence">
          {CONFIDENCE.map((label, i) => (
            <button key={label} onClick={() => finish(i + 1)}>
              <span className="n">{i + 1}</span>
              {label}
            </button>
          ))}
        </div>
        <button className="ghost" onClick={() => setPhase('write')}>
          Wait, back to writing
        </button>
      </div>
    )
  }

  return (
    <div className="writing">
      <div className="write-bar">
        <span className={over ? 'timer over' : 'timer'} aria-label="Time spent">
          {clock(elapsed)} <span className="muted">/ {task.minutes}:00</span>
        </span>
        <span className="muted">{count} words</span>
        <span className="spacer" />
        <button className="ghost" onClick={discard}>
          Discard
        </button>
        <button className="primary" disabled={count < MIN_WORDS} title={count < MIN_WORDS ? `Write at least ${MIN_WORDS} words first` : undefined} onClick={() => setPhase('confidence')}>
          I'm done
        </button>
      </div>

      <div className="write-cols">
        <aside>
          <h2>{task.title}</h2>
          {topic && <p className="topic">{topic}</p>}
          <Md text={task.prompt} />
          <details>
            <summary>Stuck on where to start?</summary>
            <p className="muted">One way to structure it. Ignore it if you have your own.</p>
            <ol>
              {MODES[task.mode].skeleton.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ol>
          </details>
        </aside>
        <div className="page">
          <textarea
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onPaste={block}
            onDrop={block}
            placeholder="Start anywhere. Your words only."
            aria-label="Your answer"
            spellCheck
            autoFocus
          />
          <p className={pasteNote ? 'toast show' : 'toast'} role="status">
            {pasteNote && 'Pasting is off here. Type it out; that is the exercise.'}
          </p>
        </div>
      </div>
    </div>
  )
}
