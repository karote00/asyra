import { DEPLOYMENT_APPS } from '../../scripts/cloudflare-targets.mjs'
import { expression as ref } from './workflow-values.mjs'

// Independent intent. Shared roles describe capabilities and handoffs,
// leaving step labels, unrelated commands and layout to the author.
const contents = { contents: 'read' }
const artifacts = { ...contents, actions: 'read' }
const history = { ...artifacts, 'pull-requests': 'read' }
const manual = 'workflow_dispatch'
const callable = 'workflow_call'
const sourcePin = '24.22.3'
const selected = "needs.scope.outputs.stamp != ''"
const revision = ref('github.sha')
const checkout = ref('env.SOURCE_SHA')
const secret = { CLOUDFLARE_API_TOKEN: ref('secrets.CLOUDFLARE_API_TOKEN') }

function outputs(keys, id = 'plan') {
  return Object.fromEntries(
    keys.split(' ').map((k) => [k, ref('steps.' + id + '.outputs.' + k)])
  )
}

function flow(permissions, on, jobs, inputs = []) {
  return { permissions, on: [on].flat(), jobs, inputs }
}

function call(target, inputs, options = {}) {
  return { target, inputs, ...options }
}

function cadence(value) {
  return flow(history, ['schedule', manual], {
    validate: call('scheduled.yml', { cadence: value })
  })
}

function branch(target, inputs, extra = {}) {
  return call(target, inputs, { needs: 'scope', when: selected, ...extra })
}

function application(target) {
  return flow(artifacts, manual, {
    delivery: call(
      'cloudflare-app-delivery.yml',
      { target },
      { secrets: secret }
    )
  })
}

function delivery(apps) {
  const rules = flow(
    contents,
    apps ? callable : manual,
    {
      build: { ref: checkout, ...(apps && { outputs: outputs('matrix') }) },
      publish: {
        ref: checkout,
        needs: 'build',
        permissions: artifacts,
        github: ['current', 'guidance-restore'],
        publication: apps ? 'app' : 'site',
        depth: 0
      }
    },
    apps ? ['target'] : []
  )

  return {
    ...rules,
    secrets: apps ? Object.keys(secret) : [],
    env: { SOURCE_SHA: revision }
  }
}

const source = { depth: 2, bootstrap: true }
const periodic = { depth: 2, node: sourcePin, cache: false }
const browser = { needs: 'admission', cache: 'yarn' }
const scheduleJobs = {
  scope: {
    github: ['plan'],
    cache: false,
    outputs: outputs(
      'stamp covered design workspace profiles production bim_browser_shards bim_landmarks bim_hardware'
    )
  },
  source: branch('source-schedule.yml', { cadence: ref('inputs.cadence') }),
  'design-e2e': branch('e2e.yml', {
    selected_suites: ref('needs.scope.outputs.design')
  }),
  'production-artifacts': branch('production-artifacts.yml', {
    apps: ref('needs.scope.outputs.production'),
    bim_artifact: 'landmarks'
  }),
  profiles: branch(
    'fieldscope-profile.yml',
    { group: ref('matrix.group'), files: ref('toJSON(matrix.files)') },
    {
      when: selected + " && needs.scope.outputs.profiles != '[]'",
      matrix: { include: ref('fromJSON(needs.scope.outputs.profiles)') }
    }
  ),
  workspace: { needs: 'scope', cache: false },
  'bim-browser': { needs: 'scope' },
  'bim-landmarks': { needs: 'scope' },
  'bim-performance': {
    needs: 'scope',
    runner: ['self-hosted', 'bim-gpu'],
    serial: true
  }
}
const production = flow(
  contents,
  callable,
  {
    'production-artifact-tests': {
      ref: revision,
      cache: 'yarn',
      when: "github.event_name != 'pull_request' && inputs.apps != '[]'",
      stages: ['build', 'test'].map(
        (mode) => 'node scripts/production-artifact-verification.mjs ' + mode
      ),
      env: {
        BIM_ARTIFACT: ref('inputs.bim_artifact'),
        ARTIFACT_APPS: ref('inputs.apps')
      }
    }
  },
  ['apps']
)
const design = flow(
  contents,
  [callable, manual],
  {
    admission: {
      when: `github.event_name != 'pull_request' && contains(fromJSON('["schedule","workflow_dispatch"]'), github.event_name)`,
      cache: false,
      outputs: outputs('suites', 'select'),
      command: {
        id: 'select',
        run: 'node scripts/ci/design-browser.mjs admit',
        env: { DESIGN_SUITES: ref('inputs.selected_suites') }
      }
    },
    'render-contracts': {
      ...browser,
      depth: 0,
      when: "github.event_name != 'pull_request' && contains(fromJSON(needs.admission.outputs.suites), 'render-contracts')",
      command: {
        run: 'bash scripts/run-e2e.sh',
        env: {
          E2E_SUITE: 'render-contracts',
          E2E_REPORT:
            ref('github.workspace') + '/tmp/ci-results/render-contracts.json'
        }
      }
    },
    'e2e-tests': { ...browser, depth: 0 },
    'collaboration-e2e-tests': browser
  },
  ['selected_suites']
)

