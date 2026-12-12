import { sites } from './district'
export const records = ['Unknown', 'Requested', 'Obtained'] as const
export const contacts = [
  'Not arranged',
  'Relative',
  'Radio',
  'Message'
] as const
export const places = ['Pick a place', 'west', 'east'] as const
export const steps = ['Building plans', 'Reviewed', 'Practice'] as const

export interface Plan {
  report: (typeof records)[number]
  contact: (typeof contacts)[number]
  gathering: (typeof places)[number]
  checks: boolean[]
}

export const blank = (): Plan => ({
  report: 'Unknown',
  contact: 'Not arranged',
  gathering: 'Pick a place',
  checks: [false, false, false]
})

export type Book = Plan[]

export function restore(raw: string | null): Book {
  if (!raw) {
    return sites.map(blank)
  }

  const data = JSON.parse(raw)

  if (!Array.isArray(data) || data.length !== sites.length) {
    throw new Error('Invalid household file')
  }

  return data.map((p) => {
    if (
      !p ||
      !records.includes(p.report) ||
      !contacts.includes(p.contact) ||
      !places.includes(p.gathering) ||
      !Array.isArray(p.checks) ||
      p.checks.length !== 3 ||
      p.checks.some((v: unknown) => typeof v !== 'boolean') ||
      (p.report !== 'Obtained' && p.checks[1])
    ) {
      throw new Error('Invalid household record')
    }

    return {
      report: p.report,
      contact: p.contact,
      gathering: p.gathering,
      checks: p.checks
    }
  })
}

export function updatePlan(
  book: Book,
  index: number,
  patch: Partial<Plan>
): Book {
  return book.map((p, i) => {
    if (i !== index) {
      return p
    }

    const next = { ...p, ...patch, checks: [...(patch.checks ?? p.checks)] }

    if (next.report !== 'Obtained') {
      next.checks[1] = false
    }

    return next
  })
}

export function progress(p: Plan) {
  const complete = [
    ...p.checks,
    p.report === 'Obtained',
    p.contact !== contacts[0],
    p.gathering !== places[0]
  ].filter(Boolean).length
  let next = 'Review the plan with your household regularly.'

  if (!p.checks[0]) {
    next =
      'Ask your building manager for the building permit, plans and previous reports.'
  } else if (p.report !== 'Obtained') {
    next =
      'Ask your local building authority about screening records and an initial evaluation by a qualified organization.'
  } else if (!p.checks[1]) {
    next =
      'Bring the report to a qualified professional and discuss further evaluation or retrofit options.'
  } else if (complete < 6) {
    next =
      'Agree on a meeting point and backup contacts, then practice as a family.'
  }

  return { complete, next }
}

export const sources = [
  ['Official contacts', 'https://www.nlma.gov.tw/ch/titlelist/areanu/4971'],
  [
    'Family card',
    'https://www.nfa.gov.tw/cht/index.php?article_id=14929&code=list&flag=detail&ids=21'
  ],
  [
    'Earthquake guidance',
    'https://www.nfa.gov.tw/pro/index.php?article_id=16075&code=list&flag=detail&ids=113'
  ]
] as const
