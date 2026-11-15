import { useRef, useState } from 'react'
import { TRACKS } from '../types'
import { MODELS, actions, getState, parseState, useStore } from '../lib/store'
import { download } from '../lib/ui'

export function Settings() {
  const s = useStore()
  const { settings } = s
  const file = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')

  function toggleTrack(id: (typeof TRACKS)[number]['id']) {
    const on = settings.tracks.includes(id)
    const next = on ? settings.tracks.filter((t) => t !== id) : [...settings.tracks, id]
    if (next.length) actions.settings({ tracks: next })
  }

  function exportData() {
    // The API key stays out of backups.
    const { apiKey: _omit, ...rest } = getState().settings
    download('momentum-backup.json', JSON.stringify({ ...getState(), settings: rest }, null, 2), 'application/json')
  }

  async function importData(f: File) {
    try {
      const next = parseState(JSON.parse(await f.text()))
      if (!window.confirm(`Replace everything here with this backup (${next.attempts.length} sessions)?`)) return
      actions.replace({ ...next, settings: { ...next.settings, apiKey: next.settings.apiKey || settings.apiKey } })
      setMessage('Backup restored.')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'That file could not be read.')
    }
  }

  function reset() {
    if (window.confirm(`Delete all ${s.attempts.length} sessions and settings from this browser? This cannot be undone.`)) {
      actions.reset()
      setMessage('Everything was cleared.')
    }
  }

  return (
    <div className="narrow settings">
      <h1>Settings</h1>

      <section>
        <h2>Rhythm</h2>
        <label className="field inline">
          <span>Sessions per week</span>
          <select value={settings.weeklyGoal} onChange={(e) => actions.settings({ weeklyGoal: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <p className="muted">Three is enough to keep momentum. Pick a number you will keep on a bad week.</p>
      </section>

      <section>
        <h2>Tracks</h2>
        <p className="muted">Today's session is drawn from the tracks switched on, favouring the one you have practised least.</p>
        {TRACKS.map((t) => (
          <label key={t.id} className="check">
            <input type="checkbox" checked={settings.tracks.includes(t.id)} onChange={() => toggleTrack(t.id)} />
            <span>
              <strong>{t.name}</strong>
              <span className="muted"> {t.blurb}</span>
            </span>
          </label>
        ))}
      </section>

      <section>
        <h2>AI reviewer</h2>
        <p className="muted">
          Optional. With an Anthropic API key, the app can review a finished answer and write new tasks. The key is stored in this browser only and sent straight to api.anthropic.com; anyone with access to this browser profile can read it, so use a key with a spend limit.
        </p>
        <label className="field">
          <span>Anthropic API key</span>
          <input type="password" value={settings.apiKey} onChange={(e) => actions.settings({ apiKey: e.target.value.trim() })} placeholder="sk-ant-…" autoComplete="off" />
        </label>
        <label className="field inline">
          <span>Model</span>
          <select value={settings.model} onChange={(e) => actions.settings({ model: e.target.value })}>
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
      </section>

      <section>
        <h2>Your data</h2>
        <p className="muted">Everything lives in this browser's local storage. There is no account and no server, so export a backup now and then, and to move to another device.</p>
        <div className="row">
          <button onClick={exportData}>Export backup</button>
          <button onClick={() => file.current?.click()}>Import backup</button>
          <input
            ref={file}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void importData(f)
              e.target.value = ''
            }}
          />
          <button className="danger" onClick={reset}>Delete everything</button>
        </div>
        {message && <p role="status">{message}</p>}
      </section>
    </div>
  )
}
