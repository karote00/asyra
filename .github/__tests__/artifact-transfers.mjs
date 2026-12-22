import assert from 'node:assert/strict'
import { artifactContracts } from './artifact-contracts.mjs'

const upload = 'actions/upload-artifact'
const download = 'actions/download-artifact'

const inventory = new Map()

for (const [file, contracts] of artifactContracts) {
  assert.ok(!inventory.has(file), 'Duplicate workflow contract - ' + file)
  inventory.set(file, expectedTransfers(contracts))
}

function transferKey(job, action, inputs) {
  return [job, action, inputs?.name ?? inputs?.pattern].join(' ')
}

// Use the producer's name for both ends. A fan-in can vary only the
// declared matrix dimension. The run and attempt expressions stay intact.
function selection({ name, producer }, { mergeBy }) {
  if (!mergeBy) {
    return { name }
  }

  const axis = '${{ matrix.' + mergeBy + ' }}'

  assert.ok(
    Object.hasOwn(producer.matrix, mergeBy) && name.endsWith(axis),
    name
  )

  return { pattern: name.slice(0, -axis.length) + '*', 'merge-multiple': true }
}

function expectedTransfers(contracts) {
  const expected = new Map()

  function register(job, action, endpoint, inputs, from) {
    const key = transferKey(job.name, action, inputs)

    assert.ok(!expected.has(key), 'Duplicate contract - ' + key)
    expected.set(key, { job, endpoint, inputs, from })
  }

  const producers = new Set()

  for (const artifact of contracts) {
    const { producer, name, path, options, consumers = [] } = artifact

    assert.ok(!producers.has(name), 'Ambiguous producer - ' + name)
    producers.add(name)
    register(producer, upload, artifact, {
      name,
      path,
      'if-no-files-found': 'error',
      ...options
    })

    for (const receiver of consumers) {
      register(
        receiver.job,
        download,
        receiver,
        { ...selection(artifact, receiver), path: receiver.path },
        producer.name
      )
    }
  }

  return expected
}

function checkpoint(steps, anchor, context) {
  const { id, name, run, when } =
    typeof anchor === 'string' ? { run: anchor } : anchor
  const matches = steps.filter(
    (step) =>
      step.run &&
      (!id || step.id === id) &&
      (!name || step.name === name) &&
      (!run || step.run.split('\n').some((line) => line.trim() === run))
  )

  assert.equal(
    matches.length,
    1,
    context + ' - expected one command for ' + (run ?? id ?? name)
  )
  assert.equal(matches[0].if, when, context + ' - command condition')
  assert.equal(matches[0]['continue-on-error'] ?? false, false, context)

  return steps.indexOf(matches[0])
}

function verifyEndpoint(job, step, contract, context) {
  const { endpoint, inputs, from } = contract

  assert.equal(
    job['continue-on-error'] ?? false,
    false,
    context + ' - job failure policy'
  )
  assert.equal(job.if, contract.job.condition, context + ' - job condition')
  assert.deepEqual(
    job.strategy?.matrix,
    contract.job.matrix,
    context + ' - matrix'
  )
  if (from) {
    assert.ok(
      [job.needs].flat().includes(from),
      context + ' - missing dependency on ' + from
    )
  }

  // Reject additional inputs, flags or environment overrides, including
  // credentials or selectors that change the source repository or run.
  const { with: actual, ...control } = step

  delete control.name
  delete control.uses

  assert.deepEqual(
    control,
    {
      ...(endpoint.id && { id: endpoint.id }),
      ...(endpoint.when && { if: endpoint.when })
    },
    context + ' - step controls'
  )
  assert.deepEqual(
    { ...actual, path: actual.path?.replace(/\n$/, '') },
    inputs,
    context + ' - transfer inputs'
  )

  const index = job.steps.indexOf(step)

  for (const after of [endpoint.after].flat().filter(Boolean)) {
    assert.ok(
      checkpoint(job.steps, after, context) < index,
      context + ' - premature transfer'
    )
  }

  if (endpoint.before) {
    assert.ok(
      index < checkpoint(job.steps, endpoint.before, context),
      context + ' - late transfer'
    )
  }
}

export function checkArtifactTransfers(definitions) {
  for (const file of inventory.keys()) {
    assert.ok(definitions.has(file), 'Missing artifact workflow - ' + file)
  }

  for (const [file, { jobs }] of definitions) {
    const remaining = new Map(inventory.get(file))

    for (const [id, job] of Object.entries(jobs)) {
      for (const step of job.steps ?? []) {
        const action = step.uses?.split('@')[0]

        if (action !== upload && action !== download) {
          continue
        }

        const key = transferKey(id, action, step.with)
        const context = file + ' - ' + key
        const contract = remaining.get(key)

        assert.ok(contract, context + ' - unexpected or duplicate transfer')
        verifyEndpoint(job, step, contract, context)
        remaining.delete(key)
      }
    }

    assert.deepEqual([...remaining.keys()], [], file + ' - missing transfers')
  }
}
