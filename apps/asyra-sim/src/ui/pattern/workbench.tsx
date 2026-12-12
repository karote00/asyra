import { useState } from 'react'
import type { SimRuntime } from '../../init/bootstrap'
import type { StudyRun } from '../../analysis/pattern/search'
import { trialCount, type PatternStudy } from '../../analysis/pattern/study'
import { WorkspaceHeader } from '../shell/workspace-header'
import { ProjectControls } from '../projects/project-controls'
import { useProjectRuntime } from '../runtime/use-project-runtime'
import { useStudy, usePattern, type Studio } from './use-study'
import { MaskFields } from './mask'
import { Recipe, Search } from './recipe'
import { Results } from './results'
import { Playback } from './playback'
import './studio.css'

function Inspector({ studio: t }: { studio: Studio }) {
  const { panel, busy, view } = t
  const total = trialCount(t.study)
  const Component = { Mask: MaskFields, Recipe, Search, Results }[
    view === 'Mask' ? 'Mask' : panel
  ]

  return (
    <aside aria-label="Process inspector" className="ps-side">
      {view !== 'Mask' && (
        <div className="ps-tabs">
          {(['Recipe', 'Search', 'Results'] as const).map((p) => (
            <button
              key={p}
              aria-pressed={panel === p}
              disabled={busy}
              onClick={() => {
                if (p !== 'Results' && t.active) {
                  t.choose({ id: '', index: 0 })
                }

                t.setPanel(p)
              }}
            >
              {p}
            </button>
          ))}
        </div>
      )}
      <div className="ps-scroll" key={view === 'Mask' ? 'mask' : panel}>
        <Component studio={t} />
      </div>
      {t.warning && (
        <div className="ps-warning" role="alert">
          {t.warning}
          <button aria-label="Dismiss" onClick={() => t.warn('')}>
            ×
          </button>
        </div>
      )}
      {view !== 'Mask' && (
        <div className="ps-action">
          {busy && (
            <button onClick={t.cancel}>
              Cancel search ({t.count} of {total})
            </button>
          )}
          {!busy && panel === 'Search' && (
            <button className="ps-primary" onClick={() => void t.run()}>
              Search {total} {total === 1 ? 'recipe' : 'recipes'}
            </button>
          )}
          {!busy && panel === 'Recipe' && (
            <button onClick={() => t.setPanel('Search')}>
              Set target and search →
            </button>
          )}
          {!busy && panel === 'Results' && (
            <button
              onClick={() => {
                t.choose({ id: '', index: 0 })
                t.setPanel('Search')
              }}
            >
              New search
            </button>
          )}
        </div>
      )}
    </aside>
  )
}

interface ReadyProps {
  runtime: SimRuntime
  host: HTMLDivElement | null
}

function Design({
  runtime,
  host,
  recipe,
  runs
}: ReadyProps & { recipe: PatternStudy; runs: readonly StudyRun[] }) {
  const t = useStudy(runtime, recipe, runs)

  return (
    <>
      <div className="ps-tools">
        <div className="ps-row" aria-label="Specimen view">
          {(['Process', 'Mask', 'Section', 'Wafer'] as const).map((v) => (
            <button
              key={v}
              disabled={t.busy && v === 'Mask'}
              aria-pressed={t.view === v}
              onClick={() => {
                if (v === 'Mask' && t.active) {
                  t.choose({ id: '', index: 0 })
                  t.setPanel('Recipe')
                }

                t.setView(v)
              }}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="ps-row">
          <button
            aria-label="Undo"
            title="Undo"
            disabled={!t.canUndo}
            onClick={() => t.history('undo')}
          >
            ↶
          </button>
          <button
            aria-label="Redo"
            title="Redo"
            disabled={t.busy}
            onClick={() => t.history('redo')}
          >
            ↷
          </button>
        </div>
      </div>
      <Playback studio={t} host={host} />
      <Inspector studio={t} />
    </>
  )
}

function Ready({ runtime, host }: ReadyProps) {
  const { recipe, runs } = usePattern(runtime)

  return recipe ? (
    <Design runtime={runtime} host={host} recipe={recipe} runs={runs} />
  ) : (
    <p>Opening design…</p>
  )
}

const noop = () => undefined

export function PatternWorkbench() {
  const [host, mount] = useState<HTMLDivElement | null>(null)
  const { resources, lifecycle } = useProjectRuntime(host, noop, 'pattern')

  return (
    <>
      <WorkspaceHeader title="Process design">
        <a className="max-[560px]:hidden" href="?example=wafer">
          Wafer etch
        </a>
        {resources && (
          <ProjectControls
            session={resources.session}
            ready={lifecycle.status === 'ready'}
          />
        )}
      </WorkspaceHeader>
      <main className="ps-studio">
        <div
          ref={mount}
          className="ps-host"
          role="region"
          tabIndex={0}
          aria-label="3D wafer and light sources"
        />
        {lifecycle.error && (
          <p className="ps-warning" role="alert">
            {lifecycle.error}
          </p>
        )}
        {lifecycle.status === 'ready' && lifecycle.runtime && (
          <Ready
            key={lifecycle.generation}
            runtime={lifecycle.runtime}
            host={host}
          />
        )}
      </main>
    </>
  )
}
