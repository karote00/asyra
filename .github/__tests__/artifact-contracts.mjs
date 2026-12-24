import {
  browserValidation,
  browserShard,
  currentRevision,
  profileSelection
} from './workflow-programs.mjs'
import { expression as ref } from './workflow-values.mjs'
import { resultCondition } from './workflow-publication.mjs'

// The expected endpoints are independent of the workflow being checked.
// A retained upload has no same-workflow receiver. History readers still
// have to authenticate its original run, identity and contents separately.
const attempt = '${{ github.run_attempt }}'
const run = '${{ github.run_id }}-' + attempt
const scheduled =
  "github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'"
const stored = { 'compression-level': 0 }
const diagnostic = { 'if-no-files-found': 'warn' }

function job(name, condition, matrix) {
  return { name, condition, matrix }
}

function sourceTransfers({
  plan,
  prepare,
  worker,
  collector,
  execute,
  verify,
  files,
  options,
  collectWhen,
  sourceEnv
}) {
  const shared = {
    PLAN_TOKEN: ref('needs.plan.outputs.token'),
    PARSER_DIGEST: ref('needs.plan.outputs.runtime'),
    ...sourceEnv
  }

  const command = (step, env) => ({
    ...(typeof step === 'string' ? { run: step } : step),
    env: { ...shared, ...env }
  })

  const workerRun = command(execute, { GROUP_ID: ref('matrix.id') })
  const collectorRun = command(verify, { WORKERS: ref('needs.worker.result') })

  return [
    {
      producer: plan,
      after: prepare,
      name: 'source-plan-' + attempt,
      path: files.map((file) => 'tmp/source/' + file).join('\n'),
      options,
      consumers: [
        { job: worker, before: workerRun, path: 'tmp/source' },
        { job: collector, before: collectorRun, path: 'tmp/source' }
      ]
    },
    {
      producer: worker,
      after: workerRun,
      name: 'source-group-' + attempt + '-${{ matrix.id }}',
      path: 'tmp/source/groups/',
      consumers: [
        {
          job: collector,
          before: collectorRun,
          path: 'tmp/source/groups',
          mergeBy: 'id',
          when: collectWhen
        }
      ]
    }
  ]
}

const ready = 'github.event.pull_request.draft == false'
const plan = job('plan', ready)
const worker = job('worker', "needs.plan.outputs.groups != '[]'", {
  id: '${{ fromJSON(needs.plan.outputs.groups) }}'
})
const validate = job(
  'validate',
  '${{ !cancelled() && github.event.pull_request.draft == false }}'
)
const prepare = { id: 'plan', run: 'node scripts/ci/hosted/request.mjs plan' }
const execute = {
  id: 'execute',
  run: 'node scripts/ci/hosted/request.mjs worker'
}
const verify = 'node scripts/ci/hosted/request.mjs verify'
const materialNames = [
  'assets',
  'standalone',
  'builders',
  'products',
  'large-products',
  'objects',
  'bulk'
]

const pullRequest = [
  ...sourceTransfers({
    plan,
    prepare,
    worker,
    collector: validate,
    execute,
    verify,
    files: [
      'plan.gz',
      'attempt.gz',
      'resources.json',
      'parser.json',
      'runtime.zip'
    ],
    options: stored,
    sourceEnv: { RESOURCE_DIGEST: ref('needs.plan.outputs.resources') },
    collectWhen: "needs.worker.result == 'success'"
  }),
  {
    producer: plan,
    after: prepare,
    name: 'source-index-' + attempt,
    path: 'tmp/source/syntax.gz',
    when: "steps.plan.outputs.index != 'none'",
    options: stored
  },
  {
    producer: plan,
    after: prepare,
    name: 'source-parser-' + attempt,
    path: 'tmp/source/parser.zip',
    when: "steps.plan.outputs.parser == 'install'",
    options: stored
  },
  ...materialNames.map((name) => ({
    producer: worker,
    after: execute,
    name: 'source-' + name + '-' + attempt + '-${{ matrix.id }}',
    path: 'tmp/source/' + name + '/',
    when: 'steps.execute.outputs.' + name + " == 'true'",
    options: stored
  })),
  {
    producer: validate,
    after: verify,
    protocolName: 'Publish source evidence',
    name: 'source-evidence-' + attempt,
    path: 'tmp/source/evidence.gz',
    options: stored
  }
]

