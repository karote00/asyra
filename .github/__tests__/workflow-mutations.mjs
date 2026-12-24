import assert from 'node:assert/strict'

// Mutate a single edge at a time. Reuse the parsed definitions without
// polluting subsequent candidates or deriving policy from the mutation.
export function exercise(workflows, check) {
  const missed = []
  let count = 0

  function probe(file, title, change, allowed = false) {
    const candidate = new Map(workflows)
    const workflow = globalThis.structuredClone(candidate.get(file))
    const before = JSON.stringify(workflow)

    change(workflow.jobs, workflow)
    if (!allowed) {
      assert.notEqual(JSON.stringify(workflow), before, title)
    }

    candidate.set(file, workflow)
    count++

    try {
      check(candidate)
      if (!allowed) {
        missed.push(file + ' accepted ' + title)
      }
    } catch (error) {
      if (!(error instanceof assert.AssertionError)) {
        throw error
      }

      if (allowed) {
        missed.push(
          file + ' refused ' + title + ' - ' + error.message.split('\n')[0]
        )
      }
    }
  }

  function done() {
    assert.ok(count > 0)
    assert.equal(
      missed.length,
      0,
      missed.length + ' unexpected decisions - ' + missed.slice(0, 6).join(', ')
    )
  }

  return { probe, done }
}

export function calls(workflows, check) {
  const { probe, done } = exercise(workflows, check)
  const destinations = new Set()

  for (const [file, { jobs }] of workflows) {
    for (const [id, job] of Object.entries(jobs)) {
      if (!job.uses) {
        continue
      }

      destinations.add(job.uses.split('/').at(-1))
      probe(file, 'missing call', (j) => Reflect.deleteProperty(j, id))
      probe(file, 'duplicate call', (j) => (j.other = j[id]))
      probe(file, 'disabled call', (j) => (j[id].if = 'false'))
      probe(
        file,
        'non-callable destination',
        (j) => (j[id].uses = './.github/workflows/main.yml')
      )
      probe(file, 'missing inputs', (j) => delete j[id].with)
      probe(file, 'forwarded secrets', (j) => (j[id].secrets = 'inherit'))
      probe(
        file,
        'repeated matrix',
        (j) => (j[id].strategy = { matrix: { duplicate: [1, 2] } })
      )
    }
  }

  for (const file of destinations) {
    probe(
      file,
      'missing callable interface',
      (_, w) => delete w.on.workflow_call
    )
    probe(
      file,
      'different input type',
      (_, w) => (Object.values(w.on.workflow_call.inputs)[0].type = 'number')
    )
  }

  probe(
    'daily.yml',
    'source only',
    (j) => (j.validate.uses = './.github/workflows/source-schedule.yml')
  )
  probe(
    'weekly.yml',
    'daily selection',
    (j) => (j.validate.with.cadence = 'daily')
  )
  probe(
    'scheduled.yml',
    'hardcoded child cadence',
    (j) => (j.source.with.cadence = 'daily')
  )
  probe('scheduled.yml', 'missing dependency', (j) => delete j.source.needs)
  probe(
    'e2e.yml',
    'different result',
    (_, w) => (w.on.workflow_call.outputs['design-result'].value = 'success')
  )
  done()
}

function eachStep(workflows, check, mutate) {
  const { probe, done } = exercise(workflows, check)

  for (const [file, { jobs }] of workflows) {
    for (const [id, job] of Object.entries(jobs)) {
      for (const [i, step] of (job.steps ?? []).entries()) {
        if (!step.uses) {
          continue
        }

        const action = step.uses.split('@')[0]

        mutate(
          action,
          (label, change, allowed) =>
            probe(
              file,
              id + ' ' + label,
              (j) => change(j[id].steps[i], j[id], i),
              allowed
            ),
          step
        )
      }
    }
  }

  done()
}

