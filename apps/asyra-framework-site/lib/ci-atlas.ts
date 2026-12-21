// A projection of the pinned local sample. Production admission stays in scripts/ci.
export const revision = '204154d4a24f4b1007104f6cbaac41aae85a360c'
export const exampleFile =
  'apps/asyra-design/__tests__/framework-runtime-boundary.test.mjs'
export const checks = [
  'Dependency check',
  'ESLint',
  'File naming',
  'Runtime boundary',
  'App-local naming audit',
  'Debug global audit'
] as const

const cases = {
  cold: {
    title: 'Cold start',
    input:
      'An edit to the Design runtime boundary test has no eligible history.',
    summary:
      'One worker runs all six checks. The two file audits examine their full inventories.',
    members: [895, 736],
    groups: 1,
    reused: 0,
    rejected: false
  },
  identical: {
    title: 'Push again',
    input:
      'A new push on the same PR has identical inputs and eligible original results.',
    summary:
      'All six results match. The validator reopens the original evidence even with no worker.',
    members: [],
    groups: 0,
    reused: 6,
    rejected: false
  },
  changed: {
    title: 'Change one file',
    input: 'The next edit changes only the comment in that same test.',
    summary:
      'All six checks run again. Each audit checks one changed member and verifies evidence for the rest.',
    members: [1, 1],
    groups: 1,
    reused: 0,
    rejected: false
  },
  tampered: {
    title: 'Tampered evidence',
    input: 'The edit changes only the comment in the same Design test.',
    summary:
      'The report is missing a required file verification record. The validator rejects it, blocking merge and publication of successful evidence.',
    members: [1, 1],
    groups: 1,
    reused: 0,
    rejected: true
  }
} as const

export type Scenario = keyof typeof cases
export type Phase = 'plan' | 'proof' | 'pool' | 'verify'
export interface Position {
  scenario: Scenario
  step: number | null
}
export type Action = Scenario | 'next' | 'previous' | 'overview'

function trace(scenario: Scenario) {
  const item = cases[scenario]
  const steps: { station: Phase; text: string }[] = [
    {
      station: 'plan',
      text: item.input + ' The planner selects six required checks.'
    }
  ]

  if (scenario !== 'cold') {
    steps.push({
      station: 'proof',
      text: item.reused
        ? 'All inputs, rules and producer identities match the original results. The worker matrix is empty.'
        : 'The edit invalidates all six full results. The two independent audits can still use verified observations for unchanged files.'
    })
  }

  if (item.groups) {
    steps.push({
      station: 'pool',
      text: item.rejected
        ? 'One group runs all six checks. A file verification record is then removed from an audit report. The file read is still logged.'
        : item.summary
    })
  }

  const verification = item.reused
    ? 'The validator independently authenticates every original result before accepting this push.'
    : 'The validator checks launch records, observations and required results before publishing evidence.'

  steps.push({
    station: 'verify',
    text: item.rejected ? item.summary : verification
  })
  const observations = checks.map((name, index) => {
    const memberCount =
      item.members[index - (checks.length - item.members.length)]
    let outcome = item.reused ? 'Reused' : 'Executed'

    if (memberCount !== undefined) {
      outcome =
        memberCount +
        (memberCount === 1 ? ' member checked' : ' members checked')
    }

    return { name, outcome }
  })

  const fresh = checks.length - item.reused
  const worker = item.groups > 0
  const groupCount = item.groups + (worker ? ' worker group' : ' worker groups')
  const history = steps.some((step) => step.station === 'proof')

  const incoming = {
    plan: 'local',
    proof: 'read',
    pool: 'run',
    verify: worker ? 'report' : 'bypass'
  } as const
  const finished = {
    counts: [
      fresh + ' fresh checks',
      item.reused + ' reused results',
      groupCount
    ],
    rows: observations
  }

  function progress(active?: Phase) {
    if (active === 'plan') {
      return {
        counts: [
          checks.length + ' required checks',
          history ? 'Checking history' : 'No prior results',
          'Planning workers'
        ],
        rows: checks.map((name) => ({ name, outcome: 'Required' }))
      }
    }

    if (active === 'proof') {
      const outcome = worker ? 'Queued' : 'Matched'

      return {
        counts: [
          fresh + ' queued checks',
          item.reused + ' matching results',
          groupCount
        ],
        rows: checks.map((name) => ({ name, outcome }))
      }
    }

    return finished
  }

  function frame(active?: Phase) {
    const decided = active === 'verify' || !active
    const accepted = !active && !item.rejected
    const executed = worker && (active === 'pool' || decided)

    return {
      active,
      decided,
      blocked: decided && item.rejected,
      current: active && incoming[active],
      lit: {
        local: true,
        read: history && active !== 'plan',
        run: executed,
        report: worker && decided,
        bypass: !worker && decided,
        write: accepted,
        merge: accepted,
        index: accepted
      },
      ...progress(active)
    }
  }

  return {
    ...item,
    fresh,
    overview: frame(),
    steps: steps.map((step) => ({ ...step, frame: frame(step.station) }))
  }
}

// Construct once per module. Inspection, navigation and replay never rerun CI.
export const traces = {
  cold: trace('cold'),
  identical: trace('identical'),
  changed: trace('changed'),
  tampered: trace('tampered')
}

export type TraceFrame = (typeof traces)[Scenario]['overview']

export function move(position: Position, action: Action): Position {
  const { scenario, step } = position

  switch (action) {
    case 'previous':
      return step === null || step === 0
        ? position
        : { scenario, step: step - 1 }
    case 'next': {
      const next = (step ?? -1) + 1

      return {
        scenario,
        step: next < traces[scenario].steps.length ? next : null
      }
    }

    case 'overview':
      return { scenario, step: null }
    default:
      return { scenario: action, step: null }
  }
}

export function sourceUrl(file: string) {
  return 'https://github.com/karote00/asyra/blob/' + revision + '/' + file
}
