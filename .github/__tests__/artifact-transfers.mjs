import { blocking, checkpoint, condition } from './workflow-values.mjs'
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

// The action manifests define these literal defaults. Selectors, path,
// identity and every unrecognized input are still compared exhaustively.
const defaults = {
  [upload]: {
    archive: true,
    overwrite: false,
    'include-hidden-files': false,
    'compression-level': 6,
    'if-no-files-found': 'warn'
  },
  [download]: {
    'digest-mismatch': 'error',
    'skip-decompress': false,
    'merge-multiple': false
  }
}

function inputsFor(action, inputs) {
  const values = { ...inputs, path: inputs.path?.replace(/\n$/, '') }

  for (const key of ['compression-level', 'retention-days']) {
    if (
      typeof values[key] === 'string' &&
      /^(?:0|[1-9]\d*)$/.test(values[key])
    ) {
      values[key] = Number(values[key])
    }
  }

  return Object.fromEntries(
    Object.entries(values).filter(([key, actual]) => {
      if (!Object.hasOwn(defaults[action], key)) {
        return true
      }

      const value = defaults[action][key]

      return actual !== value && actual !== String(value)
    })
  )
}

function verifyEndpoint(workflow, job, step, action, contract, context) {
  const { endpoint, inputs, from } = contract

  blocking(job, context + ' - job failure policy')
  assert.equal(
    condition(job.if),
    condition(contract.job.condition),
    context + ' - job condition'
  )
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

  if (endpoint.protocolName) {
    assert.equal(
      step.name,
      endpoint.protocolName,
      context + ' - receipt lookup name'
    )
  }

  if (!endpoint.id) {
    delete control.id
  }

  delete control.name
  delete control.uses
  blocking(control, context + ' - step controls')
  delete control['continue-on-error']
  if (Object.hasOwn(control, 'if')) {
    control.if = condition(control.if)
  }

  assert.deepEqual(
    control,
    {
      ...(endpoint.id && { id: endpoint.id }),
      ...(endpoint.when && { if: condition(endpoint.when) })
    },
    context + ' - step controls'
  )
  assert.deepEqual(
    inputsFor(action, actual),
    inputsFor(action, inputs),
    context + ' - transfer inputs'
  )

  const index = job.steps.indexOf(step)

  let previous = -1

  for (const after of [endpoint.after].flat().filter(Boolean)) {
    const position = checkpoint(workflow, job, after, context)

    assert.ok(
      previous < position && position < index,
      context + ' - premature transfer'
    )
    previous = position
  }

  if (endpoint.before) {
    assert.ok(
      index < checkpoint(workflow, job, endpoint.before, context, 'start'),
      context + ' - late transfer'
    )
  }
}

export function checkArtifactTransfers(definitions) {
  for (const file of inventory.keys()) {
    assert.ok(definitions.has(file), 'Missing artifact workflow - ' + file)
  }

  for (const [file, workflow] of definitions) {
    const remaining = new Map(inventory.get(file))

    for (const [id, job] of Object.entries(workflow.jobs)) {
      for (const step of job.steps ?? []) {
        const action = step.uses?.split('@')[0]

        if (action !== upload && action !== download) {
          continue
        }

        const key = transferKey(id, action, step.with)
        const context = file + ' - ' + key
        const contract = remaining.get(key)

        assert.ok(contract, context + ' - unexpected or duplicate transfer')
        verifyEndpoint(workflow, job, step, action, contract, context)
        remaining.delete(key)
      }
    }

    assert.deepEqual([...remaining.keys()], [], file + ' - missing transfers')
    for (const { job, endpoint } of inventory.get(file)?.values() ?? []) {
      if (endpoint.protocolName) {
        const named = workflow.jobs[job.name].steps.filter(
          (step) => step.name === endpoint.protocolName
        )

        assert.equal(named.length, 1, file + ' - ambiguous receipt lookup')
      }
    }
  }
}
