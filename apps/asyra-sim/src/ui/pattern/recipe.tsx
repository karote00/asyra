import { resolveMeasurementMap } from '../../analysis/wafer/measurement-map'
import { MeasurementStudy } from '../wafer/measurement-study'
import type { OpticalHead } from '../../analysis/lithography/model'
import { trialAt, trialCount } from '../../analysis/pattern/study'
import { grid, type Resolution } from '../../analysis/pattern/mask'
import { formatMeasurement as fmt } from '../../presentation/format-measurement'
import { colors } from '../../render-app/pattern-frame'
import {
  baseProgram,
  catalog,
  objectives
} from '../../analysis/program/catalog'
import type { Objective } from '../../extensions/process'
import { Field, Times } from './controls'
import type { Studio } from './use-study'

export function Equipment({ studio: t }: { studio: Studio }) {
  const { study, edit, head, setHead } = t
  const source = trialAt(study, t.index).source
  const index = study.sources.indexOf(source)
  const emitter = source.heads[head]

  const update = (patch: Partial<typeof source>) =>
    edit({
      sources: study.sources.map((v, i) =>
        index === i ? { ...v, ...patch } : v
      )
    })

  const change = (patch: Partial<OpticalHead>) => {
    const heads = structuredClone(source.heads)

    heads[head] = { ...emitter, ...patch }
    update({ heads })
  }

  return (
    <details>
      <summary>Light sources</summary>
      <p>
        Drag a head in the 3D view or enter its position. Heights are measured
        from the resist.
      </p>
      <div className="ps-row flex flex-wrap items-center gap-2">
        {['Head A', 'Head B'].map((name, i) => (
          <button
            key={name}
            aria-pressed={head === i}
            onClick={() => setHead(i)}
          >
            <span
              aria-hidden="true"
              className="ps-head inline-block size-2.5 rounded-[3px] mr-1.5"
              style={{
                backgroundColor:
                  '#' +
                  (i ? colors.headB : colors.headA)
                    .toString(16)
                    .padStart(6, '0')
              }}
            />
            {name}
          </button>
        ))}
      </div>
      <div className="ps-pair grid grid-cols-2 gap-3">
        <Field
          label="Position X (µm)"
          value={emitter.x}
          onValue={(x) => change({ x })}
        />
        <Field
          label="Height (µm)"
          value={emitter.height}
          onValue={(height) => change({ height })}
        />
        <Field
          label="Angle (rad)"
          digits={3}
          value={emitter.angle}
          onValue={(angle) => change({ angle })}
        />
        <Field
          label="Power (W/m²)"
          value={emitter.irradiance}
          onValue={(irradiance) => change({ irradiance })}
        />
        <Field
          label="Phase (°)"
          value={source.phase}
          onValue={(phase) => update({ phase })}
        />
        <label>
          Light
          <select
            value={Number(source.coherent)}
            onChange={(e) => update({ coherent: e.target.value === '1' })}
          >
            <option value="1">Coherent</option>
            <option value="0">Independent</option>
          </select>
        </label>
      </div>
      <p>
        X ±4 µm, height 3–12 µm, angle ±0.1 rad, power 0–12 W/m², phase ±180°.
      </p>
      {!study.stack && (
        <>
          <label>
            Light setting
            <select
              value={index}
              onChange={(e) =>
                t.choose({
                  id: '',
                  index:
                    (Number(e.target.value) * trialCount(study)) /
                    study.sources.length
                })
              }
            >
              {study.sources.map((s, i) => (
                <option key={i} value={i}>
                  Pair {i + 1} - {fmt(s.phase)}°
                </option>
              ))}
            </select>
          </label>
          <div className="ps-row flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                const phase =
                  source.phase > 165 ? source.phase - 15 : source.phase + 15

                edit({ sources: [...study.sources, { ...source, phase }] })
              }}
            >
              Add phase variant
            </button>
            <button
              disabled={study.sources.length === 1}
              onClick={() =>
                edit({ sources: study.sources.filter((_, i) => i !== index) })
              }
            >
              Remove
            </button>
          </div>
        </>
      )}
    </details>
  )
}

