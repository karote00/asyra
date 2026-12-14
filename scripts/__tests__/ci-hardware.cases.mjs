import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

export function checkHardwareRouting({
  gate,
  workflow,
  classify,
  workspace,
  bim
}) {
  const prefix = bim + '/e2e/'
  const proofs = readdirSync(prefix)
    .filter(
      (file) =>
        file.endsWith('.spec.ts') &&
        /1000\s*\/\s*60/.test(readFileSync(prefix + file, 'utf8'))
    )
    .map((file) => file.slice(0, -8))

  // Some files check structural costs on software and timing only on a GPU.
  proofs.push(
    'creation-performance',
    'landmark-edit-performance',
    'landmark-performance',
    'multi-drag-performance'
  )
  proofs.sort()
  assert.ok(proofs.includes('landmark-admission'))
  const paths = proofs.map((name) => prefix + name + '.spec.ts')
  const ordinary = prefix + 'selection.spec.ts'
  const mixed = classify([...paths, ordinary, bim + '/playwright.config.ts'])

  for (const result of [
    mixed,
    classify(paths),
    classify([prefix + 'landmark-admission.spec.ts'])
  ]) {
    const inputs = [
      ...workspace(result, bim).e2eSelection.inputs,
      ...result.executionPlan.checks.e2e.bimBrowser.files
    ]

    assert.deepEqual(
      inputs.filter((file) => paths.includes(file)),
      []
    )
    assert.deepEqual(inputs, [prefix + 'move-completion.spec.ts'])
    assert.deepEqual(result.executionPlan.checks.e2e.bimLandmarks, [])
    assert.deepEqual(result.executionPlan.checks.e2e.bimHardware, [])
  }

  assert.deepEqual(mixed.executionPlan.checks.e2e.bimHardwareChanges, proofs)
  const large = classify([], 'weekly').executionPlan.checks.e2e.bimBrowser.files

  for (const name of ['creation-performance', 'landmark-performance']) {
    assert.ok(large.includes(prefix + name + '.spec.ts'))
  }

  for (const cadence of ['daily', 'weekly', 'release']) {
    assert.deepEqual(
      classify([], cadence).executionPlan.checks.e2e.bimHardware,
      proofs
    )
  }

  assert.deepEqual(
    classify([], 'full').executionPlan.checks.e2e.bimHardware,
    []
  )
  const { jobs } = workflow('main')

  assert.match(
    jobs.scope.outputs.bim_hardware,
    /steps.scope.outputs.bim_hardware/
  )
  assert.match(gate.strategy.matrix.proof, /needs.scope.outputs.bim_hardware/)
  assert.equal(gate.strategy['max-parallel'], 1)
  assert.equal(gate.strategy['fail-fast'], false)
  assert.ok(
    gate.steps.some((step) =>
      step.run?.includes('e2e/${{ matrix.proof }}.spec.ts')
    )
  )
  assert.ok(
    gate.steps.some((step) => step.with?.name?.includes('matrix.proof'))
  )
  const summary = jobs.validate.steps.find((step) => step.env?.GPU_RESULT)

  assert.match(summary.run, /test "\$GPU_RESULT" = success/)
  assert.match(summary.run, /test "\$GPU_RESULT" = skipped/)
}
