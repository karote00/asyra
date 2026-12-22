import { condition } from './workflow-values.mjs'
import { exercise } from './workflow-mutations.mjs'

export function bindings(workflows, check) {
  const { probe, done } = exercise(workflows, check)

  for (const file of ['main.yml', 'source-schedule.yml']) {
    probe(file, 'wrong group', (j) => (j.worker.env.GROUP_ID = 'g0'))
    probe(file, 'shadowed group', (j) => {
      const step = j.worker.steps.find((s) => s.run?.endsWith('.mjs worker'))

      step.env = { ...step.env, GROUP_ID: 'g0' }
    })
    probe(
      file,
      'wrong plan output',
      (j) => (j.plan.outputs.groups = j.plan.outputs.token)
    )
    probe(file, 'missing parser', (j) => delete j.worker.env.PARSER_DIGEST)
    probe(
      file,
      'wrong working directory',
      (j) =>
        (j.worker.steps.find((s) => s.run?.endsWith('.mjs worker'))[
          'working-directory'
        ] = 'scripts')
    )
    probe(
      file,
      'default directory',
      (j) => (j.worker.defaults = { run: { 'working-directory': 'scripts' } })
    )
    probe(
      file,
      'workflow directory',
      (_, w) => (w.defaults = { run: { 'working-directory': 'scripts' } })
    )
    probe(
      file,
      'worker environment disabled',
      (j) =>
        (j.worker.steps.find((s) => s.run?.endsWith('.mjs worker')).shell =
          'bash {0}')
    )
  }

  probe(
    'scheduled.yml',
    'wrong shard',
    (j) =>
      (j['bim-browser'].steps.find((s) => s.env?.BIM_SHARD).env.BIM_SHARD = '0')
  )
  probe(
    'scheduled.yml',
    'wrong workspace',
    (j) => (j.workspace.steps.find((s) => s.env?.WORK_INDEX).env.WORK_INDEX = 1)
  )
  probe(
    'scheduled.yml',
    'wrong results',
    (j) => (j.verify.steps.at(-1).env.SCHEDULE_RESULTS = '{}')
  )
  probe(
    'fieldscope-profile.yml',
    'profile override',
    (j) =>
      (j.profile.steps.find((s) => s.env?.PROFILE_FILE).env.PROFILE_FILE = '')
  )
  probe(
    'e2e.yml',
    'wrong suite',
    (j) =>
      (j['e2e-tests'].steps.find((s) => s.env?.E2E_SUITE).env.E2E_SUITE =
        'collaboration')
  )
  done()
}

