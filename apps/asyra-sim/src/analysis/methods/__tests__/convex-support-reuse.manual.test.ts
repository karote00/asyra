import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import {
  ORIGINAL_PART_METHOD,
  queryOriginalPartPair
} from '../original-part-method'
import { OriginalMeshQuery } from '../original-mesh-query'
import {
  runClearanceQueries,
  type OfficialPairEvidence
} from '../official-method'
import { representativeSnapshot } from './representative-fixture'

afterEach(() => {
  vi.doUnmock('../../../domain/kinematic-algebra')
  vi.resetModules()
})

it('preserves the complete recorded scenario-zero population and charged work', async () => {
  const controlFile = process.env.SIM_SUPPORT_REUSE_CONTROL_FILE

  if (!controlFile) {
    throw new Error('Missing reviewed population control')
  }

  const controlText = readFileSync(controlFile, 'utf8')
  const controlSha256 = createHash('sha256').update(controlText).digest('hex')

  expect(controlSha256).toBe(
    'b79710033eadf5263f17b13744c754c58ef353abd65f85fedd318cf940014f99'
  )
  const control = JSON.parse(controlText) as {
    manifest: { inputHash: string }
    work: number
    evaluations: number
    coverage: string
    pairs: OfficialPairEvidence[]
  }
  const snapshot = await representativeSnapshot(0)
  const inputHash = createHash('sha256')
    .update(JSON.stringify(snapshot))
    .digest('hex')

  expect(inputHash).toBe(control.manifest.inputHash)
  expect(snapshot.budget.maxDurationMs).toBe(30000)
  const started = performance.now()

  const checkpoint = () => {
    if (performance.now() - started >= snapshot.budget.maxDurationMs) {
      throw new Error('Analysis exceeded its declared wall-time budget.')
    }
  }

  const context = new OriginalMeshQuery(checkpoint)
  const pairs: OfficialPairEvidence[] = []
  let result: ReturnType<typeof runClearanceQueries> | undefined
  let error: string | undefined

  try {
    result = runClearanceQueries(
      snapshot,
      ORIGINAL_PART_METHOD,
      (query, settings, check) =>
        queryOriginalPartPair(query, settings, check, context),
      checkpoint,
      (pair) => pairs.push(pair)
    )
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught)
  }

  const milliseconds = performance.now() - started
  const output = fileURLToPath(
    new URL(
      '../../../../../../tmp/capacity/convex-support-reuse.json',
      import.meta.url
    )
  )

  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(
    output,
    JSON.stringify(
      {
        description:
          'Canonical arithmetic reuse - full recorded partial population parity, not G4',
        controlSha256,
        inputHash,
        runtimeBudgetMs: snapshot.budget.maxDurationMs,
        milliseconds,
        work: context.work,
        evaluations: result?.evaluations,
        coverage: result?.coverage,
        error,
        firstPartialPair: pairs.find(
          (pair) => pair.evidence.coverage === 'partial'
        )?.pairId,
        pairs
      },
      null,
      2
    ) + '\n'
  )
  expect(error).toBeUndefined()
  expect(context.work).toBe(500197)
  expect(context.work).toBe(control.work)
  expect(result?.evaluations).toBe(20265)
  expect(result?.evaluations).toBe(control.evaluations)
  expect(result?.coverage).toBe('partial')
  expect(result?.coverage).toBe(control.coverage)
  // The authoritative control is persisted JSON (which cannot encode -0).
  // Local receipts above separately compare every binary64 output bit.
  expect(JSON.stringify(pairs)).toBe(JSON.stringify(control.pairs))
}, 45000) // actual geometry invocation retains its existing 30000 ms runtime deadline. // Test harness allowance includes fixture creation/receipt comparison. The