export function roles(workflows, check) {
  const actions = [...workflows.values()]
    .flatMap((w) => Object.values(w.jobs))
    .flatMap((j) => j.steps ?? [])
  const checkout = actions.find((s) => s.uses?.startsWith('actions/checkout@'))
  const setup = actions.find((s) => s.uses?.startsWith('actions/setup-node@'))

  eachStep(workflows, check, (action, change) => {
    if (action.endsWith('-artifact')) {
      return
    }

    change(
      'substitution',
      (s) =>
        (s.uses = action === 'actions/checkout' ? setup.uses : checkout.uses)
    )
    change('omission', (_, j, i) => j.steps.splice(i, 1))
    change('duplicate', (s, j) => j.steps.push(s))
    change('disabled action', (s) => (s.if = 'false'))
    change('nonblocking action', (s) => (s['continue-on-error'] = true))
    if (action === 'actions/checkout') {
      change('credential default', (s) => delete s.with['persist-credentials'])
      change('alternate source', (s) => (s.with.repository = 'example/other'))
    } else if (action === 'actions/setup-node') {
      change('wrong runtime', (s) => (s.with['node-version'] = '20'))
    }
  })
}

export function permissions(workflows, check) {
  const { probe, done } = exercise(workflows, check)

  for (const [file, w] of workflows) {
    probe(
      file,
      'workflow write',
      (_, copy) => (copy.permissions.contents = 'write')
    )
    probe(file, 'implicit grant', (_, copy) => delete copy.permissions)
    for (const id of Object.keys(w.jobs)) {
      probe(
        file,
        'job write',
        (j) => (j[id].permissions = { contents: 'write' })
      )
      probe(
        file,
        'unexpected grant',
        (j) => (j[id].permissions = { ...w.permissions, packages: 'read' })
      )
    }
  }

  for (const file of ['site-cloudflare.yml', 'cloudflare-app-delivery.yml']) {
    probe(
      file,
      'wrong environment',
      (j) => (j.publish.environment.name = 'unreviewed')
    )
    probe(
      file,
      'credential in build',
      (j) =>
        (j.build.steps.at(-2).env = {
          TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}'
        })
    )
    probe(
      file,
      'credential on checkout',
      (j) =>
        (j.publish.steps[0].env = {
          TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}'
        })
    )
    probe(file, 'provider credential on GitHub artifact recovery', (j) => {
      const restore = j.publish.steps.find(
        (step) => step.id === 'guidance-restore'
      )

      restore.env.CLOUDFLARE_API_TOKEN = '${{ secrets.CLOUDFLARE_API_TOKEN }}'
    })
    probe(file, 'stale publication receipt on a skipped upload', (j) => {
      j.publish.steps.find((step) => step.with?.name?.includes('-result-')).if =
        'always()'
    })
    probe(file, 'missing publication receipt ignored', (j) => {
      const receipt = j.publish.steps.find((step) =>
        step.with?.name?.includes('-result-')
      )

      receipt.with['if-no-files-found'] = 'ignore'
    })
    probe(
      file,
      'ambient publication token',
      (_, w) => (w.env.TOKEN = '${{ secrets.CLOUDFLARE_API_TOKEN }}')
    )
  }

  done()
}

export function transfers(workflows, check) {
  eachStep(workflows, check, (action, change) => {
    if (!action.endsWith('-artifact')) {
      return
    }

    change('wrong path', (s) => (s.with.path += '-other'))
    change(
      'wrong artifact',
      (s) => (s.with[s.with.pattern ? 'pattern' : 'name'] += '-other')
    )
    change('step failure policy', (s) => (s['continue-on-error'] = true))
    change('job failure policy', (_, j) => (j['continue-on-error'] = true))
    change('skipped transfer', (s) => (s.if = 'false'))
    change('unexpected input', (s) => (s.with.extra = true))
    change('unsafe defaults', (s) => {
      if (action === 'actions/upload-artifact') {
        s.with.archive = false
      } else {
        s.with['digest-mismatch'] = 'warn'
      }
    })
    change(
      'safe defaults',
      (s) => {
        s['continue-on-error'] = false
        Object.assign(
          s.with,
          action === 'actions/upload-artifact'
            ? { archive: true, overwrite: false }
            : { 'digest-mismatch': 'error', 'skip-decompress': false }
        )
      },
      true
    )
  })
}