export const workflowRoles = new Map([
  [
    'main.yml',
    {
      ...flow(history, 'pull_request', {
        plan: {
          ...source,
          github: ['plan'],
          outputs: outputs('token groups large_groups runtime resources yarn')
        },
        worker: { ...source, needs: 'plan', github: ['execute'] },
        validate: {
          ...source,
          needs: ['plan', 'worker'],
          github: ['node scripts/ci/hosted/request.mjs verify']
        }
      }),
      env: { SOURCE_NODE: sourcePin }
    }
  ],
  ['daily.yml', cadence('daily')],
  ['weekly.yml', cadence('weekly')],
  [
    'scheduled.yml',
    flow(
      artifacts,
      [callable, manual],
      {
        ...scheduleJobs,
        verify: { needs: Object.keys(scheduleJobs), cache: false }
      },
      ['cadence']
    )
  ],
  [
    'source-schedule.yml',
    {
      ...flow(
        artifacts,
        callable,
        {
          plan: {
            ...periodic,
            github: ['created'],
            outputs: {
              ...outputs('token groups runtime'),
              ...outputs('created', 'created')
            }
          },
          worker: { ...periodic, needs: 'plan' },
          verify: { ...periodic, needs: ['plan', 'worker'] },
          'command-fixtures': {
            node: sourcePin,
            cache: false,
            needs: 'plan',
            when: "inputs.cadence != 'daily'",
            command: 'node scripts/ci/hosted/command-fixtures.mjs'
          }
        },
        ['cadence']
      ),
      env: { CI_CADENCE: ref('inputs.cadence') }
    }
  ],
  [
    'main-integration.yml',
    flow(contents, 'push', {
      scope: {
        permissions: history,
        github: ['plan'],
        outputs: outputs('post_merge_apps'),
        node: sourcePin,
        cache: false,
        depth: 0
      },
      'post-merge-integration': branch(
        'production-artifacts.yml',
        {
          apps: ref('needs.scope.outputs.post_merge_apps'),
          bim_artifact: 'smoke'
        },
        { when: "needs.scope.outputs.post_merge_apps != '[]'" }
      ),
      checkpoint: {
        needs: ['scope', 'post-merge-integration'],
        permissions: {},
        checkpoint: true,
        when: '!cancelled()'
      }
    })
  ],
  [
    'production-artifacts.yml',
    { ...production, optional: { bim_artifact: 'landmarks' } }
  ],
  [
    'e2e.yml',
    {
      ...design,
      results: {
        'design-result': 'e2e-tests',
        'collaboration-result': 'collaboration-e2e-tests',
        'render-contracts-result': 'render-contracts'
      }
    }
  ],
  [
    'fieldscope-profile.yml',
    flow(contents, callable, { profile: { ref: revision, cache: 'yarn' } }, [
      'files',
      'group'
    ])
  ],
  ['site-cloudflare.yml', delivery(false)],
  ['cloudflare-app-delivery.yml', delivery(true)],
  ['app-cloudflare.yml', application('all')],
  ...DEPLOYMENT_APPS.map(({ workflow, id }) => [workflow, application(id)])
])
