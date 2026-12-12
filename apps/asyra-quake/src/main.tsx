import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { Header, Footer } from './ui/chrome'
import { City, Floor, Orbital, CrossSection, Response, Relay } from './ui/views'
import { Household } from './ui/household'
import { controls, useHome, initialHome } from './ui/context'
import { openTwin, type Ops } from './runtime/start'
import { locale, t } from './i18n/text'
import './style.css'
import './ui/views.css'
import './ui/household.css'
import './ui/compact.css'

function Layout() {
  const home = useHome()

  return (
    <>
      <Header />
      <div className={'desk' + (home ? ' home' : '')}>
        <City />
        <Orbital />
        <Floor />
        <CrossSection />
        <Response />
        <Relay />
        {home && <Household />}
      </div>
      <Footer />
    </>
  )
}

function App() {
  const [actions, set] = useState<Ops>()
  const [error, fail] = useState('')

  useEffect(() => {
    const session = openTwin(initialHome)
    let retired = false

    session.then(
      (value) => {
        if (!retired) {
          set(value.actions)
        }
      },
      (reason) => fail(String(reason))
    )

    const exit = (event?: PageTransitionEvent) => {
      if (event?.persisted || retired) {
        return
      }

      retired = true
      void session.then(
        (value) => value.dispose(),
        () => undefined
      )
    }

    window.addEventListener('pagehide', exit)

    return () => {
      window.removeEventListener('pagehide', exit)
      exit()
    }
  }, [])

  return (
    <controls.Provider value={actions}>
      <main data-ready={!!actions}>
        <Layout />
        {!actions && (
          <div className="splash" role={error ? 'alert' : 'status'}>
            {error || t('Preparing district') + '…'}
          </div>
        )}
      </main>
    </controls.Provider>
  )
}

document.documentElement.lang = locale
const host = document.getElementById('root')

if (host) {
  createRoot(host).render(<App />)
}
