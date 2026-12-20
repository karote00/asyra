import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import '@asyra/design-system/index.css'

import App from './app'
import core from './contexts'
import {
  isAiDrawingPerformanceProfileRequested,
  installAiDrawingPerformanceProfile
} from './init/performance/ai-drawing-performance-profile'
import { installRuntimeDiagnosticService } from './init/diagnostics/runtime-diagnostic-service'
import { startApp as startAppRuntime } from './startup'

if (import.meta.env.DEV) {
  window.__Core__ = core
}

const performanceProfileRequested = isAiDrawingPerformanceProfileRequested(
  window.location.search
)
const performanceProfile = performanceProfileRequested
  ? installAiDrawingPerformanceProfile({
      runtime: import.meta.env.PROD ? 'production' : 'development'
    })
  : null
const disposeRuntimeDiagnosticService = installRuntimeDiagnosticService()

window.addEventListener('pagehide', disposeRuntimeDiagnosticService, {
  once: true
})

const bootstrapApp = async (): Promise<void> => {
  await startAppRuntime({
    render: (initialization) => {
      if (performanceProfile) {
        performanceProfile.attachConversation(initialization.aiConversation)
        window.addEventListener(
          'pagehide',
          () => performanceProfile.dispose(),
          {
            once: true
          }
        )
      }

      const root = ReactDOM.createRoot(
        document.getElementById('root') as HTMLElement
      )

      root.render(
        <React.StrictMode>
          <App
            ai={{
              confirmation: initialization.aiConfirmation,
              conversation: initialization.aiConversation,
              drafts: initialization.aiDrafts,
              history: initialization.aiHistory
            }}
          />
        </React.StrictMode>
      )
    }
  })
}

void bootstrapApp().catch((error: unknown) => {
  disposeRuntimeDiagnosticService()
  performanceProfile?.dispose()
  // eslint-disable-next-line no-console
  console.error('[startup] App startup failed:', error)
})
