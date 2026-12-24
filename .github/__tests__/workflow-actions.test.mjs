import {
  entries,
  obligations,
  completion,
  modes,
  equivalentInputs
} from './workflow-closure.mjs'
import { calls, roles, permissions, transfers } from './workflow-mutations.mjs'
import {
  boundaries,
  bindings,
  consumers,
  equivalents
} from './workflow-handoffs.mjs'
import { reviewRoles } from './workflow-review.mjs'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import yaml from 'js-yaml'
import { checkArtifactTransfers } from './artifact-transfers.mjs'

// Check the release commit and its action.yml runs.using before approving a
// new pin. Keep this check offline even for workflows that accept forks.
const reviewedNode24 = new Set([
  'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
  'actions/setup-node@820762786026740c76f36085b0efc47a31fe5020',
  'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9',
  'actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333',
  'cloudflare/wrangler-action@953926a2e2182532811c01a25e53647d93bf07c0'
])

function checkPins(actions) {
  for (const reference of actions) {
    assert.match(reference, /^[^@]+@[0-9a-f]{40}$/)
  }

  assert.deepEqual(actions, reviewedNode24)
}

function checkTransfer(action, inputs = {}) {
  for (const [key, value] of Object.entries(inputs)) {
    const name = key.toLowerCase()

    if (action === 'actions/upload-artifact') {
      if (name === 'archive') {
        assert.equal(String(value), 'true')
      }

      if (name === 'overwrite') {
        assert.equal(String(value), 'false')
      }
    }

    if (action === 'actions/download-artifact') {
      if (name === 'skip-decompress') {
        assert.equal(String(value), 'false')
      }

      if (name === 'digest-mismatch') {
        assert.equal(value, 'error')
      }
    }
  }
}

const workflows = new Map()

for (const name of readdirSync('.github/workflows')) {
  if (/\.ya?ml$/.test(name)) {
    const file = '.github/workflows/' + name

    workflows.set(name, yaml.load(readFileSync(file, 'utf8')))
  }
}

function checkWorkflows(definitions) {
  const actions = new Set()

  for (const [file, { jobs }] of definitions) {
    for (const job of Object.values(jobs)) {
      for (const step of job.steps ?? []) {
        if (Object.hasOwn(step, 'uses')) {
          actions.add(step.uses)
          checkTransfer(step.uses.split('@')[0], step.with)
        } else {
          assert.ok(Object.hasOwn(step, 'run'), file)
        }
      }
    }
  }

  checkPins(actions)
  // One command ledger per independent review. The same selected command
  // may be a prerequisite of several different artifacts.
  const inventory = new Map()

  for (const [name, workflow] of definitions) {
    inventory.set(name, { ...workflow, commands: new Set() })
  }

  checkArtifactTransfers(inventory)
  reviewRoles(inventory)
}

test('workflow steps use reviewed Node 24 actions and preserve archived transfers', () => {
  checkWorkflows(workflows)
})

test('the record writer follows only manual Cloudflare producers and runs trusted default-branch code', () => {
  const file = 'cloudflare-records.yml'
  const consumers = workflows.get(file).on.workflow_run.workflows
  const producers = [...workflows].filter(
    ([path, workflow]) =>
      path.endsWith('-cloudflare.yml') &&
      Object.hasOwn(workflow.on, 'workflow_dispatch')
  )

  assert.deepEqual(
    consumers.toSorted(),
    producers.map(([, workflow]) => workflow.name).sort()
  )
  rejectChange(file, ({ archive }) => {
    delete archive.if
  })
  rejectChange(file, ({ archive }) => {
    archive.steps[0].with.ref = '${{ github.event.workflow_run.head_sha }}'
  })
  rejectChange(file, ({ archive }) => {
    archive.steps.at(-1).env.DEPLOYMENT_RUN_ID = '${{ github.run_id }}'
  })
})

function rejectChange(file, change, reason) {
  const candidate = new Map(workflows)
  const workflow = globalThis.structuredClone(candidate.get(file))

  change(workflow.jobs)
  candidate.set(file, workflow)
  assert.throws(() => checkWorkflows(candidate), reason)
}

