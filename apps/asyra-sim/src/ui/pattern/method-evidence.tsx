import { useState } from 'react'
import type { ProcessEvidence } from '../../analysis/program/evidence'
import { formatMeasurement as fmt } from '../../presentation/format-measurement'

export function MethodConditions({ evidence }: { evidence: ProcessEvidence }) {
  return (
    <details className="break-words">
      <summary>Recorded method conditions</summary>
      {Array.from(new Set(evidence.conditions)).map((text) => (
        <p key={text}>{text}</p>
      ))}
    </details>
  )
}

export function CheckSummary({
  checks
}: {
  checks: ProcessEvidence['checks']
}) {
  const { errors, fitCount, maxErrorNm, accepted } = checks
  const [shown, show] = useState(25)

  if (maxErrorNm === null) {
    return <p>Engineering estimate. No independent measurements supplied.</p>
  }

  return (
    <>
      <p>
        {fitCount} fitted sites, {errors.length} reserved. Maximum absolute
        error {fmt(maxErrorNm)} nm.
      </p>
      {accepted === false && (
        <p role="alert">The selected validation limit was exceeded.</p>
      )}
      <p>Predicted minus observed thickness (nm)</p>
      <div className="max-h-44 overflow-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th>Predicted</th>
              <th>Measured</th>
              <th>Error</th>
            </tr>
          </thead>
          <tbody>
            {errors.slice(0, shown).map((e, i) => (
              <tr key={i}>
                <td>{fmt(e.predictedNm)}</td>
                <td>{fmt(e.observedNm)}</td>
                <td>{fmt(e.residualNm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown < errors.length && (
        <button onClick={() => show(shown + 25)}>Show more check sites</button>
      )}
    </>
  )
}
