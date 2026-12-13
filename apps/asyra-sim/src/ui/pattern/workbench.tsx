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
import { FlowEditor, Unavailable } from './flow-editor'
import { StackEditor, Template } from './stack-editor'
import { Playback } from './playback'

function Inspector({ studio: t }: { studio: Studio }) {
  const { panel, busy, view } = t
  const total = trialCount(t.study)
  const Component = {
    Mask: MaskFields,
    Flow: FlowEditor,
    Recipe,
    Search,
    Results
  }[view === 'Mask' ? 'Mask' : panel]

  return (
    <aside
      aria-label="Process inspector"
      className="ps-side col-start-2 row-start-1 row-span-3 flex flex-col min-w-0 min-h-0 border-l border-sim-divider
      max-[831px]:col-start-1 max-[831px]:row-start-4 max-[831px]:row-span-1 max-[831px]:border-l-0 max-[831px]:border-t"
    >
      {view !== 'Mask' && (
        <div className="ps-tabs grid grid-cols-4 [&_button]:px-1 gap-1.5 px-3.5 py-2.5 border-b border-sim-divider [&_button]:border-transparent">
          {(['Recipe', 'Flow', 'Search', 'Results'] as const).map((p) => (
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
              {t.study.stack && p === 'Flow' ? 'Layers' : p}
            </button>
          ))}
        </div>
      )}
      <div
        className="ps-scroll flex-1 overflow-auto overscroll-contain p-5 max-[831px]:overflow-visible
        [&_h2]:text-[16px] [&_p]:text-[12px] [&_p]:leading-normal [&_p]:text-sim-secondary
        [&_:is(input,select,textarea)]:text-[13px] [&_:is(input,select,textarea)]:font-medium
        [&_details]:pt-0 [&_details>:not(summary)]:mt-3 [&_summary]:text-[12px] [&_summary]:font-semibold [&_summary]:pt-3.5 [&_summary]:m-0
        [&_code]:block [&_code]:whitespace-normal [&_code]:wrap-anywhere [&_code]:text-[11px]
        [&_table]:text-[12px] [&_:is(td,th)]:py-2 [&_:is(td,th)]:px-[3px] [&_:is(td,th)]:border-b [&_:is(td,th)]:border-sim-divider
        [&_:is(td,th)]:align-top [&_:is(td,th)]:text-right [&_tr>:first-child]:text-left [&_tr>:first-child]:text-sim-secondary
        [&_[role=alert]]:bg-sim-warning [&_[role=alert]]:text-sim-warning-text [&_[role=alert]]:p-3 [&_[role=alert]]:leading-[1.4]"
        key={view === 'Mask' ? 'mask' : panel}
      >
        {view !== 'Mask' && panel === 'Recipe' && <Template studio={t} />}
        {t.study.stack && view !== 'Mask' && panel !== 'Results' ? (
          <StackEditor studio={t} />
        ) : (
          <Component studio={t} />
        )}
      </div>
      {t.warning && (
        <div
          className="ps-warning flex items-center gap-2 p-3 leading-[1.4] bg-sim-warning text-sim-warning-text"
          role="alert"
        >
          {t.warning}
          <button aria-label="Dismiss" onClick={() => t.warn('')}>
            ×
          </button>
        </div>
      )}
      {view !== 'Mask' && (
        <div className="ps-action px-[18px] py-3.5 border-t border-sim-divider [&_button]:w-full [&_button]:h-10">
          {busy && (
            <button onClick={t.cancel}>
              Cancel search ({t.count} of {total})
            </button>
          )}
          {!busy && panel === 'Search' && (
            <button
              className="ps-primary border-transparent bg-sim-accent text-white hover:bg-sim-accent-hover"
              onClick={() => void t.run()}
            >
              Search {total} {total === 1 ? 'recipe' : 'recipes'}
            </button>
          )}
          {!busy && (panel === 'Recipe' || panel === 'Flow') && (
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
  const session = useStudy(runtime, recipe, runs)

  if (!session.detail) {
    return <Unavailable session={session} />
  }

  const t: Studio = { ...session, detail: session.detail }
  const stack = recipe.stack

  if (t.view === 'Mask' && stack && t.firstMask) {
    t.study = { ...recipe, apertures: stack.first }
    t.edit = ({ apertures, ...patch }) =>
      session.edit(
        apertures ? { ...patch, stack: { ...stack, first: apertures } } : patch
      )
  }

  return (
    <>
      <div
        className="ps-tools col-start-1 row-start-1 flex items-center justify-between gap-2 px-[18px] py-2 [&_button]:border-transparent
        max-[831px]:px-2 max-[831px]:[&>div]:gap-0.5 max-[831px]:[&_button]:p-1.5 max-[366px]:[&_button]:p-[5px]"
      >
        <div
          className="ps-row flex flex-wrap items-center gap-2"
          aria-label="Specimen view"
        >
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
        <div
          className="ps-row flex flex-wrap items-center gap-2 [&>button]:text-[19px] [&>button]:px-[9px]
          [&>button]:py-0.5 [&>button]:font-sans max-[366px]:[&>button]:px-1.5"
        >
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
      <main
        className="ps-studio grid h-[calc(100dvh-64px)] min-h-[615px] bg-sim-surface tabular-nums
        grid-rows-[56px_minmax(310px,1fr)_auto] grid-cols-[minmax(0,1fr)_clamp(320px,26%,382px)]
        before:content-[''] before:col-start-1 before:row-start-2 before:bg-sim-viewport
        max-[831px]:h-auto max-[831px]:min-h-0 max-[831px]:grid-cols-1
        max-[831px]:grid-rows-[52px_clamp(295px,43dvh,520px)_auto_auto]
        [&_button]:transition-none [&_button]:duration-0 [&_button]:min-h-[34px] [&_button]:text-[12px] [&_button]:font-[550]
        [&_button:is([aria-pressed=true],[aria-current=step])]:text-sim-selected-text
        [&_button:is([aria-pressed=true],[aria-current=step])]:bg-sim-selected
        [&_button:is([aria-pressed=true],[aria-current=step])]:border-sim-focus motion-reduce:[&_*]:transition-none"
      >
        <div
          ref={mount}
          className="ps-host relative col-start-1 row-start-2 min-w-0 overflow-hidden bg-sim-viewport touch-none [&_canvas]:block
            mt-[18px] mb-[26px] max-[1051px]:mt-[65px] max-[1051px]:mb-[55px] max-[831px]:mt-[56px] max-[831px]:mb-[44px]"
          role="region"
          tabIndex={0}
          aria-label="3D wafer and light sources"
        />
        {lifecycle.error && (
          <p
            className="ps-warning flex items-center gap-2 p-3 leading-[1.4] bg-sim-warning text-sim-warning-text"
            role="alert"
          >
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
