import { exercise } from './workflow-mutations.mjs'
import assert from 'node:assert/strict'

const main = 'main-integration.yml'
const schedule = 'scheduled.yml'
const request = 'main.yml'
const site = 'site-cloudflare.yml'
const app = 'cloudflare-app-delivery.yml'
const periodic = 'source-schedule.yml'
const profile = 'fieldscope-profile.yml'

function command(job, fragment) {
  const found = job.steps.filter((s) => s.run?.includes(fragment))

  assert.equal(found.length, 1, fragment)

  return found[0]
}

export function entries(workflows, check) {
  const { probe, done } = exercise(workflows, check)

  for (const file of ['daily.yml', 'weekly.yml']) {
    probe(
      file,
      'lost scheduled interval',
      (_, w) => (w.on.schedule[0].cron = '0 0 1 * *')
    )
  }

  probe(schedule, 'lost release selection', (_, w) =>
    w.on.workflow_dispatch.inputs.cadence.options.pop()
  )
  probe(
    'e2e.yml',
    'lost default suites',
    (_, w) => (w.on.workflow_dispatch.inputs.selected_suites.default = '[]')
  )
  for (const file of [request, periodic]) {
    for (const key of ['sparse-checkout', 'sparse-checkout-cone-mode']) {
      probe(file, 'unbounded checkout ' + key, (j) =>
        Reflect.deleteProperty(
          j.worker.steps.find((s) => s.uses?.startsWith('actions/checkout@'))
            .with,
          key
        )
      )
    }
  }

  for (const [file, w] of workflows) {
    if (w.concurrency) {
      probe(
        file,
        'different cancellation policy',
        (_, copy) =>
          (copy.concurrency['cancel-in-progress'] =
            !w.concurrency['cancel-in-progress'])
      )
      probe(
        file,
        'independent locks',
        (_, copy) => (copy.concurrency.group = 'other')
      )
    }

    for (const [key, job] of Object.entries(w.jobs)) {
      if (job.strategy?.['max-parallel']) {
        probe(
          file,
          key + ' lost limit',
          (j) => delete j[key].strategy['max-parallel']
        )
      }
    }
  }

  for (const [file, names] of [
    [main, ['scope', 'post-merge-integration', 'checkpoint']],
    [request, ['plan', 'worker', 'validate']],
    [schedule, ['verify']]
  ]) {
    for (const name of names) {
      probe(
        file,
        'broken lookup ' + name,
        (j) => (j[name].name = 'New display name')
      )
    }
  }

  probe(
    request,
    'ambiguous receipt publication',
    (j) => (j.validate.steps[0].name = 'Publish source evidence')
  )
  probe(
    schedule,
    'ambiguous weekly verification',
    (j) => (j.scope.name = j.verify.name)
  )
  done()
}

export function obligations(workflows, check) {
  const { probe, done } = exercise(workflows, check)

  // Independent of the checker inventory. All executable work except
  // inert diagnostics must be present and blocking on its selected path.
  for (const [file, { jobs }] of workflows) {
    for (const [key, job] of Object.entries(jobs)) {
      for (const [index, step] of (job.steps ?? []).entries()) {
        if (
          !step.run ||
          /^echo [\w .-]+$/.test(step.run.trim()) ||
          (step.run.trim().endsWith('>> "$GITHUB_STEP_SUMMARY"') &&
            step.run.trim().startsWith('printf '))
        ) {
          continue
        }

        const title = key + ' command ' + index

        probe(file, title + ' absent', (j) => j[key].steps.splice(index, 1))
        probe(
          file,
          title + ' disabled',
          (j) => (j[key].steps[index].if = 'false')
        )
        probe(
          file,
          title + ' ignored',
          (j) => (j[key].steps[index]['continue-on-error'] = true)
        )
        probe(
          file,
          title + ' detached',
          (j) => (j[key].steps[index]['working-directory'] = 'other')
        )
      }
    }
  }

  done()
}

export function completion(workflows, check) {
  const { probe, done } = exercise(workflows, check)

  for (const name of ['ADMISSION', 'RESULT', 'CONSUMERS']) {
    probe(main, 'missing ' + name, (j) =>
      Reflect.deleteProperty(command(j.checkpoint, 'ADMISSION').env, name)
    )
  }

  probe(main, 'lost consumer check', (j) => {
    const guard = command(j.checkpoint, 'ADMISSION')

    guard.run = guard.run.split('if [')[0]
  })
  probe(main, 'incorrect empty result', (j) => {
    const guard = command(j.checkpoint, 'ADMISSION')

    guard.run = guard.run.replace('skipped', 'success')
  })
  for (const file of [site, app]) {
    probe(file, 'incomplete tool initialization', (j) => {
      const current = j.publish.steps.find((s) => s.id === 'current')

      current.run = current.run.replace('mkdir -p tmp/cloudflare-cli', '')
    })
    for (const value of [undefined, 'example/other']) {
      probe(file, 'restore repository ' + value, (j) => {
        const env = j.publish.steps.find((s) => s.id === 'guidance-restore').env

        if (value) {
          env.GH_REPO = value
        } else {
          delete env.GH_REPO
        }
      })
    }

    probe(
      file,
      'ambient sensitive context',
      (j) => (j.build.steps[0].env = { CONTEXT: '${{ toJSON(github) }}' })
    )
    probe(file, 'late audit', (j) => {
      const job = j.build
      const i = job.steps.indexOf(command(job, 'security:audit'))

      job.steps.push(...job.steps.splice(i, 1))
    })
    probe(
      file,
      'alternate audit',
      (j) => (command(j.build, 'security:audit').run = 'echo audit')
    )
  }

  probe(site, 'missing public revision verification', (j) => {
    const step = command(j.publish, 'production-smoke.mjs')

    step.run = step.run.replace(' --deployment', '')
  })
  probe(site, 'repeated upload during recovery', (j) => {
    j.publish.steps.find((step) => step.id === 'deploy').if =
      "steps.current.outputs.publish == 'true'"
  })
  probe(site, 'skipped verification during recovery', (j) => {
    command(j.publish, 'production-smoke.mjs').if =
      "steps.deploy.outcome == 'success'"
  })
  probe(site, 'lost deployment identity during recovery', (j) => {
    command(
      j.publish,
      'cloudflare-release-guidance.mjs record'
    ).env.DEPLOYMENT_ID = '${{ steps.deploy.outputs.pages-deployment-id }}'
  })

  done()
}

