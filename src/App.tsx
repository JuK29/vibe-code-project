import { useRoute } from './lib/ui'
import { Today } from './views/Today'
import { Session } from './views/Session'
import { Review } from './views/Review'
import { Library } from './views/Library'
import { Journal } from './views/Journal'
import { Settings } from './views/Settings'

const NAV = [
  { path: '/', label: 'Today' },
  { path: '/library', label: 'Library' },
  { path: '/journal', label: 'Journal' },
  { path: '/settings', label: 'Settings' },
]

export function App() {
  const route = useRoute()
  const [, section, id] = route.split('/')
  const inSession = section === 'session'

  let view
  if (section === 'session' && id) view = <Session key={id} taskId={id} />
  else if (section === 'review' && id) view = <Review key={id} attemptId={id} />
  else if (section === 'library') view = <Library />
  else if (section === 'journal') view = <Journal />
  else if (section === 'settings') view = <Settings />
  else view = <Today />

  return (
    <>
      <header className="top">
        <a className="wordmark" href="#/">
          <span className="arrow" aria-hidden="true">→</span> momentum
        </a>
        {/* While writing, the nav stays out of the way. */}
        {!inSession && (
          <nav>
            {NAV.map((n) => (
              <a key={n.path} href={`#${n.path}`} aria-current={(n.path === '/' ? !section : section === n.path.slice(1)) ? 'page' : undefined}>
                {n.label}
              </a>
            ))}
          </nav>
        )}
      </header>
      <main>{view}</main>
    </>
  )
}
