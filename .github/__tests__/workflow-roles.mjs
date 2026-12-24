import { DEPLOYMENT_APPS } from '../../scripts/cloudflare-targets.mjs'
import { expression as ref } from './workflow-values.mjs'

import { lock } from './workflow-entry.mjs'
import {
  completion,
  dependencies,
  enable,
  install,
  tooling,
  upstream,
  releaseChecks,
  productionChecks,
  functionalChecks
} from './workflow-requirements.mjs'

// Independent intent. Shared roles describe capabilities and handoffs,
// leaving step labels, diagnostics and layout to the author.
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
  return {
    interval: value === 'daily' ? '0 21 * * *' : '0 16 * * 6',
    ...flow(history, ['schedule', manual], {
      validate: call('scheduled.yml', { cadence: value })
    })
  }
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
      build: {
        ref: checkout,
        prepare: releaseChecks(apps),
        ...(apps && { outputs: outputs('matrix') })
      },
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
    concurrency: lock((apps ? 'apps' : 'website') + '-cloudflare-production'),
    secrets: apps ? Object.keys(secret) : [],
    env: {
      SOURCE_SHA: revision,
      ...(apps
        ? { VITE_COLLABORATION_WS_URL: '' }
        : {
            SITE_ENV: 'production',
            NEXT_PUBLIC_SITE_INDEXING: 'true',
            GOOGLE_SITE_VERIFICATION: ref('vars.GOOGLE_SITE_VERIFICATION')
          })
    }
  }
}

const source = { sourceTree: true, lookup: true, depth: 2, bootstrap: true }
const periodic = { sourceTree: true, depth: 2, node: sourcePin, cache: false }
const browser = {
  beforeSetup: enable,
  prepare: [dependencies],
  needs: 'admission',
  cache: 'yarn'
}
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
  workspace: { parallel: 4, prepare: [install], needs: 'scope', cache: false },
  'bim-browser': { parallel: 4, prepare: [install], needs: 'scope' },
  'bim-landmarks': { prepare: [install], needs: 'scope' },
  'bim-performance': {
    needs: 'scope',
    runner: ['self-hosted', 'bim-gpu'],
    parallel: 1,
    prepare: [install]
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
      beforeSetup: 'corepack enable && yarn set version 4.3.1',
      prepare: [dependencies],
      stages: productionChecks,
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
      prepare: [
        dependencies,
        'node scripts/ci/e2e/check-browser-sources.mjs',
        'node scripts/ci/run-browser-discovery.mjs --all'
      ],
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
    'e2e-tests': {
      ...browser,
      depth: 0,
      prepare: functionalChecks,
      env: {
        PLAYWRIGHT_BROWSERS_PATH:
          ref('github.workspace') + '/tmp/playwright-runtime'
      }
    },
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
        worker: {
          ...source,
          matrixName: 'worker (' + ref('matrix.id') + ')',
          parallel: 4,
          prepare: [
            {
              run: tooling,
              when: 'contains(fromJSON(needs.plan.outputs.yarn), matrix.id)'
            }
          ],
          needs: 'plan',
          github: ['execute']
        },
        validate: {
          ...source,
          guard: upstream,
          needs: ['plan', 'worker'],
          github: ['node scripts/ci/hosted/request.mjs verify']
        }
      }),
      concurrency: lock(
        'source-pr-' + ref('github.event.pull_request.number'),
        true
      ),
      trigger: [
        'pull_request',
        { types: ['opened', 'synchronize', 'reopened', 'ready_for_review'] }
      ],
      env: { SOURCE_NODE: sourcePin }
    }
  ],
  ['daily.yml', cadence('daily')],
  ['weekly.yml', cadence('weekly')],
  [
    'scheduled.yml',
    {
      concurrency: lock(
        'regression-' + ref('github.event_name') + '-' + ref('github.ref')
      ),
      manual: {
        cadence: {
          type: 'choice',
          required: true,
          options: ['daily', 'weekly', 'full', 'release']
        }
      },
      ...flow(
        artifacts,
        [callable, manual],
        {
          ...scheduleJobs,
          verify: {
            lookup: 'Verify scheduled coverage',
            needs: Object.keys(scheduleJobs),
            cache: false
          }
        },
        ['cadence']
      )
    }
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
          worker: {
            ...periodic,
            parallel: 4,
            prepare: [tooling],
            needs: 'plan'
          },
          verify: { ...periodic, needs: ['plan', 'worker'] },
          'command-fixtures': {
            prepare: [install + ' --mode=skip-build'],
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
    {
      concurrency: lock('main-integration-' + ref('github.ref')),
      trigger: ['push', { branches: ['main'] }],
      ...flow(contents, 'push', {
        scope: {
          lookup: true,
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
          { lookup: true, when: "needs.scope.outputs.post_merge_apps != '[]'" }
        ),
        checkpoint: {
          needs: ['scope', 'post-merge-integration'],
          permissions: {},
          checkpoint: true,
          lookup: true,
          command: completion,
          when: '!cancelled()'
        }
      })
    }
  ],
  [
    'production-artifacts.yml',
    { ...production, optional: { bim_artifact: 'landmarks' } }
  ],
  [
    'e2e.yml',
    {
      ...design,
      concurrency: lock(
        'e2e-' + ref('github.workflow') + '-' + ref('github.ref'),
        true
      ),
      manual: {
        selected_suites: {
          type: 'string',
          required: false,
          default: JSON.stringify([
            'collaboration',
            'functional',
            'render-contracts'
          ])
        }
      },
      results: {
        'design-result': 'e2e-tests',
        'collaboration-result': 'collaboration-e2e-tests',
        'render-contracts-result': 'render-contracts'
      }
    }
  ],
  [
    'fieldscope-profile.yml',
    flow(
      contents,
      callable,
      {
        profile: {
          parallel: 2,
          beforeSetup: enable,
          prepare: [dependencies],
          ref: revision,
          cache: 'yarn'
        }
      },
      ['files', 'group']
    )
  ],
  [
    'cloudflare-records.yml',
    {
      ...flow(contents, 'workflow_run', {
        archive: {
          ref: revision,
          cache: false,
          permissions: { contents: 'write', actions: 'read' },
          when: "github.repository_id == '893098287' && github.event.workflow_run.event == 'workflow_dispatch' && github.event.workflow_run.head_repository.id == 893098287 && github.event.workflow_run.head_branch == 'main'",
          github: ['archive'],
          command: {
            id: 'archive',
            run: 'node scripts/cloudflare-release-records.mjs',
            env: {
              DEPLOYMENT_RUN_ID: ref('github.event.workflow_run.id'),
              DEPLOYMENT_ATTEMPT: ref('github.event.workflow_run.run_attempt')
            }
          }
        }
      }),
      trigger: [
        'workflow_run',
        {
          workflows: [
            'Website',
            'Apps',
            'Design',
            'FieldScope',
            'Sim',
            'BIM'
          ].map((label) => label + ' - Cloudflare Pages'),
          branches: ['main'],
          types: ['completed']
        }
      ],
      concurrency: { group: 'cloudflare-deployment-records', queue: 'max' }
    }
  ],
  ['site-cloudflare.yml', delivery(false)],
  ['cloudflare-app-delivery.yml', delivery(true)],
  ['app-cloudflare.yml', application('all')],
  ...DEPLOYMENT_APPS.map(({ workflow, id }) => [workflow, application(id)])
])
