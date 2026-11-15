import { findTask, useStore } from '../lib/store'
import { finalScore } from '../lib/schedule'
import { MODES } from '../types'
import { clock, download, pct, trackName, words } from '../lib/ui'

export function Journal() {
  const s = useStore()
  const rows = [...s.attempts].sort((a, b) => b.finishedAt - a.finishedAt)
  const totalWords = rows.reduce((n, a) => n + words(a.answer), 0)

  function exportMarkdown() {
    const parts = rows.map((a) => {
      const t = findTask(s, a.taskId)
      const score = finalScore(a)
      return [
        `## ${t?.title ?? a.taskId}${a.topic ? `: ${a.topic}` : ''}`,
        `*${new Date(a.finishedAt).toISOString().slice(0, 10)} · ${t ? `${trackName(t.track)} · ${MODES[t.mode].name} · ` : ''}${clock(a.durationSec)}${score !== null ? ` · ${pct(score)}` : ''}*`,
        a.answer,
        a.takeaway ? `**Carry forward:** ${a.takeaway}` : '',
      ].filter(Boolean).join('\n\n')
    })
    download('momentum-journal.md', `# Momentum journal\n\n${parts.join('\n\n---\n\n')}\n`, 'text/markdown')
  }

  if (rows.length === 0) {
    return (
      <div className="narrow">
        <h1>Journal</h1>
        <p className="muted">Everything you write in a session is kept here: your own explanations, designs and decisions, in your own words. It is empty until your first session.</p>
        <a className="button primary" href="#/">Go to today's session</a>
      </div>
    )
  }

  return (
    <div>
      <div className="head-row">
        <div>
          <h1>Journal</h1>
          <p className="muted">
            {rows.length} {rows.length === 1 ? 'session' : 'sessions'}, {totalWords.toLocaleString()} words that are entirely yours.
          </p>
        </div>
        <button onClick={exportMarkdown}>Export as Markdown</button>
      </div>
      <ul className="list journal">
        {rows.map((a) => {
          const t = findTask(s, a.taskId)
          const score = finalScore(a)
          return (
            <li key={a.id}>
              <a href={`#/review/${a.id}`}>
                <span className="title">
                  {t?.title ?? 'Deleted task'}
                  {a.topic && <span className="muted"> · {a.topic}</span>}
                </span>
                <span className="sub">
                  {new Date(a.finishedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} · {clock(a.durationSec)} · {words(a.answer)} words
                  {a.ai && ' · AI reviewed'}
                </span>
                {a.takeaway && <span className="takeaway-line">→ {a.takeaway}</span>}
              </a>
              <span className="status">{score !== null ? pct(score) : 'Ungraded'}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
