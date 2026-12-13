import { CheckSites } from './check-sites'
import { useRef, useState } from 'react'
import {
  measurementByteLimit,
  measurementHeader,
  resolveMeasurementMap,
  type MeasurementMap,
  type MeasurementReport
} from '../../analysis/wafer/measurement-map'
import type { WaferSubstrate } from '../../analysis/wafer/process'
import { downloadText } from '../projects/download-project'

const exampleCsv = [
  measurementHeader,
  'A,0,0,500,400,60,fit,',
  'A,24,0,500,396,60,fit,',
  'A,-24,0,500,412,60,fit,',
  'A,0,24,500,408,60,fit,',
  'A,0,-24,500,400,60,fit,',
  'B,-24,24,500,422,60,check,79',
  'B,24,-24,500,394,60,check,106'
].join('\n')

interface StudyInput extends MeasurementMap {
  reference: string
}

function Results({
  report,
  diameter
}: {
  report: MeasurementReport
  diameter: number
}) {
  const [showSites, setShowSites] = useState(false)
  const count = report.checks.length

  return (
    <div className="grid min-w-0 gap-2">
      <h3 className="font-semibold">Held-out measurements</h3>
      <p className="text-xs text-sim-secondary">
        {report.fitCount} fit sites - {count} check sites
      </p>
      <table className="w-full text-left text-xs tabular-nums">
        <caption className="sr-only">Prediction errors in nanometres</caption>
        <thead>
          <tr>
            {['Error (nm)', 'Count', 'Bias', 'RMS', 'Max |error|'].map(
              (label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              )
            )}
          </tr>
        </thead>
        <tbody>
          {(
            [
              ['Opening oxide', report.thickness],
              ['Lateral recession', report.lateral]
            ] as const
          ).map(([label, data]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {data ? (
                [
                  data.count,
                  data.bias.toFixed(2),
                  data.rms.toFixed(2),
                  data.maxAbs.toFixed(2)
                ].map((v, i) => <td key={i}>{v}</td>)
              ) : (
                <td colSpan={4}>No cross-section measurements</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-sim-secondary">
        {report.radialThickness
          ? `Radial-only fit on the same sites gives ${report.radialThickness.rms.toFixed(2)} nm RMS oxide error.`
          : 'Radial-only fit exceeds the supported rate range.'}
      </p>
      <details
        className="mt-1"
        onToggle={(e) => setShowSites(e.currentTarget.open)}
      >
        <summary className="w-fit cursor-pointer font-semibold">
          Inspect check sites ({count})
        </summary>
        {showSites && <CheckSites report={report} diameter={diameter} />}
      </details>
    </div>
  )
}

interface StudyProps {
  adapter?: { format: string; accept: string; toCsv(contents: string): string }
  recipe: WaferSubstrate
  apply: (reference: string, input: MeasurementMap) => Promise<void>
  disabled: boolean
}

function StudyEditor({ recipe, apply, disabled, adapter }: StudyProps) {
  const format = adapter?.format ?? 'CSV'
  const [draft, setDraft] = useState<StudyInput | null>(null)
  const [analysis, setAnalysis] = useState<{
    diameter: number
    report: MeasurementReport
  } | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const generation = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const source = recipe.measurementMap
  const input: StudyInput = draft ?? {
    csv: source?.csv ?? '',
    holdoutWafer: source?.holdoutWafer ?? '',
    reference: source ? recipe.rateSource : ''
  }
  let report = analysis?.diameter === recipe.diameterMm ? analysis.report : null

  if (!draft && source) {
    report = resolveMeasurementMap(source, recipe.diameterMm)
  }

  const applied = !draft && Boolean(source)

  function edit(next: StudyInput, replaceCsv = false) {
    if (replaceCsv) {
      generation.current++
    }

    setDraft(next)
    setAnalysis(null)
    setError('')
  }

  async function readFile(file: File) {
    const next = {
      ...input,
      csv: '',
      reference: file.name.slice(0, 180),
      holdoutWafer: ''
    }

    edit(next, true)
    const ticket = generation.current

    try {
      if (file.size > measurementByteLimit) {
        throw new Error('Use a measurement ' + format + ' of at most 1 MiB.')
      }

      const contents = await file.text()
      const csv = adapter ? adapter.toCsv(contents) : contents

      if (ticket === generation.current) {
        setDraft((current) => ({ ...(current ?? next), csv }))
      }
    } catch (e) {
      if (ticket === generation.current) {
        setError(e instanceof Error ? e.message : String(e))
      }
    }
  }

  function analyze() {
    try {
      const result = resolveMeasurementMap(
        { csv: input.csv, holdoutWafer: input.holdoutWafer },
        recipe.diameterMm
      )

      setAnalysis({ diameter: recipe.diameterMm, report: result })
      setError('')
    } catch (e) {
      setAnalysis(null)
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function commit() {
    setPending(true)
    try {
      await apply(input.reference, {
        csv: input.csv,
        holdoutWafer: input.holdoutWafer
      })
      setDraft(null)
      setAnalysis(null)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setPending(false)
    }
  }

  return (
    <section
      aria-label="Coordinate measurement study"
      className="grid min-w-0 max-w-3xl gap-3 py-3 text-sm"
    >
      <p>
        Fit a wafer rate field from oxide loss, then check it against reserved
        measurements from the same process.
      </p>
      <fieldset
        disabled={pending}
        className="m-0 grid min-w-0 gap-3 border-0 p-0"
      >
        <div className="flex flex-wrap items-end gap-2">
          <button onClick={() => fileInput.current?.click()}>
            Import measurement {format}
          </button>
          <input
            ref={fileInput}
            aria-label={'Measurement ' + format + ' file'}
            hidden
            type="file"
            accept={adapter?.accept ?? '.csv,text/csv'}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0]

              e.currentTarget.value = ''
              if (file) {
                void readFile(file)
              }
            }}
          />
          <button
            onClick={() =>
              edit(
                {
                  csv: exampleCsv,
                  reference: 'Synthetic directional example',
                  holdoutWafer: 'B'
                },
                true
              )
            }
          >
            Load synthetic example
          </button>
        </div>
        <details>
          <summary className="w-fit cursor-pointer font-semibold">
            View or paste CSV
          </summary>
          <p className="my-2 text-xs text-sim-secondary">
            Use wafer-center coordinates (mm), positive X right and Y up. Mark
            at least four fit positions across different radii and both axes,
            plus a check site. Side etch is optional measured recession at one
            mask edge (nm).
          </p>
          <code className="block break-all text-xs">{measurementHeader}</code>
          <textarea
            className="mt-2 w-full font-mono text-xs"
            aria-label="Measurement CSV rows"
            rows={5}
            maxLength={measurementByteLimit}
            value={input.csv}
            onChange={(e) => edit({ ...input, csv: e.target.value }, true)}
          />
        </details>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Study reference
            <input
              maxLength={180}
              value={input.reference}
              onChange={(e) => edit({ ...input, reference: e.target.value })}
            />
          </label>
          <label>
            Reserve entire wafer
            <input
              placeholder="Optional wafer ID"
              maxLength={80}
              value={input.holdoutWafer}
              onChange={(e) => edit({ ...input, holdoutWafer: e.target.value })}
            />
          </label>
        </div>
        <p className="text-xs text-sim-secondary">
          The reserved wafer contributes only to validation. All other sites
          follow their CSV assignments.
        </p>
        {!applied && (
          <button
            className="w-fit"
            disabled={!input.csv.trim() || !input.reference.trim()}
            onClick={analyze}
          >
            Analyze measurements
          </button>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {report && (
        <div className="grid min-w-0 gap-3 rounded-md border border-sim-divider bg-sim-raised p-3">
          <Results report={report} diameter={recipe.diameterMm} />
          <div className="flex flex-wrap items-center gap-2">
            {applied ? (
              <span className="text-xs font-semibold">
                Applied to current recipe
              </span>
            ) : (
              <button
                disabled={disabled || pending}
                onClick={() => void commit()}
              >
                Apply field to recipe
              </button>
            )}
            <button
              onClick={() =>
                downloadText(
                  'wafer-measurement-report.json',
                  JSON.stringify(
                    {
                      format: 'wafer-measurement-study',
                      version: 1,
                      model: 'radial-quadratic-plus-linear-xy-v1',
                      usableRadiusMm: recipe.diameterMm / 2 - 2,
                      units: {
                        position: 'mm',
                        rate: 'nm/min',
                        film: 'nm',
                        lateral: 'nm per side',
                        time: 's'
                      },
                      reference: input.reference,
                      diameterMm: recipe.diameterMm,
                      input: {
                        csv: input.csv,
                        holdoutWafer: input.holdoutWafer
                      },
                      analysis: report
                    },
                    null,
                    2
                  ),
                  'application/json'
                )
              }
            >
              Export measurement report
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export function MeasurementStudy(props: StudyProps) {
  const [visited, setVisited] = useState(false)

  return (
    <details
      className="min-w-0 md:col-span-full"
      onToggle={(e) => {
        if (e.currentTarget.open) {
          setVisited(true)
        }
      }}
    >
      <summary className="w-fit cursor-pointer font-semibold">
        Calibrate from a wafer map
      </summary>
      {visited && <StudyEditor {...props} />}
    </details>
  )
}