const selected = "needs.scope.outputs.stamp != ''"
const scope = job('scope', scheduled)
const workspace = job('workspace', selected, {
  index: '${{ fromJSON(needs.scope.outputs.workspace) }}'
})
const browser = job(
  'bim-browser',
  "${{ needs.scope.outputs.stamp != '' && needs.scope.outputs.bim_browser_shards != '[]' }}",
  {
    shard: '${{ fromJSON(needs.scope.outputs.bim_browser_shards) }}'
  }
)
const summary = job(
  'verify',
  "${{ !cancelled() && needs.scope.outputs.covered == '' }}"
)
const scheduleDigest = { SCHEDULE_DIGEST: ref('needs.scope.outputs.stamp') }
const workspaceRun = {
  run: 'node scripts/ci/e2e/run-schedule.mjs workspace',
  env: { ...scheduleDigest, WORK_INDEX: ref('matrix.index') }
}

function build(target) {
  return {
    match: (run) =>
      run.trim().replace(/ +--concurrency=[1-9]\d*$/, '') ===
      'yarn turbo run ' + target
  }
}

const bimBuild = build('@asyra/asyra-bim#build:asyra-bim')
const browserRun = {
  prerequisite: bimBuild,
  match: browserShard,
  env: { ...scheduleDigest, BIM_SHARD: ref('matrix.shard') }
}
const summaryRun = {
  independent: true,
  run: [
    'node scripts/ci/e2e/run-schedule.mjs verify',
    'node apps/asyra-bim/scripts/browser-shards.mjs verify tmp/schedule/selection.json tmp/bim-browser'
  ],
  env: {
    ...scheduleDigest,
    SCHEDULE_RESULTS: ref('toJSON(needs)'),
    BIM_GPU_CI: ref('vars.BIM_GPU_CI')
  }
}
const shard = run + '-${{ matrix.shard }}'
const bimResults = 'apps/asyra-bim/test-results/'

const schedule = [
  {
    producer: scope,
    after: {
      id: 'plan',
      run: 'node scripts/ci/e2e/run-schedule.mjs plan',
      env: { CI_CADENCE: ref('inputs.cadence') }
    },
    name: 'schedule-' + attempt,
    path: 'tmp/schedule/selection.json',
    when: "steps.plan.outputs.stamp != ''",
    consumers: [
      { job: workspace, before: workspaceRun, path: 'tmp/schedule' },
      { job: browser, before: browserRun, path: 'tmp/schedule' },
      { job: summary, before: summaryRun, path: 'tmp/schedule' }
    ]
  },
  {
    producer: workspace,
    after: workspaceRun,
    name: 'workspace-diagnostics-${{ matrix.index }}-' + attempt,
    path: 'tmp/schedule/results/',
    when: 'failure()',
    options: diagnostic
  },
  {
    producer: browser,
    after: browserRun,
    name: 'bim-browser-' + shard,
    path: 'tmp/bim-browser/',
    consumers: [
      {
        job: summary,
        before: summaryRun,
        path: 'tmp/bim-browser',
        mergeBy: 'shard'
      }
    ]
  },
  {
    producer: browser,
    after: browserRun,
    name: 'bim-diagnostics-' + shard,
    path: bimResults,
    when: 'failure()',
    options: diagnostic
  },
  {
    producer: job(
      'bim-landmarks',
      "${{ needs.scope.outputs.stamp != '' && needs.scope.outputs.bim_landmarks != '[]' }}",
      {
        model: '${{ fromJSON(needs.scope.outputs.bim_landmarks) }}'
      }
    ),
    after: {
      prerequisite: bimBuild,
      run: 'yarn workspace @asyra/asyra-bim test:e2e:ci --landmark "$BIM_MODEL"',
      env: { BIM_MODEL: ref('matrix.model') }
    },
    name: 'bim-landmark-${{ matrix.model }}-' + run,
    path: bimResults,
    when: '${{ !cancelled() }}'
  },
  {
    producer: job(
      'bim-performance',
      [
        selected,
        "github.ref == 'refs/heads/main'",
        'contains(fromJSON(\'["schedule","workflow_dispatch"]\'), github.event_name)',
        "vars.BIM_GPU_CI == 'true'",
        'contains(fromJSON(\'["daily","weekly","release"]\'), inputs.cadence)'
      ].join(' && '),
      { proof: '${{ fromJSON(needs.scope.outputs.bim_hardware) }}' }
    ),
    after: [
      bimBuild,
      {
        run: 'yarn workspace @asyra/asyra-bim test:e2e:ci e2e/${{ matrix.proof }}.spec.ts',
        env: { MODEL_HARDWARE_RENDER: '1' },
        defaults: {
          MODEL_DRAG_PREVIEW: '0',
          PLAYWRIGHT_JSON_OUTPUT_FILE: 'test-results/bim-report.json'
        }
      },
      {
        run: 'yarn workspace @asyra/asyra-bim test:e2e:ci e2e/drag-preview.spec.ts',
        when: "matrix.proof == 'multi-drag-performance'",
        env: {
          MODEL_HARDWARE_RENDER: '1',
          MODEL_DRAG_PREVIEW: '1',
          PLAYWRIGHT_JSON_OUTPUT_FILE: 'test-results/production-drag.json'
        }
      }
    ],
    name: 'bim-hardware-' + run + '-${{ matrix.proof }}',
    path: bimResults,
    when: '${{ !cancelled() }}'
  }
]

