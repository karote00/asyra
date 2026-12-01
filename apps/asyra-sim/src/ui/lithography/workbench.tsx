import { useState } from 'react'
import { useLithography } from './use-lithography'
import { WorkspaceHeader } from '../shell/workspace-header'
import { ProjectControls } from '../projects/project-controls'
import { useProjectRuntime } from '../runtime/use-project-runtime'
import type { SimRuntime } from '../../init/bootstrap'
import type { ProjectSession } from '../../storage/project-session'
import { RecipeControls } from './recipe-controls'
import { Inspection } from './inspection'

const noop = () => undefined

function Experiment({
  runtime,
  session
}: {
  runtime: SimRuntime
  session: ProjectSession
}) {
  const {
    recipe,
    runs,
    run,
    transfer,
    form,
    busy,
    confirm,
    setConfirm,
    error,
    autoplay,
    edit,
    execute,
    selectRun,
    placement,
    onPlacementError,
    linkedHere,
    openWafer,
    createMask,
    cancel,
    canUndo,
    undo,
    saveFailed,
    retry
  } = useLithography(runtime, session)

  if (!recipe) {
    return <p>Opening optical project…</p>
  }

  function transferControls() {
    if (!run) {
      return null
    }

    if (transfer?.error) {
      return <p className="text-xs text-sim-secondary">{transfer.error}</p>
    }

    if (linkedHere) {
      return <button onClick={() => void openWafer()}>Open wafer etch</button>
    }

    if (confirm) {
      return (
        <>
          <p className="text-xs">
            Project the through-opening vertically onto an 18 µm long mask line
            on every printable die. The source exposure is retained.
          </p>
          <button onClick={() => void createMask()}>Create wafer mask</button>{' '}
          <button onClick={() => setConfirm(false)}>Cancel transfer</button>
        </>
      )
    }

    return (
      <button
        disabled={busy || !transfer?.source}
        onClick={() => setConfirm(true)}
      >
        Transfer developed pattern
      </button>
    )
  }

  return (
    <main className="mx-auto max-w-[1440px] p-3 md:p-5">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Inspection
          placement={placement}
          onPlacementError={onPlacementError}
          key={run?.id ?? 'setup'}
          recipe={run?.source ?? recipe}
          run={run}
          autoPlay={!!run && run.id === autoplay}
          onMove={
            !run && !busy
              ? (i, h) => {
                  const next = structuredClone(recipe)

                  next.heads[i] = h
                  edit(next)
                }
              : undefined
          }
        />
        <aside className="space-y-4 rounded-lg border border-sim-divider bg-sim-surface p-4">
          <h2>Exposure recipe</h2>
          <form
            ref={form}
            onSubmit={(e) => {
              e.preventDefault()
              void execute()
            }}
          >
            <RecipeControls recipe={recipe} disabled={busy} edit={edit} />
          </form>
          <div className="flex flex-wrap gap-2">
            <button
              disabled={busy}
              className="bg-sim-accent font-semibold text-white hover:bg-sim-accent-hover"
              onClick={() => void execute()}
            >
              Run lithography
            </button>
            {busy ? (
              <button onClick={cancel}>Cancel run</button>
            ) : (
              <button disabled={!canUndo} onClick={() => void undo()}>
                Undo
              </button>
            )}
          </div>
          {runs.length > 0 && (
            <label>
              Retained exposure
              <select
                value={run?.id ?? ''}
                onChange={(e) => selectRun(e.target.value)}
              >
                <option value="">Edit source placement</option>
                {runs.map((r, i) => (
                  <option value={r.id} key={r.id}>
                    {'Run ' +
                      (i + 1) +
                      ' - ' +
                      (r.source.velocity ? 'Scan' : 'Stationary') +
                      ' - ' +
                      r.source.exposure +
                      ' s'}
                  </option>
                ))}
              </select>
            </label>
          )}
          {run && (
            <div className="space-y-2 border-t border-sim-divider pt-3">
              <h3>Wafer etch</h3>
              {transferControls()}
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm">
              {error}
            </p>
          )}
          {saveFailed && (
            <button onClick={() => void retry()}>Retry saving</button>
          )}
        </aside>
      </div>
      <p className="mt-3 text-xs text-sim-muted">
        Synthetic positive resist - scalar paraxial model - index-matched
        layers. The depth axis is enlarged.
      </p>
    </main>
  )
}

export function LithographyWorkbench() {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const { resources, lifecycle } = useProjectRuntime(host, noop, 'lithography')

  return (
    <div className="min-h-dvh bg-sim-page text-sim-text">
      <WorkspaceHeader title="Interference lithography">
        <a href="?example=wafer">Wafer etch</a>
        {resources && (
          <ProjectControls
            session={resources.session}
            ready={lifecycle.status === 'ready'}
          />
        )}
      </WorkspaceHeader>
      <div
        ref={setHost}
        className="pointer-events-none absolute size-px overflow-hidden opacity-0"
        aria-hidden="true"
      />
      {lifecycle.error && <p role="alert">{lifecycle.error}</p>}
      {lifecycle.runtime && lifecycle.status === 'ready' && resources ? (
        <Experiment
          key={lifecycle.generation}
          runtime={lifecycle.runtime}
          session={resources.session}
        />
      ) : (
        <p>Opening lithography…</p>
      )}
    </div>
  )
}
