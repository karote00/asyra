import type { MouseEventHandler } from 'react'
import type { Phase, Scenario } from '@/lib/ci-atlas'
import { traces } from '@/lib/ci-atlas'
import type { Station } from '@/lib/ci-stations'

export type Inspect = (station: Station) => MouseEventHandler<HTMLButtonElement>

export function CiMap({
  scenario,
  active,
  inspect
}: {
  scenario: Scenario
  active?: Phase
  inspect: Inspect
}) {
  const trace = traces[scenario]
  const blocked = trace.rejected && (!active || active === 'verify')
  const accepted = !active && !trace.rejected
  const worker = trace.groups === 1
  const existing = trace.steps.some((step) => step.station === 'proof')
  const result = blocked ? 'Rejected' : 'Verified'
  const origin = worker
    ? 'File observations'
    : trace.reused + ' original results'
  const captions = {
    desk: ['Local', 'Before push'],
    plan: ['Planner', trace.observations.length + ' required'],
    pool: ['Workers', worker ? '1 group' : '0 groups'],
    verify: ['Validator', active && active !== 'verify' ? 'Pending' : result],
    proof: ['Evidence', existing ? origin : 'No prior results'],
    main: ['Main', blocked ? 'Blocked' : 'After merge']
  } as const

  return (
    <div className="ci-map" data-active={active} data-blocked={blocked}>
      <svg viewBox="0 0 1200 420" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <pattern
            id="ci-grid"
            width="80"
            height="40"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 0L80 40M0 40L80 0"
              stroke="#7bcaff"
              strokeWidth=".7"
              opacity=".12"
            />
          </pattern>
        </defs>
        <rect width="1200" height="420" fill="url(#ci-grid)" />
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path className="ci-local" d="M150 172H267L303 154L339 172H450" />
          <path
            className="ci-run"
            data-lit={worker}
            d="M450 172H566L602 154H750H857L893 172H1050"
          />
          <path
            className="ci-bypass"
            data-lit={!worker}
            d="M450 172L620 257H880L1050 172"
          />
          <path
            className="ci-read"
            data-lit={existing}
            d="M300 342V247L450 172"
          />
          <path
            className="ci-write"
            data-lit={accepted}
            d="M1050 172L700 347H300"
          />
          <path
            className="ci-merge"
            data-lit={accepted}
            d="M1050 172V267L900 342"
          />
          <path
            className="ci-index"
            data-lit={accepted}
            d="M900 342L790 397H410L300 342"
          />
        </g>
        <g className="ci-arrows">
          <path className="ci-local" d="M287 154l10 4-4 11" />
          <path
            className="ci-run"
            data-lit={worker}
            d="M587 152l10 5-4 11M872 151l4 11-10 4"
          />
          <path
            className="ci-read"
            data-lit={existing}
            d="M307 232l10 6-4 10"
          />
          <path
            className="ci-write"
            data-lit={accepted}
            d="M593 337l-11 10 11 10"
          />
          <path
            className="ci-merge"
            data-lit={accepted}
            d="M1034 267l-4 10 10 4"
          />
          <path
            className="ci-index"
            data-lit={accepted}
            d="M593 387l-11 10 11 10"
          />
        </g>
      </svg>
      {(Object.keys(captions) as (keyof typeof captions)[]).map((id) => (
        <button
          key={id}
          className="ci-station"
          type="button"
          data-station={id}
          aria-current={id === active ? 'step' : undefined}
          data-idle={(id === 'pool' && !worker) || (id === 'main' && blocked)}
          aria-haspopup="dialog"
          onClick={inspect(id)}
        >
          <span className="ci-art" aria-hidden="true" />
          <span className="ci-station-label">
            {captions[id][0]}
            <small>{captions[id][1]}</small>
          </span>
        </button>
      ))}
      {!worker && <span className="ci-shortcut">Direct to validation</span>}
    </div>
  )
}
