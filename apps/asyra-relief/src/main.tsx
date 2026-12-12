import { Locale, useLanguage } from './i18n/locale'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { exercises } from './domain/exercises'
import { openConsole, type Commands } from './runtime/console'
import { Desk } from './ui/session'
import { Header } from './ui/header'
import { SituationMap } from './ui/map'
import { Aerial } from './ui/flight'
import { Reports } from './ui/reports'
import { Timeline } from './ui/timeline'
import './style.css'

const query = new URLSearchParams(location.search)
const exercise =
  query.get('exercise') === 'fire' ? exercises.fire : exercises.flood

function element(id: string) {
  const target = document.getElementById(id)

  if (!target) {
    throw new Error('Missing container - ' + id)
  }

  return target
}

function App() {
  const { t } = useLanguage()
  const [commands, bind] = useState<Commands>()
  const [error, fail] = useState('')
  const [adding, draft] = useState(false)
  const [report, set] = useState<string | null>(null)

  useEffect(() => {
    let disposed = false
    const session = openConsole(
      {
        surface: element('map'),
        base: element('base'),
        labels: element('labels'),
        fleet: element('fleet'),
        scale: element('scale'),
        flight: element('flight'),
        left: element('left'),
        right: element('right'),
        comparison: element('comparison'),
        trace: element('trace')
      },
      exercise,
      query.get('layout') === 'wall'
    )

    session
      .then((value) => {
        if (disposed) {
          void value.dispose()
        } else {
          bind(value.actions)
        }
      })
      .catch((reason) => fail(String(reason)))

    function stop() {
      disposed = true
      void session.then(
        (value) => value.dispose(),
        () => undefined
      )
    }

    const exit = (event: PageTransitionEvent) => {
      if (!event.persisted) {
        stop()
      }
    }

    window.addEventListener('pagehide', exit)

    return () => {
      window.removeEventListener('pagehide', exit)
      stop()
    }
  }, [])

  function open(id: string | null) {
    draft(false)
    const site = id && commands?.find(id)

    if (site) {
      commands?.inspect(site)
    }

    set(id)
  }

  return (
    <Desk.Provider value={{ exercise, commands, report, open, adding, draft }}>
      <main
        className="flex min-h-dvh flex-col lg:h-dvh lg:min-h-[600px]"
        data-ready={!!commands}
      >
        <Header />
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_clamp(355px,28vw,460px)]">
          <SituationMap />
          <aside className="flex min-h-0 flex-col border-l border-line bg-panel">
            <Aerial />
            <Reports />
          </aside>
        </div>
        <Timeline />
        {!commands && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-panel/90 p-8">
            {error ? (
              <p role="alert" className="max-w-md text-coral">
                Exercise unavailable - {error}
              </p>
            ) : (
              <div role="status" className="font-mono text-sm text-mint">
                {t('Preparing exercise…')}
              </div>
            )}
          </div>
        )}
      </main>
    </Desk.Provider>
  )
}

createRoot(element('root')).render(
  <Locale>
    <App />
  </Locale>
)
