import { contactStudy, defaultStudy } from '../../analysis/pattern/study'
import type { Film, StackDesign } from '../../analysis/stack/design'
import { Field, Times } from './controls'
import { Equipment } from './recipe'
import type { Studio } from './use-study'

export function Template({ studio: t }: { studio: Studio }) {
  return (
    <div className="grid grid-cols-2 gap-1.5 mb-5">
      <button
        aria-pressed={!t.study.stack}
        disabled={t.busy || !t.study.stack}
        onClick={() => t.loadTemplate(structuredClone(defaultStudy))}
      >
        Single mask
      </button>
      <button
        aria-pressed={!!t.study.stack}
        disabled={t.busy || !!t.study.stack}
        onClick={() => t.loadTemplate(contactStudy())}
      >
        Two masks
      </button>
      <p className="col-span-2">
        Switching loads a new example. Undo restores your edits.
      </p>
    </div>
  )
}

interface Props {
  studio: Studio
}

function inputs(t: Studio) {
  const { study, edit } = t
  const stack = study.stack

  if (!stack) {
    throw Error('Expected a contact study')
  }

  const patch = (v: Partial<StackDesign>) => edit({ stack: { ...stack, ...v } })

  return { study, stack, edit, patch }
}

function Recipe({ studio: t }: Props) {
  const { study, stack, edit, patch } = inputs(t)

  return (
    <>
      <h2>Aligned contacts</h2>
      <p>
        Mask A opens the oxide. Two smaller openings in mask B must reach
        silicon through the new films.
      </p>
      <div className="grid grid-cols-2 gap-2">
        {['Edit mask A', 'Edit mask B'].map((title, i) => (
          <button
            key={title}
            onClick={() => {
              t.runtime.patternView.select(0)
              t.setFirstMask(i === 0)
              t.setView('Mask')
            }}
          >
            {title}
          </button>
        ))}
      </div>
      <h3>Mask B alignment</h3>
      <div className="grid grid-cols-2 gap-3">
        {(['x', 'y'] as const).map((axis) => (
          <Field
            key={axis}
            label={'Offset ' + axis.toUpperCase() + ' (µm)'}
            digits={3}
            value={stack.offset[axis]}
            onValue={(v) => patch({ offset: { ...stack.offset, [axis]: v } })}
          />
        ))}
      </div>
      <h3>Process window</h3>
      <p>
        The first times drive the preview. Search tests every pair on mask B.
        Use up to seven values per row.
      </p>
      <Times
        label="B exposure (s)"
        values={study.exposureSeconds}
        set={(exposureSeconds) => edit({ exposureSeconds })}
        warn={t.warn}
      />
      <Times
        label="B etch (s)"
        values={study.etchSeconds}
        set={(etchSeconds) => edit({ etchSeconds })}
        warn={t.warn}
      />
      <details>
        <summary>Fixed process times</summary>
        <Field
          label="A exposure (s)"
          value={stack.firstExposure}
          onValue={(firstExposure) => patch({ firstExposure })}
        />
        <Field
          label="A development (s)"
          value={stack.firstDevelopment}
          onValue={(firstDevelopment) => patch({ firstDevelopment })}
        />
        <Field
          label="A wet etch (s)"
          value={stack.firstEtch}
          onValue={(firstEtch) => patch({ firstEtch })}
        />
        <Field
          label="B development (s)"
          value={study.developmentSeconds[0]}
          onValue={(v) => edit({ developmentSeconds: [v] })}
        />
      </details>
      <Equipment studio={t} />
      <p>
        Synthetic contact model. Both masks share one light setting. Film growth
        and coating are illustrative.
      </p>
    </>
  )
}

function Layers({ studio: t }: Props) {
  const { study, stack, edit, patch } = inputs(t)
  const { substrate } = study
  const { films } = stack

  const update = (index: number, values: Partial<Film>) =>
    patch({
      films: films.map((f, i) => (i === index ? { ...f, ...values } : f))
    })

  return (
    <>
      <h2>Grow oxide on silicon</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Oxide (nm)"
          value={substrate.oxideNm}
          onValue={(oxideNm) => edit({ substrate: { ...substrate, oxideNm } })}
        />
        <Field
          label="Si consumed (%)"
          value={stack.consumedFraction * 100}
          onValue={(n) => patch({ consumedFraction: n / 100 })}
        />
      </div>
      <p>
        Silicon consumed per unit of oxide thickness. Mask A removes oxide
        downward and sideways.
      </p>
      <h2>Deposit after mask A</h2>
      <p>
        Bottom layer first. Mask B etches top down. Each rate is relative to
        oxide. Silicon stops the etch.
      </p>
      {films.map((film, i) => (
        <div
          className="grid grid-cols-2 gap-2 border-t border-sim-divider pt-3"
          key={i}
        >
          <label>
            Film {i + 1}
            <select
              value={film.material}
              onChange={(e) =>
                update(i, { material: e.target.value as Film['material'] })
              }
            >
              <option>Nitride</option>
              <option>Glass</option>
            </select>
          </label>
          <div className="flex items-end gap-1">
            {i > 0 && (
              <button
                aria-label={'Move film ' + (i + 1) + ' down'}
                onClick={() => {
                  const next = films.slice()

                  next.splice(i, 1)
                  next.splice(i - 1, 0, film)
                  patch({ films: next })
                }}
              >
                ↓
              </button>
            )}
            <button
              disabled={films.length === 1}
              aria-label={'Remove film ' + (i + 1)}
              onClick={() => patch({ films: films.filter((_, k) => k !== i) })}
            >
              Remove
            </button>
          </div>
          <Field
            label={'Thickness ' + (i + 1) + ' (nm)'}
            value={film.nm}
            onValue={(nm) => update(i, { nm })}
          />
          <Field
            label={'Rate ' + (i + 1) + ' (×)'}
            value={film.relativeRate}
            onValue={(relativeRate) => update(i, { relativeRate })}
          />
        </div>
      ))}
      <button
        disabled={films.length >= 3}
        onClick={() =>
          patch({
            films: [...films, { material: 'Glass', nm: 100, relativeRate: 1 }]
          })
        }
      >
        Add film
      </button>
      <p>
        1–3 films, 10–600 nm each. Rate 0.1–5×. Vertical deposition follows the
        first relief without coating sidewalls.
      </p>
    </>
  )
}