function publication({ bundle, path, verified, owner, target, matrix }) {
  const build = job(
    'build',
    "github.repository_id == '893098287' && github.ref == 'refs/heads/main' && github.event_name == 'workflow_dispatch'"
  )
  const publish = job('publish', undefined, matrix)
  const current = "steps.current.outputs.publish == 'true'"
  const source = '-${{ env.SOURCE_SHA }}'
  const guidance = 'release-guidance-' + owner + source
  const report = 'tmp/cloudflare-release-guidance/' + owner + '.json'

  const command = (mode) =>
    'node scripts/cloudflare-release-guidance.mjs ' + mode + ' ' + target

  return [
    {
      producer: build,
      after: verified,
      name: bundle + source,
      path,
      options: { 'retention-days': 7 },
      consumers: [
        {
          job: publish,
          after: {
            id: 'current',
            match: currentRevision,
            env: {
              SOURCE_SHA: ref('github.sha'),
              GH_REPO: ref('github.repository')
            }
          },
          before: {
            id: 'guidance-restore',
            run: command('restore'),
            when: current
          },
          path,
          when: current
        }
      ]
    },
    {
      producer: publish,
      after: { run: command('prepare'), when: current },
      before: { run: command('check'), when: current },
      id: 'guidance-checkpoint',
      name: guidance,
      path: report,
      when:
        current +
        " && steps.guidance-restore.outputs.candidate-retained != 'true'"
    },
    {
      producer: publish,
      after: {
        id: 'guidance-record',
        run: command('record'),
        when: resultCondition(bundle === 'apps-static')
      },
      name: guidance + '-result-' + attempt,
      path: report + '.result.json.*.json',
      when: "always() && steps.guidance-record.outcome == 'success'"
    }
  ]
}

function observations(name, suite, after, artifact, options) {
  return {
    producer: job(
      name,
      "${{ github.event_name != 'pull_request' && contains(fromJSON(needs.admission.outputs.suites), '" +
        suite +
        "') }}"
    ),
    after: {
      prerequisite: build('react:build --filter=@asyra/asyra-design...'),
      independent: true,
      run: after,
      env: {
        E2E_SUITE: suite,
        ...(suite === 'functional' ? { E2E_DESIGN_BUILT: 'true' } : {}),
        E2E_REPORT:
          ref('github.workspace') + '/tmp/ci-results/' + artifact + '.json'
      }
    },
    name: artifact + '-observations-' + run,
    path: 'tmp/ci-results/*.json\napps/asyra-design/test-results/',
    when: '${{ always() }}',
    options: { ...diagnostic, ...options }
  }
}

