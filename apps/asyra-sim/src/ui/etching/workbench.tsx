import { formatSeconds } from '../../presentation/format-seconds'
import { NumericInput } from '../shared/numeric-input'
import { useState } from 'react'
import type { SimRuntime } from '../../init/bootstrap'
import { useEtchingExperiment, fields } from './use-etching-experiment'
import { WorkspaceHeader } from '../shell/workspace-header'
import { ProjectControls } from '../projects/project-controls'
import { useProjectRuntime } from '../runtime/use-project-runtime'
import { SectionView } from './section-view'

function Experiment({
  runtime,
  revision
}: {
  runtime: SimRuntime
  revision: number
}) {
  const actions = useEtchingExperiment(runtime, revision)

  if (!actions) {
    return <p>Opening project…</p>
  }

  const {
    input,
    runs,
    draft,
    setDraft,
    busy,
    error,
    partial,
    setChoice,
    setCompare,
    run,
    comparison,
    valid,
    apply,
    start,
    cancel,
    canUndo,
    changeHistory,
    restoreSelectedSettings
  } = actions

  return (
    <main className="grid grid-cols-[minmax(265px,320px)_minmax(0,1fr)] items-start border-b border-sim-divider bg-sim-surface max-[780px]:grid-cols-1">
      <section className="border-r border-sim-divider bg-sim-raised p-5 max-[780px]:border-r-0 max-[780px]:border-b max-[780px]:p-[14px]">
        <h2>Experiment settings</h2>
        <p>Synthetic material - model verification</p>
        <p>Single opening in a fixed mask over a synthetic cubic material.</p>
        <div className="my-[22px] grid grid-cols-2 gap-x-3 gap-y-4">
          {fields.map(([key, label, factor]) => {
            const discrete = key === 'resolution' || key === 'slices'
            const fractionDigits = key === 'duration' ? 2 : 3

            return (
              <label key={key}>
                {label}
                <NumericInput
                  fractionDigits={discrete ? 0 : fractionDigits}
                  type="number"
                  step="any"
                  disabled={busy}
                  value={
                    draft[key] ?? Number((input[key] * factor).toPrecision(12))
                  }
                  onChange={(e) =>
                    setDraft({ ...draft, [key]: e.target.value })
                  }
                  onBlur={() => {
                    if (valid) {
                      apply()
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur()
                    }

                    if (e.key === 'Escape') {
                      setDraft({})
                    }
                  }}
                />
              </label>
            )
          })}
        </div>
        {!valid && (
          <p role="alert">
            Check the section dimensions, rate order, duration and sampling
            limits. Choose 32, 64, 128 or 256 angular intervals and 2–32 slices.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            className="border-sim-accent bg-sim-accent text-white hover:bg-sim-accent-hover"
            disabled={!valid || busy}
            onClick={() => void start()}
          >
            Run etching
          </button>
          {busy && <button onClick={cancel}>Cancel run</button>}
          <button
            disabled={busy || !canUndo}
            onClick={() => changeHistory('undo')}
          >
            Undo
          </button>
          <button disabled={busy} onClick={() => changeHistory('redo')}>
            Redo
          </button>
        </div>
        {busy && <p role="status">Computing etching slices…</p>}
        {error && <p role="alert">{error}</p>}
        {partial && (
          <details>
            <summary>Partial measurements</summary>
            <ul>
              {partial.slices.map((s) => (
                <li key={s.time}>
                  {formatSeconds(s.time)} s - depth {(s.depth * 1e6).toFixed(3)}{' '}
                  µm
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      <div className="grid min-w-0">
        {!!runs.length && (
          <div className="border-r border-sim-divider bg-sim-raised p-5 max-[780px]:border-r-0 max-[780px]:border-b max-[780px]:p-[14px] flex flex-wrap items-center gap-3">
            <label>
              Selected run
              <select
                aria-label="Selected run"
                value={run?.id}
                onChange={(e) => setChoice(e.target.value)}
              >
                {runs.map((r, i) => (
                  <option key={r.id} value={r.id}>
                    Run {i + 1} - {formatSeconds(r.source.duration)} s
                  </option>
                ))}
              </select>
            </label>
            <label>
              Compare with
              <select
                aria-label="Compare with"
                value={comparison?.id ?? ''}
                onChange={(e) => setCompare(e.target.value)}
              >
                <option value="">None</option>
                {runs.map(
                  (r, i) =>
                    r.id !== run?.id && (
                      <option key={r.id} value={r.id}>
                        Run {i + 1} - {formatSeconds(r.source.duration)} s
                      </option>
                    )
                )}
              </select>
            </label>
            {run && (
              <button disabled={busy} onClick={restoreSelectedSettings}>
                Use selected settings
              </button>
            )}
          </div>
        )}
        {run && fields.some(([key]) => run.source[key] !== input[key]) && (
          <p>Current settings differ from the selected run.</p>
        )}
        <SectionView
          key={run?.id ?? 'initial'}
          source={input}
          run={run}
          comparison={comparison}
        />
      </div>
    </main>
  )
}

const observeRuntime = () => undefined

export function EtchingWorkbench() {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const { resources, lifecycle, revision } = useProjectRuntime(
    host,
    observeRuntime,
    'etching'
  )

  return (
    <div className="min-h-dvh bg-sim-page text-sim-text [&_h2]:text-sm [&_h2]:tracking-tight [&_main_p]:my-2.5 [&_main_p]:leading-normal [&_main_p]:text-sim-secondary [&_main_p[role=alert]]:text-sim-error-text">
      <WorkspaceHeader title="Etching">
        <a href="?example=robot">Robot arm example</a>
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
      {lifecycle.status === 'ready' && lifecycle.runtime ? (
        <Experiment
          key={lifecycle.generation}
          runtime={lifecycle.runtime}
          revision={revision}
        />
      ) : (
        <p>Opening experiment…</p>
      )}
    </div>
  )
}