export function Recipe({ studio: t }: { studio: Studio }) {
  const { study, edit, warn } = t
  const s = study.substrate

  const patch = (values: Partial<typeof s>) =>
    edit({ substrate: { ...s, ...values } })

  return (
    <fieldset
      disabled={t.busy}
      className="ps-fields m-0 p-0 border-0 flex flex-col gap-3.5 min-w-0"
    >
      <h2>Process times</h2>
      <p>
        Preview the first value. Separate alternatives with commas to try them
        in Search.
      </p>
      <Times
        label="Exposure (s)"
        values={study.exposureSeconds}
        set={(exposureSeconds) => edit({ exposureSeconds })}
        warn={warn}
      />
      <Times
        label="Development (s)"
        values={study.developmentSeconds}
        set={(developmentSeconds) => edit({ developmentSeconds })}
        warn={warn}
      />
      <Times
        label="Wet etch (s)"
        values={study.etchSeconds}
        set={(etchSeconds) => edit({ etchSeconds })}
        warn={warn}
      />
      <Equipment studio={t} />
      <details>
        <summary>Wafer and material stack</summary>
        <p>800 nm positive resist on thermal oxide and silicon.</p>
        <div className="ps-pair grid grid-cols-2 gap-3">
          <label>
            Diameter (mm)
            <select
              disabled={!!s.measurementMap}
              value={s.diameterMm}
              onChange={(e) => patch({ diameterMm: Number(e.target.value) })}
            >
              {[100, 150, 200, 300].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <Field
            label="Die pitch (mm)"
            value={s.pitchMm}
            onValue={(pitchMm) => patch({ pitchMm })}
          />
          <Field
            label="Oxide (nm)"
            value={s.oxideNm}
            onValue={(oxideNm) => patch({ oxideNm })}
          />
          <label>
            Grid
            <select
              value={study.columns}
              onChange={(e) =>
                edit({ columns: Number(e.target.value) as Resolution })
              }
            >
              {[64, 128, 256].map((x) => (
                <option key={x} value={x}>
                  {x} × {x / 2}
                </option>
              ))}
            </select>
          </label>
          {!s.measurementMap && (
            <>
              <Field
                label="Center (nm/min)"
                value={s.centerRate}
                onValue={(centerRate) => patch({ centerRate })}
              />
              <Field
                label="Edge (nm/min)"
                value={s.edgeRate}
                onValue={(edgeRate) => patch({ edgeRate })}
              />
            </>
          )}
        </div>
      </details>
      <div
        className="ps-calibration grid min-w-0 gap-2.5 wrap-anywhere [&_:is(section,fieldset,section_.grid)]:grid-cols-1
        [&_table]:table-fixed [&_table_:is(td,th)]:text-[11px] [&_table_:is(td,th)]:py-[7px] [&_table_:is(td,th)]:px-0.5
        [&_table_tr>:first-child]:w-[28%] [&_table_tr>:nth-child(2)]:w-[15%]"
      >
        <MeasurementStudy
          recipe={s}
          adapter={catalog.get(
            'measurement',
            (study.program ?? baseProgram).methods.measurement
          )}
          disabled={t.busy}
          apply={async (reference, measurementMap) => {
            const { field } = resolveMeasurementMap(
              measurementMap,
              s.diameterMm
            )

            await t.commitChange({
              substrate: {
                ...s,
                centerRate: field.centerRate,
                edgeRate: field.edgeRate,
                rateSource: reference.trim(),
                measurementMap
              }
            })
          }}
        />
        {s.measurementMap && (
          <>
            <p>Applied wafer map - {s.rateSource}</p>
            <button
              onClick={() => {
                const substrate = { ...s, rateSource: 'Engineering assumption' }

                delete substrate.measurementMap
                edit({ substrate })
              }}
            >
              Use manual rates
            </button>
          </>
        )}
      </div>
      <details>
        <summary>Model and limits</summary>
        <p>
          365 nm line illumination, 0.125 µm Gaussian spread, fixed absorption,
          vertical development and isotropic oxide removal. Each die repeats
          this field. The bath varies by location, with no transient flow model.
        </p>
        <p>
          Wet strip removes resist from the top, opening edges and unsupported
          underside. Playback shows relative progress. The solvent rate is
          uncalibrated. The oxide stays fixed after rinsing.
        </p>
        <p>
          {s.rateSource}. Results are estimates. Validate with measurements
          before fabrication.
        </p>
      </details>
    </fieldset>
  )
}

export function Search({ studio: t }: { studio: Studio }) {
  const { study, edit } = t

  return (
    <fieldset
      className="ps-fields m-0 p-0 border-0 flex flex-col gap-3.5 min-w-0"
      disabled={t.busy}
    >
      <h2>Target the silicon opening</h2>
      <label>
        Optimize for
        <select
          value={(study.program ?? baseProgram).objective}
          onChange={(event) =>
            edit({
              program: {
                ...(study.program ?? baseProgram),
                objective: event.target.value as Objective
              }
            })
          }
        >
          {Object.entries(objectives).map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
      </label>
      {study.program?.objective === 'balanced' && (
        <div>
          <Field
            label="Time cost (nm per minute)"
            value={study.program.timeCostNmPerMinute}
            onValue={(timeCostNmPerMinute) =>
              edit({
                program: {
                  ...(study.program ?? baseProgram),
                  timeCostNmPerMinute
                }
              })
            }
          />
          <p>
            Add this many nanometers to the worst width error for each minute of
            active time. Lower scores win.
          </p>
        </div>
      )}
      <p>
        Only settings within every limit can win. Active time counts exposure,
        development and etching.
      </p>
      <p>
        Measure the connected width through the crosshair after oxide removal.
        Click the mask to move the probe.
      </p>
      <div className="ps-pair grid grid-cols-2 gap-3">
        <Field
          label="Width (µm)"
          value={study.widthUm}
          digits={3}
          onValue={(widthUm) => edit({ widthUm })}
        />
        <Field
          label="Tolerance ± (µm)"
          value={study.toleranceUm}
          digits={4}
          onValue={(toleranceUm) => edit({ toleranceUm })}
        />
        <Field
          label="Probe X (µm)"
          value={study.probe.x}
          digits={3}
          onValue={(x) => edit({ probe: { ...study.probe, x } })}
        />
        <Field
          label="Probe Y (µm)"
          value={study.probe.y}
          digits={3}
          onValue={(y) => edit({ probe: { ...study.probe, y } })}
        />
        <Field
          label="Lateral limit (nm)"
          value={study.lateralLimitNm}
          onValue={(lateralLimitNm) => edit({ lateralLimitNm })}
        />
        <Field
          label="Rate variation ± (%)"
          value={study.variationPercent}
          onValue={(variationPercent) => edit({ variationPercent })}
        />
      </div>
      <p>
        Minimum tolerance {grid(study.columns).pitch * 2} µm. Every printable
        die must clear the oxide and meet both limits across the rate range.
      </p>
      <p>
        {study.sources.length} light settings × {study.exposureSeconds.length}{' '}
        exposures × {study.developmentSeconds.length} development times ×{' '}
        {study.etchSeconds.length} etch times.
      </p>
      {study.lateralLimitNm < study.substrate.oxideNm && (
        <p role="alert">
          Clearing {study.substrate.oxideNm} nm of oxide requires at least that
          much lateral travel. Increase the limit.
        </p>
      )}
    </fieldset>
  )
}
