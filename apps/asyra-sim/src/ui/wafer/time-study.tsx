import { useState } from 'react'
import {
  etchTimeWindow,
  waferExposureSeconds,
  type WaferRecipe
} from '../../analysis/wafer/process'

export function WaferTimeStudy({
  recipe,
  slowestTravelNm,
  fastestTravelNm
}: {
  recipe: WaferRecipe
  slowestTravelNm: number
  fastestTravelNm: number
}) {
  const [visited, setVisited] = useState(false)
  const [limit, setLimit] = useState('')
  const [limitIncomplete, setLimitIncomplete] = useState(false)
  const [variation, setVariation] = useState('0')
  const result =
    visited && !limitIncomplete && variation.trim() !== ''
      ? etchTimeWindow(
          recipe,
          slowestTravelNm,
          fastestTravelNm,
          limit.trim() === '' ? null : Number(limit),
          Number(variation)
        )
      : null
  let windowText = 'No feasible time'

  if (result?.feasible) {
    windowText =
      limit === ''
        ? `Clearance starts at ${result.earliest} s`
        : `${result.earliest}–${result.latest} s`
  }

  return (
    <details
      className="min-w-0 max-w-full border-0 py-0 open:basis-full"
      onToggle={(event) => {
        if (event.currentTarget.open) {
          setVisited(true)
        }
      }}
    >
      <summary className="mx-3 mb-0 w-fit rounded-md border border-sim-border bg-sim-raised px-3 py-2 text-xs hover:bg-sim-hover sm:mx-4">
        <strong>Find etch time</strong>
      </summary>
      {visited && (
        <section
          aria-label="Etch time study"
          className="grid max-w-3xl gap-3 p-4 text-sm"
        >
          <p>
            Find whole-second exposures that clear every die opening. Enter the
            maximum distance the oxide may recede under one mask edge.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Maximum lateral etch per side (nm)
              <input
                type="number"
                min="0"
                step="any"
                placeholder="Optional limit"
                value={limit}
                onInput={(event) => {
                  setLimit(event.currentTarget.value)
                  setLimitIncomplete(event.currentTarget.validity.badInput)
                }}
              />
            </label>
            <label>
              Rate variation (±%)
              <input
                type="number"
                min="0"
                step="any"
                value={variation}
                onChange={(e) => setVariation(e.target.value)}
              />
            </label>
          </div>
          {result ? (
            <div className="rounded-md border border-sim-divider bg-sim-raised p-3">
              <p className="text-xs text-sim-muted">Modeled exposure window</p>
              <output
                aria-label="Modeled exposure window"
                className="text-lg font-semibold tabular-nums"
              >
                {windowText}
              </output>
              <dl className="mt-2 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt>Clearance requires</dt>
                  <dd aria-label="Clearance requires">
                    {result.earliest > waferExposureSeconds.max
                      ? `Beyond ${waferExposureSeconds.max} s`
                      : `${result.earliest} s or longer`}
                  </dd>
                </div>
                <div>
                  <dt>Lateral limit allows</dt>
                  <dd aria-label="Lateral limit allows">
                    {limit === ''
                      ? 'No limit entered'
                      : `${result.latest} s or shorter`}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-xs">
                At the recipe time of {recipe.seconds} s, up to{' '}
                {Number(result.worstRemainingNm.toFixed(2))} nm oxide remains in
                an opening and lateral etch reaches{' '}
                {Number(result.worstLateralNm.toFixed(2))} nm per side.
              </p>
            </div>
          ) : (
            <p role="alert">
              Enter a nonnegative lateral limit and a rate variation from 0 to
              less than 100%.
            </p>
          )}
          <p className="text-xs text-sim-muted">
            Rate provenance - {recipe.rateSource}. Variation is an assumed range
            around each site rate. The model covers {waferExposureSeconds.min}–
            {waferExposureSeconds.max} s.
          </p>
        </section>
      )}
    </details>
  )
}
