import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'
import { Workbench } from './ui/workbench'
import './ui/styles.css'
import { LocaleProvider } from './ui/i18n/locale'

const ArmBench = lazy(() =>
  import('./ui/arm-bench').then((module) => ({ default: module.ArmBench }))
)

const InitialHarvester = lazy(() =>
  import('./ui/harvester').then((module) => ({
    default: module.InitialHarvester
  }))
)

function workspace() {
  switch (new URLSearchParams(location.search).get('workspace')) {
    case 'robot':
      return (
        <Suspense>
          <InitialHarvester />
        </Suspense>
      )
    case 'arm':
      return (
        <Suspense>
          <ArmBench />
        </Suspense>
      )
    default:
      return <Workbench />
  }
}

const host = document.getElementById('root')

if (!host) {
  throw new Error('Missing app root')
}

createRoot(host).render(<LocaleProvider>{workspace()}</LocaleProvider>)