export function consumers(workflows, check) {
  const { probe, done } = exercise(workflows, check)

  for (const [file, jobs] of [
    ['scheduled.yml', ['bim-browser', 'bim-landmarks', 'bim-performance']],
    ['e2e.yml', ['e2e-tests', 'collaboration-e2e-tests']],
    ['fieldscope-profile.yml', ['profile']]
  ]) {
    for (const id of jobs) {
      const job = workflows.get(file).jobs[id]
      const build = job.steps?.findIndex((s) =>
        s.run?.startsWith('yarn turbo run ')
      )

      if (!(build >= 0)) {
        throw Error('Expected a prerequisite build for ' + id)
      }

      probe(file, id + ' missing build', (j) => j[id].steps.splice(build, 1))
      probe(file, id + ' late build', (j) =>
        j[id].steps.push(...j[id].steps.splice(build, 1))
      )
      probe(
        file,
        id + ' equivalent concurrency',
        (j) => {
          const step = j[id].steps[build]

          step.run = step.run.replace(/--concurrency=\d+/, '--concurrency=1')
        },
        true
      )
    }
  }

  const separate = (jobs, change) => {
    const step = jobs.verify.steps.pop()
    const parts = step.run
      .trim()
      .split('\n')
      .map((run) => ({ ...step, run, env: { ...step.env } }))

    if (change) {
      change(parts)
    }

    jobs.verify.steps.push(...parts)
  }

  probe('scheduled.yml', 'separate readers', (j) => separate(j), true)
  probe('scheduled.yml', 'second reader directory', (j) =>
    separate(j, (parts) => (parts.at(-1)['working-directory'] = 'apps'))
  )
  probe('scheduled.yml', 'second reader stamp', (j) =>
    separate(j, (parts) => delete parts.at(-1).env.SCHEDULE_DIGEST)
  )

  const browser = (j) =>
    j.build.steps.find((s) => s.run?.includes('playwright.static.config.ts'))

  const profile = (j) =>
    j.profile.steps.find((s) => s.run?.includes('run-profile-groups.py'))

  probe('scheduled.yml', 'wrong report directory', (j) => {
    const step = j.verify.steps.at(-1)

    step.run = step.run.replace('tmp/bim-browser', 'tmp/other')
  })
  probe(
    'site-cloudflare.yml',
    'missing browser validation',
    (j) => (browser(j).run = 'yarn typecheck')
  )
  probe(
    'site-cloudflare.yml',
    'missing required spec',
    (j) =>
      (browser(j).run = browser(j).run.replace('google-services.spec.ts', ''))
  )
  probe(
    'site-cloudflare.yml',
    'wrong browser root',
    (j) => delete browser(j)['working-directory']
  )
  probe(
    'fieldscope-profile.yml',
    'missing actual runner',
    (j) =>
      (profile(j).run = profile(j).run.replace(
        /subprocess\.run\(.*\)/,
        'print(files)'
      ))
  )
  probe(
    'source-schedule.yml',
    'unreachable command',
    (j) =>
      (j.plan.steps.find((s) => s.id === 'plan').run =
        'exit 0\nnode scripts/ci/hosted/periodic.mjs plan')
  )
  for (const file of ['site-cloudflare.yml', 'cloudflare-app-delivery.yml']) {
    const deploy = (j) => j.publish.steps.find((s) => s.id === 'deploy')

    probe(
      file,
      'wrong target',
      (j) =>
        (deploy(j).with.command = deploy(j).with.command.replace(
          'pages deploy ',
          'pages deploy other/'
        ))
    )
    probe(
      file,
      'wrong CLI root',
      (j) => (deploy(j).with.workingDirectory = 'tmp')
    )
    probe(file, 'wrong source', (_, w) => (w.env.SOURCE_SHA = 'main'))
    probe(
      file,
      'disabled verification',
      (j) => (j.publish.steps.find((s) => s.id === 'verify').if = 'false')
    )
    probe(file, 'missing publish decision', (j) => {
      const gate = j.publish.steps.find((s) => s.id === 'current')

      gate.run = gate.run.replace('publish=true', 'publish=false')
    })
  }

  done()
}

export function equivalents(workflows, check) {
  const { probe, done } = exercise(workflows, check)

  for (const file of ['site-cloudflare.yml', 'fieldscope-profile.yml']) {
    probe(
      file,
      'new display text',
      (j) => {
        for (const job of Object.values(j)) {
          for (const s of job.steps) {
            s.name = 'Updated display name'
          }
        }
      },
      true
    )
  }

  probe(
    'fieldscope-profile.yml',
    'profile shell formatting',
    (j) => {
      const s = j.profile.steps.find((step) => step.env?.PROFILE_FILE)

      s.run = s.run
        .replaceAll('PYTHON', 'RUN_PROFILE')
        .replaceAll('    ', '  ')
        .replace('check=True', 'check = True')
    },
    true
  )
  probe(
    'site-cloudflare.yml',
    'changed spec order',
    (j) => {
      const s = j.build.steps.find((step) =>
        step.run?.includes('playwright.static.config.ts')
      )

      s.run = s.run.replace(
        'google-services.spec.ts site-interaction-analytics.spec.ts',
        'site-interaction-analytics.spec.ts google-services.spec.ts'
      )
    },
    true
  )
  probe(
    'main.yml',
    'quoted storage options',
    (j) =>
      (j.plan.steps.find(
        (step) => String(step.with?.['compression-level']) === '0'
      ).with['compression-level'] = '0'),
    true
  )
  probe(
    'source-schedule.yml',
    'wrapped expression with different conditions',
    (j) => (j.worker.if = '${{ false }}')
  )
  probe(
    'source-schedule.yml',
    'explicit expression',
    (j) => (j.worker.if = '${{ ' + condition(j.worker.if) + ' }}'),
    true
  )
  probe(
    'source-schedule.yml',
    'changed literal',
    (j) => (j.worker.if = "needs.plan.outputs.groups != '[ ]'")
  )
  probe(
    'source-schedule.yml',
    'multiple expressions',
    (j) => (j.worker.if = '${{ ' + j.worker.if + ' }} ${{ false }}')
  )
  probe(
    'source-schedule.yml',
    'same directory',
    (j) => (j.worker.defaults = { run: { 'working-directory': './' } }),
    true
  )
  probe(
    'source-schedule.yml',
    'additional independent step',
    (j) => j.worker.steps.splice(3, 0, { run: 'echo status' }),
    true
  )
  probe(
    'site-cloudflare.yml',
    'same resolved output',
    (j) => {
      const deploy = j.publish.steps.find((s) => s.id === 'deploy')

      deploy.with.command = deploy.with.command.replace('/out ', '/out/ ')
    },
    true
  )
  done()
}