const uploads = (step) => step.uses?.startsWith('actions/upload-artifact@')

const downloads = (step) => step.uses?.startsWith('actions/download-artifact@')

test('a reviewed upload cannot replace a scheduled plan download', () => {
  rejectChange(
    'source-schedule.yml',
    ({ plan, worker }) => {
      worker.steps.find(downloads).uses = plan.steps.find(uploads).uses
    },
    /unexpected or duplicate transfer/
  )
})

test('a scheduled worker must fail the job if its plan download fails', () => {
  rejectChange(
    'source-schedule.yml',
    ({ worker }) => {
      worker.steps.find(downloads)['continue-on-error'] = true
    },
    /step controls/
  )
})

test('a scheduled worker receives its plan in the directory read by the consumer', () => {
  rejectChange(
    'source-schedule.yml',
    ({ worker }) => {
      worker.steps.find(downloads).with.path = 'tmp/unrelated'
    },
    /transfer inputs/
  )
})

test('every declared transfer is required exactly once, including retained outputs and diagnostics', () => {
  for (const [file, { jobs }] of workflows) {
    for (const [id, job] of Object.entries(jobs)) {
      for (const [index, step] of (job.steps ?? []).entries()) {
        if (!uploads(step) && !downloads(step)) {
          continue
        }

        rejectChange(
          file,
          (copy) => {
            copy[id].steps.splice(index, 1)
          },
          /missing transfers/
        )
        rejectChange(
          file,
          (copy) => {
            copy[id].steps.push(step)
          },
          /duplicate transfer/
        )
      }
    }
  }
})

test('a new workflow cannot use reviewed actions for an undeclared transfer', () => {
  const candidate = new Map(workflows)
  const step = workflows.get('main.yml').jobs.plan.steps.find(uploads)

  candidate.set('extra.yaml', { jobs: { publish: { steps: [step] } } })
  assert.throws(
    () => checkWorkflows(candidate),
    /unexpected or duplicate transfer/
  )
  candidate.delete('extra.yaml')
  candidate.delete('main.yml')
  assert.throws(() => checkWorkflows(candidate), /Missing artifact workflow/)
})

test('the validator receives the current attempt and all worker reports only after the producer', () => {
  for (const [change, reason] of [
    [
      (job) => {
        job.needs = ['plan']
      },
      /missing dependency/
    ],
    [
      (job) => {
        job['continue-on-error'] = true
      },
      /job failure policy/
    ],
    [
      (job) => {
        job.if = 'always()'
      },
      /job condition/
    ],
    [
      (job, step) => {
        delete step.if
      },
      /step controls/
    ],
    [
      (job, step) => {
        step.with.pattern = 'source-group-*'
      },
      /unexpected or duplicate/
    ],
    [
      (job, step) => {
        delete step.with['merge-multiple']
      },
      /transfer inputs/
    ],
    [
      (job, step) => {
        job.steps.push(...job.steps.splice(job.steps.indexOf(step), 1))
      },
      /late transfer/
    ]
  ]) {
    rejectChange(
      'main.yml',
      ({ validate }) => {
        change(
          validate,
          validate.steps.find((s) => s.with?.pattern)
        )
      },
      reason
    )
  }

  rejectChange(
    'main.yml',
    ({ worker }) => {
      worker.strategy.matrix.id = ['g0']
    },
    /matrix/
  )
  rejectChange(
    'main.yml',
    ({ validate }) => {
      validate.steps.unshift(validate.steps.pop())
    },
    /premature transfer/
  )
})

test('a transfer cannot rely on a disabled or replaced producing command', () => {
  rejectChange(
    'main.yml',
    ({ worker }) => {
      worker.steps.find((s) => s.id === 'execute').if = 'false'
    },
    /command condition/
  )
  rejectChange(
    'source-schedule.yml',
    ({ plan }) => {
      plan.steps.find((s) => s.id === 'plan').run = 'echo skipped'
    },
    /expected one command/
  )
})