export const artifactContracts = [
  ['main.yml', pullRequest],
  [
    'source-schedule.yml',
    sourceTransfers({
      plan: job('plan', scheduled),
      prepare: [
        {
          id: 'created',
          run: [
            `created=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID" --jq .created_at)`,
            'echo "created=$created" >> "$GITHUB_OUTPUT"'
          ]
        },
        {
          id: 'plan',
          run: [
            'corepack enable',
            'corepack install',
            'node scripts/ci/hosted/periodic.mjs plan'
          ],
          env: {
            RUN_CREATED: ref('steps.created.outputs.created'),
            CI_CADENCE: ref('inputs.cadence')
          }
        }
      ],
      sourceEnv: {
        RUN_CREATED: ref('needs.plan.outputs.created'),
        CI_CADENCE: ref('inputs.cadence')
      },
      worker,
      collector: job('verify', '${{ !cancelled() }}'),
      execute: 'node scripts/ci/hosted/periodic.mjs worker',
      verify: 'node scripts/ci/hosted/periodic.mjs verify',
      files: ['plan.gz', 'parser.json', 'runtime.zip']
    })
  ],
  [
    'main-integration.yml',
    [
      {
        producer: job('scope'),
        after: { id: 'plan', run: 'node scripts/ci/main-integration.mjs' },
        name: 'source-main-' + attempt,
        path: 'tmp/integration/materials.gz',
        options: stored
      }
    ]
  ],
  ['scheduled.yml', schedule],
  [
    'e2e.yml',
    [
      observations(
        'e2e-tests',
        'functional',
        'bash scripts/run-e2e.sh',
        'design',
        {
          'retention-days': 7
        }
      ),
      observations(
        'collaboration-e2e-tests',
        'collaboration',
        [
          'node scripts/ci/design-browser.mjs plan',
          'yarn workspace @asyra/asyra-design test:e2e:collaboration',
          'node scripts/ci/design-browser.mjs verify'
        ],
        'collaboration'
      )
    ]
  ],
  [
    'fieldscope-profile.yml',
    [
      {
        producer: job('profile', scheduled, {
          file: "${{ fromJSON(inputs.group == 'heavy' && inputs.files || '[\"\"]') }}"
        }),
        after: {
          prerequisite: build('react:build --filter=@asyra/asyra-fieldscope'),
          match: profileSelection,
          env: {
            PROFILE_GROUP: ref('inputs.group'),
            PROFILE_FILES: ref('inputs.files'),
            PROFILE_FILE: ref('matrix.file')
          }
        },
        name: 'fieldscope-profile-${{ inputs.group }}-${{ strategy.job-index }}',
        path: 'apps/asyra-fieldscope/.artifacts/test-supervision/',
        when: 'always()',
        options: { 'include-hidden-files': true }
      }
    ]
  ],
  [
    'site-cloudflare.yml',
    publication({
      bundle: 'website-static',
      path: 'apps/asyra-framework-site/out/',
      verified: [
        'yarn workspace @asyra/asyra-framework-site build:static',
        'yarn workspace @asyra/asyra-framework-site test:local',
        {
          independent: true,
          run: [
            'yarn typecheck',
            'node --test __tests__/static-delivery.test.mjs'
          ],
          cwd: 'apps/asyra-framework-site',
          env: { STATIC_EXPORT_TEST_ENABLED: '1' }
        },
        {
          run: `node -e "require('node:fs').writeFileSync('apps/asyra-framework-site/out/deployment-version.json', JSON.stringify({ sourceSha: process.env.SOURCE_SHA }))"`,
          env: { SOURCE_SHA: ref('github.sha') }
        },
        {
          match: browserValidation,
          cwd: 'apps/asyra-framework-site',
          env: {
            GOOGLE_SERVICES_TEST_ENABLED: '1',
            SITE_URL: 'http://127.0.0.1:3039'
          }
        }
      ],
      target: "'asyra-framework'",
      owner: '${{ env.RELEASE_OWNER }}'
    })
  ],
  [
    'cloudflare-app-delivery.yml',
    publication({
      bundle: 'apps-static',
      path: 'tmp/cloudflare-apps/',
      verified: ['matrix', 'build', 'prepare', 'test'].map((mode) => ({
        id: mode === 'matrix' ? 'plan' : undefined,
        run: 'node scripts/app-cloudflare.mjs ' + mode + ' "$TARGET"',
        env: {
          TARGET: ref('inputs.target'),
          ...(mode === 'test' && { APP_ARTIFACT_ROOT: 'tmp/cloudflare-apps' })
        }
      })),
      target: '${{ matrix.app }}',
      owner: '${{ matrix.app }}',
      matrix: '${{ fromJSON(needs.build.outputs.matrix) }}'
    })
  ]
]
