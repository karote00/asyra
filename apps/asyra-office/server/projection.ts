import type { Run } from '../src/work/contracts'
import { digest, type Reading } from './source'

const stallAge = 3 * 60 * 60 * 1000
const maxGap = 15000

export function projectRuns(epoch: string) {
  const tracked = new Map<
    string,
    { run: Run; progress: string; seen: number }
  >()

  function project(input: Reading, now: number, tokens: number | null) {
    const { identity, progress, ...fields } = input
    const old = tracked.get(input.thread)
    const continued =
      old &&
      old.run.turn === input.turn &&
      old.run.active === input.active &&
      old.run.wait === input.wait &&
      now >= old.seen &&
      now - old.seen <= maxGap
    const observedSince = continued ? old.run.observedSince : now
    let checkpoint: number | null = null

    if (continued) {
      checkpoint = old.progress === progress ? old.run.checkpoint : now
    }

    const stalled =
      input.active &&
      !input.wait &&
      now - (checkpoint ?? observedSince) >= stallAge
    const revision = digest([
      epoch,
      identity,
      observedSince,
      checkpoint,
      stalled
    ])

    if (old && old.run.revision === revision && old.run.tokens === tokens) {
      old.seen = now

      return old.run
    }

    const run = {
      ...fields,
      revision,
      tokens,
      observedSince,
      checkpoint,
      stalled
    }

    tracked.set(input.thread, { run, progress, seen: now })

    return run
  }

  function retain(ids: Set<string>) {
    for (const key of tracked.keys()) {
      if (!ids.has(key)) {
        tracked.delete(key)
      }
    }
  }

  return { project, retain }
}