export function boundaries(workflows, check) {
  const { probe, done } = exercise(workflows, check)

  probe(
    'main.yml',
    'missing protocol label',
    (j) => (j.validate.steps.at(-1).name = 'Uploaded')
  )
  probe(
    'main.yml',
    'unneeded token',
    (j) => (j.worker.steps.at(0).env = { GH_TOKEN: '${{ github.token }}' })
  )
  probe(
    'main.yml',
    'missing reader token',
    (j) => delete j.plan.steps.find((s) => s.id === 'plan').env.GH_TOKEN
  )
  probe('main.yml', 'event shadowing', (j) => (j.worker.env.SOURCE_NODE = '20'))
  probe(
    'main.yml',
    'unreviewed input override',
    (j) => (j.worker.env.INPUT_PATH = 'elsewhere')
  )
  probe(
    'scheduled.yml',
    'ambient credential',
    (_, w) => (w.env = { EXTRA: '${{ toJSON(secrets) }}' })
  )
  probe(
    'scheduled.yml',
    'wrong runner',
    (j) => (j['bim-performance']['runs-on'] = 'ubuntu-latest')
  )
  probe(
    'source-schedule.yml',
    'unapproved service',
    (j) => (j.worker.services = { extra: { image: 'example' } })
  )
  probe(
    'source-schedule.yml',
    'missing plan output source',
    (j) => delete j.plan.steps.find((s) => s.id === 'created').id
  )
  probe(
    'source-schedule.yml',
    'unnecessary token',
    (j) =>
      (j.plan.steps.find((s) => s.id === 'plan').env.GH_TOKEN =
        '${{ github.token }}')
  )
  probe('source-schedule.yml', 'swapped preparation', (j) => {
    const steps = j.plan.steps
    const created = steps.findIndex((s) => s.id === 'created')

    steps.splice(created + 1, 0, ...steps.splice(created, 1))
  })
  probe('site-cloudflare.yml', 'missing source stamp', (j) =>
    j.build.steps.splice(
      j.build.steps.findIndex((s) =>
        s.run?.includes('deployment-version.json')
      ),
      1
    )
  )
  probe(
    'cloudflare-app-delivery.yml',
    'wrong app root',
    (j) =>
      (j.build.steps.find(
        (s) => s.env?.APP_ARTIFACT_ROOT
      ).env.APP_ARTIFACT_ROOT = 'tmp/other')
  )
  probe('site-cloudflare.yml', 'wrong deployment revision', (j) => {
    const step = j.publish.steps.find((s) => s.id === 'deploy')

    step.with.command = step.with.command.replace(
      '${{ env.SOURCE_SHA }}',
      'main'
    )
  })
  probe(
    'site-cloudflare.yml',
    'unsafe publish override',
    (j) => (j.publish.env.RELEASE_OWNER = 'other')
  )
  probe(
    'site-cloudflare.yml',
    'unprotected deployment',
    (j) => delete j.publish.environment
  )
  probe('site-cloudflare.yml', 'duplicate credential consumer', (j) => {
    const step = j.publish.steps.find((s) =>
      s.run?.includes('cloudflare-release-guidance.mjs prepare')
    )

    j.publish.steps.push({ ...step, run: step.run + ' ignored' })
  })
  probe('site-cloudflare.yml', 'wrong project', (j) => {
    const step = j.publish.steps.find((s) => s.id === 'deploy')

    step.with.command = step.with.command.replace(
      "'asyra-framework'",
      "'other'"
    )
  })
  probe(
    'production-artifacts.yml',
    'wrong application selection',
    (j) =>
      (j['production-artifact-tests'].steps.at(-1).env = {
        ARTIFACT_APPS: '[]'
      })
  )
  probe(
    'scheduled.yml',
    'unchecked local call authority',
    (j) => (j.source.with.cadence = '${{ secrets.PRIVATE }}')
  )
  probe(
    'fieldscope-profile.yml',
    'unrelated diagnostic message',
    (j) => {
      const step = j.profile.steps.find((s) => s.env?.PROFILE_FILES)

      step.run = step.run.replace(
        'Invalid selected profile files',
        'Invalid list'
      )
    },
    true
  )
  done()
}
