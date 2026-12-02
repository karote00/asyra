import { useMemo, useState } from 'react'
import type { MeasurementReport } from '../../analysis/wafer/measurement-map'

export function CheckSites({
  report,
  diameter
}: {
  report: MeasurementReport
  diameter: number
}) {
  const [choice, select] = useState('')
  const [page, setPage] = useState(0)
  const byWafer = useMemo(() => {
    const groups = new Map<string, MeasurementReport['checks']>()

    for (const point of report.checks) {
      const group = groups.get(point.wafer)

      if (group) {
        group.push(point)
      } else {
        groups.set(point.wafer, [point])
      }
    }

    return groups
  }, [report])
  const wafer = byWafer.has(choice) ? choice : report.checks[0].wafer
  const sites = byWafer.get(wafer) ?? []
  const lastPage = Math.floor((sites.length - 1) / 10)
  const offset = Math.min(page, lastPage) * 10
  const radius = diameter / 2
  const markers = useMemo(
    () =>
      sites.map((p) => {
        let color = '#bfcbd2'

        if (p.residualNm >= 0.005) {
          color = '#edb163'
        } else if (p.residualNm <= -0.005) {
          color = '#65bfdb'
        }

        return (
          <circle
            key={p.x + ',' + p.y}
            cx={p.x}
            cy={-p.y}
            r={radius * 0.032}
            fill={color}
          >
            <title>
              {wafer} ({p.x}, {p.y}) mm - {p.residualNm.toFixed(2)} nm error
            </title>
          </circle>
        )
      }),
    [sites, radius, wafer]
  )

  return (
    <div className="mt-2 grid min-w-0 items-start gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <figure className="m-0">
        {byWafer.size > 1 && (
          <label>
            Check wafer
            <select
              value={wafer}
              onChange={(e) => {
                select(e.target.value)
                setPage(0)
              }}
            >
              {Array.from(byWafer.keys(), (id) => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
        )}
        <svg
          viewBox={[-radius - 2, -radius - 2, diameter + 4, diameter + 4].join(
            ' '
          )}
          role="img"
          aria-label={'Oxide residual map for wafer ' + wafer}
          className="mx-auto block w-full max-w-40"
        >
          <circle
            r={radius}
            fill="#243850"
            stroke="#859ead"
            strokeWidth={radius * 0.012}
          />
          <path
            d={`M ${-radius} 0 H ${radius} M 0 ${-radius} V ${radius}`}
            stroke="#637889"
            strokeWidth={radius * 0.009}
          />
          {markers}
        </svg>
        <figcaption className="mt-1 text-xs text-sim-secondary">
          Oxide error (nm). Blue below measured, amber above, gray within 0.005
          nm. Positive Y points up.
        </figcaption>
      </figure>
      <div className="min-w-0">
        <p className="mb-2 text-xs text-sim-secondary">
          Values in nm. Error is predicted minus measured.
        </p>
        <ul className="m-0 grid list-none gap-2 p-0">
          {sites.slice(offset, offset + 10).map((p) => (
            <li
              key={p.x + ',' + p.y}
              className="min-w-0 rounded-md border border-sim-divider p-2 text-xs"
            >
              <strong className="break-words">
                {p.wafer} - ({p.x}, {p.y}) mm
              </strong>
              <p>
                Oxide - {p.afterNm.toFixed(2)} measured,{' '}
                {p.predictedNm.toFixed(2)} predicted ({p.residualNm.toFixed(2)}{' '}
                error).
              </p>
              {p.sideNm !== null && (
                <p>
                  Lateral - {p.sideNm.toFixed(2)} measured,{' '}
                  {p.predictedSideNm.toFixed(2)} predicted (
                  {p.sideResidualNm?.toFixed(2)} error).
                </p>
              )}
            </li>
          ))}
        </ul>
        {lastPage > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              disabled={offset === 0}
              onClick={() => setPage(offset / 10 - 1)}
            >
              Previous sites
            </button>
            <span>
              {offset + 1}–{Math.min(offset + 10, sites.length)} of{' '}
              {sites.length}
            </span>
            <button
              disabled={offset / 10 >= lastPage}
              onClick={() => setPage(offset / 10 + 1)}
            >
              Next sites
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
