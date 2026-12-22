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
  collectWhen
}) {
  return [
    {
      producer: plan,
      after: prepare,
      name: 'source-plan-' + attempt,
      path: files.map((file) => 'tmp/source/' + file).join('\n'),
      options,
      consumers: [
        { job: worker, before: execute, path: 'tmp/source' },
        { job: collector, before: verify, path: 'tmp/source' }
      ]
    },
    {
      producer: worker,
      after: execute,
      name: 'source-group-' + attempt + '-${{ matrix.id }}',
      path: 'tmp/source/groups/',
      consumers: [
        {
          job: collector,
          before: verify,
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
const workspaceRun = 'node scripts/ci/e2e/run-schedule.mjs workspace'
const browserRun =
  'exec node apps/asyra-bim/scripts/browser-shards.mjs run tmp/schedule/selection.json tmp/bim-browser'
const summaryRun = 'node scripts/ci/e2e/run-schedule.mjs verify'
const shard = run + '-${{ matrix.shard }}'
const bimResults = 'apps/asyra-bim/test-results/'

const schedule = [
  {
    producer: scope,
    after: { id: 'plan', run: 'node scripts/ci/e2e/run-schedule.mjs plan' },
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
    after:
      'yarn workspace @asyra/asyra-bim test:e2e:ci --landmark "$BIM_MODEL"',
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
      'yarn workspace @asyra/asyra-bim test:e2e:ci e2e/${{ matrix.proof }}.spec.ts',
      {
        run: 'yarn workspace @asyra/asyra-bim test:e2e:ci e2e/drag-preview.spec.ts',
        when: "matrix.proof == 'multi-drag-performance'"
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
            run: 'if [ "$current_sha" = "$SOURCE_SHA" ]; then'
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
        run: command('record'),
        when: "always() && steps.deploy.outcome != 'skipped' && steps.deploy.outcome != ''"
      },
      name: guidance + '-result-' + attempt,
      path: report + '.result.json.*.json',
      when: 'always()',
      options: { 'if-no-files-found': 'ignore' }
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
    after,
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
      prepare: { id: 'plan', run: 'node scripts/ci/hosted/periodic.mjs plan' },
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
        'node scripts/ci/design-browser.mjs verify',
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
          name: 'Run selected profile group',
          run: "python3 - <<'PYTHON'"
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
      verified: {
        name: 'Verify production browser behavior before publication'
      },
      target: "'asyra-framework'",
      owner: '${{ env.RELEASE_OWNER }}'
    })
  ],
  [
    'cloudflare-app-delivery.yml',
    publication({
      bundle: 'apps-static',
      path: 'tmp/cloudflare-apps/',
      verified: 'node scripts/app-cloudflare.mjs test "$TARGET"',
      target: '${{ matrix.app }}',
      owner: '${{ matrix.app }}',
      matrix: '${{ fromJSON(needs.build.outputs.matrix) }}'
    })
  ]
]