export function modes(workflows, check) {
  const { probe, done } = exercise(workflows, check)

  probe(schedule, 'shared hardware report', (j) => {
    const s = command(j['bim-performance'], 'matrix.proof')

    s.env = {
      ...s.env,
      PLAYWRIGHT_JSON_OUTPUT_FILE: 'test-results/production-drag.json'
    }
  })
  probe('e2e.yml', 'rebuilding selected Design artifacts', (j) => {
    command(j['e2e-tests'], 'bash scripts/run-e2e.sh').env.E2E_DESIGN_BUILT =
      'false'
  })

  const gpu = (j) => j['bim-performance']

  const preview = (j) => command(gpu(j), 'drag-preview.spec')

  probe(
    schedule,
    'software rendering',
    (j) => (gpu(j).env.MODEL_HARDWARE_RENDER = '0')
  )
  probe(
    schedule,
    'hardware override',
    (j) => (preview(j).env.MODEL_HARDWARE_RENDER = '0')
  )
  probe(
    schedule,
    'preview disabled',
    (j) => (preview(j).env.MODEL_DRAG_PREVIEW = '0')
  )
  probe(
    schedule,
    'report collision',
    (j) =>
      (preview(j).env.PLAYWRIGHT_JSON_OUTPUT_FILE =
        'test-results/bim-report.json')
  )
  probe(
    'production-artifacts.yml',
    'disabled bundle test',
    (j) =>
      (command(j['production-artifact-tests'], 'test:bundles').if +=
        ' && false')
  )
  probe('e2e.yml', 'recording runtime after test', (j) => {
    const job = j['e2e-tests']
    const i = job.steps.indexOf(command(job, 'playwright install ffmpeg'))

    job.steps.push(...job.steps.splice(i, 1))
  })
  probe('e2e.yml', 'missing native admission', (j) => {
    const s = command(j['e2e-tests'], 'resolveNativeTestExecutable')

    s.run = s.run.replace('resolveNativeTestExecutable()', '')
  })
  for (const at of [0, 1]) {
    for (const code of [0, 1, 255, 256]) {
      probe(
        profile,
        'profile rejection ' + at + ' with exit ' + code,
        (j) => {
          const step = command(j.profile, 'run-profile-groups.py')
          let n = 0

          step.run = step.run.replace(/raise SystemExit\(.*\)/g, (line) =>
            n++ === at ? 'raise SystemExit(' + code + ')' : line
          )
        },
        code === 1 || code === 255
      )
    }
  }

  done()
}

export function equivalentInputs(workflows, check, repeat) {
  const inputs = globalThis.structuredClone(workflows)
  const plan = inputs.get(request).jobs.plan

  for (const step of plan.steps) {
    if (String(step.with?.['compression-level']) === '0') {
      step.with['compression-level'] = '0'
    }
  }

  const worker = inputs.get(periodic).jobs.worker

  if (!worker.if.trim().startsWith('${{')) {
    worker.if = '${{ ' + worker.if + ' }}'
  }

  check(inputs)
  repeat(inputs, check)

  const alternate = globalThis.structuredClone(inputs)

  for (const { jobs } of alternate.values()) {
    for (const job of Object.values(jobs)) {
      for (const [index, step] of (job.steps ?? []).entries()) {
        if (step.name !== 'Publish source evidence') {
          step.name = 'Description ' + index
        }

        step.id ??= 'display_' + index
        if (step.if) {
          const value = step.if.trim()

          step.if = value.startsWith('${{')
            ? value.slice(3, -2).trim()
            : '${{ ' + value + ' }}'
        }
      }
    }
  }

  check(alternate)
  const { probe, done } = exercise(inputs, check)

  probe(
    periodic,
    'inert download handle',
    (j) =>
      (j.worker.steps.find((s) => s.uses?.includes('download-artifact')).id =
        'inputBundle'),
    true
  )
  probe(
    'e2e.yml',
    'cosmetic description',
    (j) =>
      (command(j['e2e-tests'], 'bash scripts/run-e2e.sh').name =
        'Browser checks'),
    true
  )
  probe(
    site,
    'independent admission clauses',
    (j) => {
      const text = j.build.if.trim().replace(/^\$\{\{([\s\S]+)\}\}$/, '$1')

      j.build.if = text
        .split(/\s+&&\s+/)
        .reverse()
        .join('  &&  ')
    },
    true
  )
  probe(
    periodic,
    'literal change inside wrapper',
    (j) => (j.worker.if = j.worker.if.replace("'[]'", "'[ ]'"))
  )
  done()
}
