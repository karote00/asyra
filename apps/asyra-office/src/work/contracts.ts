export type Status = 'inProgress' | 'completed' | 'failed' | 'interrupted'
export interface Attempt {
  id: string
  status: Status
  start: number | null
  end: number | null
  cause: string | null
}
export interface Target {
  thread: string
  turn: string
  revision: string
}
export type Run = Target & {
  title: string
  project: string
  parent: string | null
  status: Status
  attempts: Attempt[]
  wait: 'approval' | 'input' | null
  repeated: boolean
  stalled: boolean
  observedSince: number
  checkpoint: number | null
  updated: number
  tokens: number | null
  active: boolean
}
export type Outcome =
  'pending' | 'acknowledged' | 'unknown' | 'verified' | 'rejected' | 'finished'
export type Receipt = Target & {
  id: string
  actor: string
  at: number
  outcome: Outcome
  checked: number | null
  after: Status | null
  evidence: string | null
}
export interface Snapshot {
  source: string | null
  connected: boolean
  allowed: boolean
  labId: string | null
  checked: number
  partial: boolean
  storage: boolean
  runs: Run[]
  history: Receipt[]
}

export function issue(run: Run) {
  if (run.wait === 'approval') {
    return 'Approval requested'
  }

  if (run.wait === 'input') {
    return 'Input requested'
  }

  if (run.repeated) {
    return '3 matching failures'
  }

  if (run.stalled) {
    return 'No progress for 3 hours'
  }

  return null
}

export function statusName(status: Status) {
  return {
    inProgress: 'Running',
    failed: 'Failed',
    completed: 'Completed',
    interrupted: 'Interrupted'
  }[status]
}

export function targetOf({ thread, turn, revision }: Target): Target {
  return { thread, turn, revision }
}

export const operationsEndpoint = '/api/office/operations'