function Search({ studio: t }: Props) {
  const { study, stack, edit, patch } = inputs(t)
  const { substrate, probe } = study
  const points = [probe, ...stack.probes]

  return (
    <>
      <h2>Contact width</h2>
      <p>
        Every probe on a die must reach silicon and meet the width target at its
        section.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Target (µm)"
          digits={3}
          value={study.widthUm}
          onValue={(widthUm) => edit({ widthUm })}
        />
        <Field
          label="Tolerance (±µm)"
          digits={3}
          value={study.toleranceUm}
          onValue={(toleranceUm) => edit({ toleranceUm })}
        />
      </div>
      <Field
        label="Mask A lateral limit (nm)"
        value={study.lateralLimitNm}
        onValue={(lateralLimitNm) => edit({ lateralLimitNm })}
      />
      <h3>Process variation</h3>
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="B dose (±%)"
          value={stack.dosePercent}
          onValue={(dosePercent) => patch({ dosePercent })}
        />
        <Field
          label="Etch rate (±%)"
          value={study.variationPercent}
          onValue={(variationPercent) => edit({ variationPercent })}
        />
      </div>
      <label>
        Sample weights
        <select
          value={stack.distribution}
          onChange={(e) =>
            patch({
              distribution: e.target.value as StackDesign['distribution']
            })
          }
        >
          <option value="centered">Centered (25%, 50%, 25%)</option>
          <option value="uniform">Equal (⅓ each)</option>
        </select>
      </label>
      <p>
        Nine combinations of low, nominal and high settings. Both etches share
        the same rate variation.
      </p>
      <h3>Measurement points</h3>
      {points.map((point, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
          {(['x', 'y'] as const).map((axis) => (
            <Field
              key={axis}
              label={'P' + (i + 1) + ' ' + axis.toUpperCase() + ' (µm)'}
              digits={3}
              value={point[axis]}
              onValue={(n) => {
                const next = { ...point, [axis]: n }

                if (!i) {
                  edit({ probe: next })
                } else {
                  patch({
                    probes: stack.probes.map((p, k) => (k === i - 1 ? next : p))
                  })
                }
              }}
            />
          ))}
          <button
            aria-label={'Remove P' + (i + 1)}
            disabled={i === 0 || points.length <= 2}
            onClick={() =>
              patch({ probes: stack.probes.filter((_, k) => k !== i - 1) })
            }
          >
            ×
          </button>
        </div>
      ))}
      <button
        disabled={points.length >= 6}
        onClick={() => {
          const y = [0.25, -0.25, 0.5, -0.5, 0, 0.75].find(
            (v) => !points.some((p) => p.x === probe.x && p.y === v)
          )

          if (y === undefined) {
            return
          }

          patch({ probes: [...stack.probes, { x: probe.x, y }] })
        }}
      >
        Add probe
      </button>
      <details>
        <summary>Wafer rate profile</summary>
        <p>
          Static radial profile on a {substrate.diameterMm} mm wafer. Rates are
          in nm/min.
        </p>
        <Field
          label="Center rate"
          value={substrate.centerRate}
          onValue={(centerRate) =>
            edit({ substrate: { ...substrate, centerRate } })
          }
        />
        <Field
          label="Edge rate"
          value={substrate.edgeRate}
          onValue={(edgeRate) =>
            edit({ substrate: { ...substrate, edgeRate } })
          }
        />
      </details>
    </>
  )
}

export function StackEditor({ studio: t }: Props) {
  return (
    <fieldset
      disabled={t.busy}
      className="ps-fields m-0 p-0 border-0 flex flex-col gap-3.5 min-w-0 [&_h3]:text-[13px] [&_h3]:mt-1"
    >
      {t.panel === 'Recipe' && <Recipe studio={t} />}
      {t.panel === 'Flow' && <Layers studio={t} />}
      {t.panel === 'Search' && <Search studio={t} />}
    </fieldset>
  )
}
