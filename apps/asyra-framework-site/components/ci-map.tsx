import type { MouseEventHandler } from 'react'
import type { Scenario, TraceFrame } from '@/lib/ci-atlas'
import { traces } from '@/lib/ci-atlas'
import type { Station } from '@/lib/ci-stations'

export type Inspect = (station: Station) => MouseEventHandler<HTMLButtonElement>

// Wire coordinates follow the board. Arrowheads keep their own pixel scale.
const routes = (
  [
    { name: 'local', path: 'M150 172H450', tips: [[300, 172]] },
    { name: 'run', path: 'M450 172H750', tips: [[600, 172]] },
    { name: 'report', path: 'M750 172H1050', tips: [[900, 172]] },
    {
      name: 'bypass',
      path: 'M450 172L610 276H810L1050 172',
      tips: [[720, 276]]
    },
    { name: 'read', path: 'M300 342V212L450 172', tips: [[300, 238]] },
    { name: 'write', path: 'M1000 200V237L675 347H300', tips: [[600, 347]] },
    { name: 'merge', path: 'M1050 172V267L900 342', tips: [[1050, 249]] },
    { name: 'index', path: 'M900 342L790 397H410L300 342', tips: [[600, 397]] }
  ] as const
).map(({ name, path, tips }) => ({
  name,
  path,
  heads: tips.map(([x, y]) => (
    <g key={x} className="ci-tip">
      <use
        href="#ci-arrow"
        x={(x / 1200) * 100 + '%'}
        y={(y / 420) * 100 + '%'}
      />
    </g>
  ))
}))

export function CiMap({
  scenario,
  frame,
  inspect
}: {
  scenario: Scenario
  frame: TraceFrame
  inspect: Inspect
}) {
  const trace = traces[scenario]
  const { active, blocked, lit, current, decided } = frame
  const worker = trace.groups === 1
  const result = blocked ? 'Rejected' : 'Verified'
  const origin = worker
    ? 'File observations'
    : trace.reused + ' original results'
  const initialEvidence = trace.overview.lit.read
    ? 'Pending'
    : 'No prior results'
  const groups = worker ? '1 group' : '0 groups'
  const captions = {
    desk: ['Local', 'Before push'],
    plan: ['Planner', frame.rows.length + ' required'],
    pool: ['Workers', active === 'plan' ? 'Pending' : groups],
    verify: ['Validator', decided ? result : 'Pending'],
    proof: ['Evidence', lit.read ? origin : initialEvidence],
    main: ['Main', blocked ? 'Blocked' : 'After merge']
  } as const

  return (
    <div className="ci-map" data-active={active} data-blocked={blocked}>
      <svg aria-hidden="true">
        <defs>
          <path id="ci-arrow" d="M-7-7 7 0-7 7-4 0Z" />
        </defs>
        <svg viewBox="0 0 1200 420" preserveAspectRatio="none">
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
          <g
            className="ci-wires"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {routes.map(({ name, path }) => (
              <path
                key={name}
                className={'ci-' + name}
                data-lit={lit[name]}
                data-current={name === current}
                d={path}
              />
            ))}
          </g>
        </svg>
        <g className="ci-arrows">
          {routes.map(({ name, heads }) => (
            <g key={name} className={'ci-' + name} data-lit={lit[name]}>
              {heads}
            </g>
          ))}
        </g>
      </svg>
      {(Object.keys(captions) as (keyof typeof captions)[]).map((id) => (
        <button
          key={id}
          className="ci-station"
          type="button"
          data-station={id}
          aria-current={id === active ? 'step' : undefined}
          data-idle={
            (id === 'pool' && !worker && active !== 'plan') ||
            (id === 'main' && blocked)
          }
          aria-haspopup="dialog"
          onClick={inspect(id)}
        >
          <span className="ci-art" aria-hidden="true">
            {id === 'verify' && decided && (
              <svg viewBox="0 0 360 300">
                <path
                  transform="translate(180 179) matrix(.99 -.09 0 1 0 0)"
                  d={
                    blocked
                      ? 'M-17 -105l34 34M17 -105l-34 34'
                      : 'M-24 -89 l16 17 34 -40'
                  }
                  fill="none"
                  stroke="#f5fff9"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </span>
          <span className="ci-station-label">
            {captions[id][0]}
            <small>{captions[id][1]}</small>
          </span>
        </button>
      ))}
      {lit.bypass && <span className="ci-shortcut">Direct to validation</span>}
    </div>
  )
}