test('transfers cannot redirect a download to another run or add an unreviewed environment', () => {
  for (const inputs of [
    { repository: 'other/repository' },
    { 'run-id': 123 },
    { 'github-token': 'unexpected' },
    { 'artifact-ids': '123' }
  ]) {
    rejectChange(
      'site-cloudflare.yml',
      ({ publish }) => {
        Object.assign(publish.steps.find(downloads).with, inputs)
      },
      /transfer inputs/
    )
  }

  rejectChange(
    'scheduled.yml',
    ({ verify }) => {
      verify.steps.find(downloads).env = { INPUT_PATH: 'elsewhere' }
    },
    /step controls/
  )
})

test('required payloads and optional diagnostics preserve their distinct storage policies', () => {
  for (const inputs of [
    { 'if-no-files-found': 'warn' },
    { 'compression-level': 6 },
    { path: 'tmp/source/plan.gz' }
  ]) {
    rejectChange(
      'main.yml',
      ({ plan }) => {
        Object.assign(plan.steps.find(uploads).with, inputs)
      },
      /transfer inputs/
    )
  }

  rejectChange(
    'fieldscope-profile.yml',
    ({ profile }) => {
      delete profile.steps.find(uploads).with['include-hidden-files']
    },
    /transfer inputs/
  )
  rejectChange(
    'cloudflare-app-delivery.yml',
    ({ build }) => {
      delete build.steps.find(uploads).with['retention-days']
    },
    /transfer inputs/
  )
  rejectChange(
    'scheduled.yml',
    ({ workspace }) => {
      workspace.steps.find(uploads).with['if-no-files-found'] = 'ignore'
    },
    /transfer inputs/
  )
})

test('mutable, unreviewed and substituted action references fail review', () => {
  const commit = 'a'.repeat(40)

  for (const uses of [
    'actions/upload-artifact@v7',
    'actions/download-artifact@' + commit,
    'other/upload-artifact@' + commit
  ]) {
    const actions = new Set(reviewedNode24).add(uses)

    assert.throws(() => checkPins(actions), assert.AssertionError)
  }
})

test('direct uploads, replacement and weaker download verification fail review', () => {
  const upload = 'actions/upload-artifact'
  const download = 'actions/download-artifact'

  for (const [action, inputs] of [
    [upload, { archive: false }],
    [upload, { overwrite: true }],
    [download, { 'skip-decompress': true }],
    [download, { 'digest-mismatch': 'warn' }],
    [download, { 'DIGEST-MISMATCH': 'ignore' }]
  ]) {
    assert.throws(() => checkTransfer(action, inputs), assert.AssertionError)
  }
})

test('all invocations preserve callable targets, selection, dependencies and authority', () => {
  calls(workflows, checkWorkflows)
})

test('reviewed actions have unique required executable roles', () => {
  roles(workflows, checkWorkflows)
})

test('every caller, job and publication retains its authority boundary', () => {
  permissions(workflows, checkWorkflows)
})

test('all transfer endpoints reject drift and accept explicit safe defaults', () => {
  transfers(workflows, checkWorkflows)
})

test('matrix, outputs and effective execution contexts reach their readers', () => {
  bindings(workflows, checkWorkflows)
})

test('verified packages and reports reach their actual consumers', () => {
  consumers(workflows, checkWorkflows)
})

test('equivalent conditions, labels and directories preserve acceptance', () => {
  equivalents(workflows, checkWorkflows)
})

test('the complete run binds protocol fields, scoped credentials and the verified publication', () => {
  boundaries(workflows, checkWorkflows)
})

test('dispatch, concurrency and consumer lookup identities remain intact', () => {
  entries(workflows, checkWorkflows)
})
test('every required program runs in its selected context and propagates failures', () => {
  obligations(workflows, checkWorkflows)
})
test('main and release evidence binds required checks, authority and source', () => {
  completion(workflows, checkWorkflows)
})
test('hardware, native client, profile and bundle selection preserve verification', () => {
  modes(workflows, checkWorkflows)
})
test('equivalent inputs remain valid when exercising the regression suite again', () => {
  equivalentInputs(workflows, checkWorkflows, equivalents)
})
