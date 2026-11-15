import { useState } from 'react'
import type { Mode, Track } from '../types'
import { MODES, TRACKS } from '../types'
import { actions, allTasks, useStore } from '../lib/store'
import { finalScore, taskStatus } from '../lib/schedule'
import { go, pct, trackName } from '../lib/ui'

const MODE_IDS = Object.keys(MODES) as Mode[]

export function Library() {
  const s = useStore()
  const now = Date.now()
  const [track, setTrack] = useState<Track | 'all'>('all')
  const [mode, setMode] = useState<Mode | 'all'>('all')
  const [genTrack, setGenTrack] = useState<Track>('system-design')
  const [genMode, setGenMode] = useState<Mode>('design')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const tasks = allTasks(s)
  const shown = tasks.filter((t) => (track === 'all' || t.track === track) && (mode === 'all' || t.mode === mode))

  async function generate() {
    setBusy(true)
    setError('')
    try {
      const { generateTask } = await import('../lib/ai')
      const t = await generateTask(s.settings, genTrack, genMode, tasks.filter((x) => x.track === genTrack).map((x) => x.title))
      actions.addTask(t)
      go(`/session/${t.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h1>Library</h1>
      <p className="muted">Every task, if you would rather choose than be handed one.</p>

      <div className="filters">
        <label>
          Track
          <select value={track} onChange={(e) => setTrack(e.target.value as Track | 'all')}>
            <option value="all">All tracks</option>
            {TRACKS.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>
        <label>
          Type
          <select value={mode} onChange={(e) => setMode(e.target.value as Mode | 'all')}>
            <option value="all">All types</option>
            {MODE_IDS.map((m) => (
              <option key={m} value={m}>{MODES[m].name}</option>
            ))}
          </select>
        </label>
      </div>

      <ul className="list">
        {shown.map((t) => {
          const history = s.attempts.filter((a) => a.taskId === t.id).sort((a, b) => a.finishedAt - b.finishedAt)
          const last = history.at(-1)
          const status = taskStatus(t, history, now)
          const lastScore = last ? finalScore(last) : null
          return (
            <li key={t.id}>
              <a href={`#/session/${t.id}`}>
                <span className="title">{t.title}</span>
                <span className="sub">
                  <span className={`chip mode-${t.mode}`}>{MODES[t.mode].name}</span>
                  {trackName(t.track)} · {t.minutes} min · level {t.level}
                  {t.custom && ' · generated'}
                </span>
              </a>
              <span className={`status ${last ? status : 'new'}`}>
                {!last ? 'New' : status === 'due' ? `Due · ${lastScore !== null ? pct(lastScore) : 'ungraded'}` : lastScore !== null ? pct(lastScore) : 'Ungraded'}
              </span>
              {t.custom && history.length === 0 && (
                <button className="link" onClick={() => actions.deleteTask(t.id)} aria-label={`Delete ${t.title}`}>
                  Delete
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {shown.length === 0 && <p className="muted">No tasks match that combination.</p>}

      <section className="card generate">
        <h2>Run out? Have a new one written</h2>
        <p className="muted">
          Writing tasks is the one job handed to the AI here: a fresh scenario with its own rubric, in the track and type you choose. Needs an API key.
        </p>
        <div className="filters">
          <label>
            Track
            <select value={genTrack} onChange={(e) => setGenTrack(e.target.value as Track)}>
              {TRACKS.filter((t) => t.id !== 'craft').map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label>
            Type
            <select value={genMode} onChange={(e) => setGenMode(e.target.value as Mode)}>
              {MODE_IDS.map((m) => (
                <option key={m} value={m}>{MODES[m].name}</option>
              ))}
            </select>
          </label>
          {s.settings.apiKey ? (
            <button className="primary" onClick={generate} disabled={busy}>
              {busy ? 'Writing… up to a minute' : 'Write me a task'}
            </button>
          ) : (
            <a className="button" href="#/settings">Add an API key</a>
          )}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    </div>
  )
}
