import { formatSeconds } from '../../presentation/format-seconds'
import { useState } from 'react'
import { useLithography } from './use-lithography'
import { WorkspaceHeader } from '../shell/workspace-header'
import { ProjectControls } from '../projects/project-controls'
import { useProjectRuntime } from '../runtime/use-project-runtime'
import type { SimRuntime } from '../../init/bootstrap'
import type { ProjectSession } from '../../storage/project-session'
import { RecipeControls } from './recipe-controls'
import { openingSizeLabel } from '../shared/process-materials'
import { lineMask } from '../../analysis/lithography/transfer'
import { Inspection } from './inspection'

const noop = () => undefined

function OpticalHeader({
  session,
  ready,
  linkedHref,
  openLinked
}: {
  session?: ProjectSession
  ready: boolean
  linkedHref?: string
  openLinked?: () => Promise<void>
}) {
  return (
    <WorkspaceHeader
      title="Interference lithography"
      compactTitle="Lithography"
    >
      <a
        className="max-[560px]:w-min"
        href={linkedHref ?? '?example=wafer'}
        onClick={(event) => {
          if (
            linkedHref &&
            openLinked &&
            event.button === 0 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey
          ) {
            event.preventDefault()
            void openLinked()
          }
        }}
      >
        {linkedHref ? 'Wafer etch' : 'Wafer example'}
      </a>
      {session && <ProjectControls session={session} ready={ready} />}
    </WorkspaceHeader>
  )
}

function Experiment({
  runtime,
  session
}: {
  runtime: SimRuntime
  session: ProjectSession
}) {
  const {
    recipe,
    viewer,
    reviewing,
    linkedRun,
    currentProjectId,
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
    return (
      <>
        <OpticalHeader session={session} ready={false} />
        <p>Opening optical project…</p>
      </>
    )
  }

  function transferControls() {
    if (transfer?.error) {
      return <p className="text-xs text-sim-secondary">{transfer.error}</p>
    }

    if (linkedHere) {
      return <button onClick={() => void openWafer()}>Open wafer etch</button>
    }

    if (confirm && transfer?.source) {
      return (
        <>
          <p className="text-xs">
            Use the final developed opening to make an ideal mask line measuring{' '}
            <strong aria-label="Transferred opening size">
              {openingSizeLabel(lineMask(transfer.source))}
            </strong>{' '}
            on each printable die.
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

  const linkedHref =
    linkedRun && currentProjectId
      ? '?' +
        new URLSearchParams({ example: 'wafer', projectId: currentProjectId })
      : undefined

  return (
    <>
      <OpticalHeader
        session={session}
        ready
        linkedHref={linkedHref}
        openLinked={openWafer}
      />
      <main className="mx-auto max-w-[1440px] p-3 md:p-5">
        <div className="flex flex-col gap-3 lg:grid lg:items-start lg:gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div ref={viewer} className="min-w-0 scroll-mt-16">
            <Inspection
              placement={placement}
              onPlacementError={onPlacementError}
              busy={busy}
              onRun={execute}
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
            >
              <div className="flex flex-wrap items-center gap-2 border-t border-sim-divider px-4 py-2">
                <h3 className="mr-1">Wafer etch</h3>
                {transferControls()}
              </div>
            </Inspection>
          </div>
          <aside className="contents lg:block lg:space-y-4 lg:rounded-lg lg:border lg:border-sim-divider lg:bg-sim-surface lg:p-4">
            <div className="order-first sticky top-0 z-10 flex min-h-12 items-center justify-between gap-2 rounded-lg border border-sim-divider bg-sim-surface px-3 py-2 lg:static lg:min-h-0 lg:border-0 lg:p-0">
              <strong className="mr-auto text-sm max-[389px]:hidden lg:hidden">
                Lithography
              </strong>
              {reviewing && run ? (
                <button
                  className="whitespace-nowrap bg-sim-accent px-2.5 font-semibold text-white hover:bg-sim-accent-hover"
                  onClick={() => edit(run.source)}
                >
                  Use this recipe
                </button>
              ) : (
                <button
                  disabled={busy}
                  className="whitespace-nowrap px-2.5 font-semibold"
                  title="Calculate and save a new exposure for comparison"
                  onClick={() => void execute()}
                >
                  {busy ? 'Running…' : 'Run lithography and save'}
                </button>
              )}
              {busy ? (
                <button onClick={cancel}>Cancel run</button>
              ) : (
                <button disabled={!canUndo} onClick={() => void undo()}>
                  Undo
                </button>
              )}
            </div>
            <div className="min-w-0 space-y-4 rounded-lg border border-sim-divider bg-sim-surface p-4 lg:rounded-none lg:border-0 lg:p-0">
              <h2>{reviewing ? 'Saved exposure recipe' : 'Exposure recipe'}</h2>
              <form
                ref={form}
                onSubmit={(e) => {
                  e.preventDefault()
                  void execute()
                }}
              >
                <RecipeControls
                  key={reviewing ? run?.id : 'edit'}
                  recipe={run?.source ?? recipe}
                  disabled={busy || reviewing}
                  edit={edit}
                />
              </form>
              <label>
                Retained exposure
                <select
                  disabled={!runs.length}
                  value={run?.id ?? ''}
                  onChange={(e) => selectRun(e.target.value)}
                >
                  <option value="">
                    {runs.length
                      ? 'Edit source placement'
                      : 'No saved exposures'}
                  </option>
                  {runs.map((r, i) => (
                    <option value={r.id} key={r.id}>
                      {'Run ' +
                        (i + 1) +
                        ' - ' +
                        (r.source.velocity ? 'Scan' : 'Stationary') +
                        ' - ' +
                        formatSeconds(r.source.exposure) +
                        ' s'}
                    </option>
                  ))}
                </select>
              </label>
              {error && (
                <p role="alert" className="text-sm">
                  {error}
                </p>
              )}
              {saveFailed && (
                <button onClick={() => void retry()}>Retry saving</button>
              )}
            </div>
          </aside>
        </div>
        <p className="mt-3 text-xs text-sim-muted">
          Synthetic positive resist - scalar paraxial model - index-matched
          layers. The depth axis is enlarged.
        </p>
      </main>
    </>
  )
}

export function LithographyWorkbench() {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const { resources, lifecycle } = useProjectRuntime(host, noop, 'lithography')

  return (
    <div className="min-h-dvh bg-sim-page text-sim-text">
      {(!lifecycle.runtime || lifecycle.status !== 'ready' || !resources) && (
        <OpticalHeader session={resources?.session} ready={false} />
      )}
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
