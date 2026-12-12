import { useEffect, useState, useSyncExternalStore } from 'react'
import { bootstrap, type SimRuntime } from '../../init/bootstrap'
import {
  RuntimeController,
  type RuntimeState
} from '../../init/runtime-controller'
import { IndexedProjectRepository } from '../../storage/indexed-db'
import { EXISTING_APP_DATABASE } from '../../storage/load-migration'
import { ProjectSession } from '../../storage/project-session'

const emptyState: RuntimeState = Object.freeze({
  status: 'idle',
  runtime: null,
  generation: 0,
  error: '',
  recoveryAvailable: false
})

const emptySnapshot = () => emptyState

const emptySubscribe = () => () => undefined

export function useProjectId(session?: ProjectSession) {
  return useSyncExternalStore(
    session?.subscribe ?? emptySubscribe,
    () => session?.getState().project?.id
  )
}

export function useProjectRuntime(
  host: HTMLElement | null,
  onRuntime: (runtime: SimRuntime | null) => void,
  example: 'robot' | 'etching' | 'wafer' | 'lithography' | 'pattern' = 'robot'
) {
  const [resources, setResources] = useState<{
    controller: RuntimeController
    session: ProjectSession
  } | null>(null)

  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!host) {
      return
    }

    // The process workbenches use native DOM controls above a hidden render
    // surface. Let the browser move focus and activate those controls before
    // the window-level canvas shortcuts see the event.
    const nativeNavigation = (event: KeyboardEvent) => {
      if (['Tab', 'Enter', ' '].includes(event.key)) {
        event.stopPropagation()
      }
    }

    if (example !== 'robot') {
      document.addEventListener('keydown', nativeNavigation)
      document.addEventListener('keyup', nativeNavigation)
    }

    const controller = new RuntimeController((snapshot, prepared) =>
      bootstrap(host, undefined, snapshot, prepared, example)
    )

    const session = new ProjectSession(
      new IndexedProjectRepository(undefined, EXISTING_APP_DATABASE),
      {
        capture: (onCaptured) => controller.capture(onCaptured),

        apply: (snapshot, assertCurrent) =>
          controller.replace(snapshot, assertCurrent)
      }
    )

    let observed: SimRuntime | null = null

    let unsubscribeModel: (() => void) | undefined

    const unsubscribe = controller.subscribe(() => {
      const runtime = controller.getState().runtime

      if (runtime === observed) {
        return
      }

      unsubscribeModel?.()

      observed = runtime

      unsubscribeModel = runtime?.subscribe((publication) => {
        if (controller.getState().runtime !== runtime) {
          return
        }

        session.markEdited(
          runtime.publicationEntry(publication, session.getKnownResources())
        )

        if (example !== 'lithography' && example !== 'pattern') {
          setRevision((value) => value + 1)
        }
      })

      onRuntime(runtime)
    })

    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (
        session.getState().dirty ||
        session.getState().busy ||
        controller.getState().recoveryAvailable
      ) {
        event.preventDefault()

        event.returnValue = ''
      }
    }

    window.addEventListener('beforeunload', beforeUnload)

    const projectId = new URL(window.location.href).searchParams.get(
      'projectId'
    )
    const unsubscribePersistence = session.subscribe(() => {
      const project = session.getState().project

      if (!project) {
        return
      }

      const url = new URL(window.location.href)

      const state = session.getState()

      if (!state.dirty && !state.busy && state.status === 'saved' && observed) {
        const actual = observed.getProcessExample()

        if (actual !== example) {
          url.searchParams.set('example', actual)
          url.searchParams.set('projectId', project.id)
          window.location.replace(url)

          return
        }
      }

      if (
        url.searchParams.get('projectId') === project.id &&
        url.searchParams.get('example') === example
      ) {
        return
      }

      url.searchParams.set('example', example)
      url.searchParams.set('projectId', project.id)
      window.history.replaceState(window.history.state, '', url)
    })

    setResources({ controller, session })
    // The controller publishes startup failures as ordinary UI state.
    void controller
      .start()
      .then(() => session.start(projectId ?? undefined))
      .catch(() => undefined)

    return () => {
      document.removeEventListener('keydown', nativeNavigation)
      document.removeEventListener('keyup', nativeNavigation)
      window.removeEventListener('beforeunload', beforeUnload)

      unsubscribePersistence()

      unsubscribe()

      unsubscribeModel?.()

      session.close()

      void controller.dispose().catch((error) => globalThis.reportError(error))
    }
  }, [host, onRuntime, example])

  const lifecycle = useSyncExternalStore(
    resources?.controller.subscribe ?? emptySubscribe,
    resources?.controller.getState ?? emptySnapshot
  )

  return { resources, lifecycle, revision }
}
