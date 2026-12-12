import { useState } from 'react'
import {
  measurementHeader,
  measurementByteLimit,
  resolveMeasurementMap
} from '../../analysis/wafer/measurement-map'
import type { OpticalHead } from '../../analysis/lithography/model'
import { trialAt, trialCount } from '../../analysis/pattern/study'
import { grid, type Resolution } from '../../analysis/pattern/mask'
import { formatMeasurement as fmt } from '../../presentation/format-measurement'
import { colors } from '../../render-app/pattern-frame'
import { Field, Times, type Editor } from './controls'
import type { Studio } from './use-study'

function Calibration({ study, edit, warn }: Editor) {
  const s = study.substrate
  const [csv, setCsv] = useState(s.measurementMap?.csv ?? '')
  const [holdout, setHoldout] = useState(s.measurementMap?.holdoutWafer ?? '')
  const report = s.measurementMap
    ? resolveMeasurementMap(s.measurementMap, s.diameterMm)
    : null

  return (
    <details>
      <summary>Calibrate with measurements</summary>
      <p>Use separate fit and check wafers. CSV header</p>
      <code>{measurementHeader}</code>
      <label>
        Measurement CSV
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0]

            if (!file) {
              return
            }

            if (file.size > measurementByteLimit) {
              return warn('Choose a CSV under 1 MiB.')
            }

            try {
              setCsv(await file.text())
            } catch {
              warn('Could not read measurement file.')
            }
          }}
        />
      </label>
      <label>
        Measurements
        <textarea value={csv} onChange={(e) => setCsv(e.target.value)} />
      </label>
      <label>
        Check wafer
        <input value={holdout} onChange={(e) => setHoldout(e.target.value)} />
      </label>
      <button
        onClick={() => {
          try {
            const measurementMap = { csv, holdoutWafer: holdout.trim() }
            const { field } = resolveMeasurementMap(
              measurementMap,
              s.diameterMm
            )

            edit({
              substrate: {
                ...s,
                centerRate: field.centerRate,
                edgeRate: field.edgeRate,
                measurementMap,
                rateSource: 'User measurements'
              }
            })
          } catch (error) {
            warn(
              error instanceof Error
                ? error.message
                : 'Invalid calibration file'
            )
          }
        }}
      >
        Fit rates
      </button>
      {report && (
        <>
          <p>
            {report.fitCount} fit points - {report.checks.length} checks
          </p>
          <p>
            Bias {fmt(report.thickness.bias)} nm. RMS{' '}
            {fmt(report.thickness.rms)} nm. Maximum error{' '}
            {fmt(report.thickness.maxAbs)} nm.
          </p>
          <details>
            <summary>Point residuals</summary>
            {report.checks.map((p, i) => (
              <p key={i}>
                {p.wafer} ({p.x}, {p.y}) - {fmt(p.residualNm)} nm
              </p>
            ))}
          </details>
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
    </details>
  )
}

function Equipment({ studio: t }: { studio: Studio }) {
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
      <div className="ps-row">
        {['Head A', 'Head B'].map((name, i) => (
          <button
            key={name}
            aria-pressed={head === i}
            onClick={() => setHead(i)}
          >
            <span
              aria-hidden="true"
              className="ps-head"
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
      <div className="ps-pair">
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
      <div className="ps-row">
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
    </details>
  )
}

export function Recipe({ studio: t }: { studio: Studio }) {
  const { study, edit, warn } = t
  const s = study.substrate

  const patch = (values: Partial<typeof s>) =>
    edit({ substrate: { ...s, ...values } })

  return (
    <fieldset disabled={t.busy} className="ps-fields">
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
        <div className="ps-pair">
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
      <Calibration study={study} edit={edit} warn={warn} />
      <details>
        <summary>Model and limits</summary>
        <p>
          365 nm line illumination, 0.125 µm Gaussian spread, fixed absorption,
          vertical development and isotropic oxide removal. Each die repeats
          this field. The bath varies by location, with no transient flow model.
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
    <fieldset className="ps-fields" disabled={t.busy}>
      <h2>Target the silicon opening</h2>
      <p>
        Measure the connected width through the crosshair after oxide removal.
        Click the mask to move the probe.
      </p>
      <div className="ps-pair">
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
