// Derive these examples from what each contract reads. Production routing
// must never import this file or generate its own expected answers.
export const sim =
  'apps/asyra-sim/scripts/__tests__/supervise-tests-ci.test.mjs'
export const design = 'apps/asyra-design/src/index.tsx'
export const workflow = '.github/workflows/main.yml'
const tests = 'scripts/__tests__/'
const buildChecks = [
  'workspace-automation',
  'workspace-build-direct-ci',
  'workspace-build-direct-local',
  'workspace-build-turbo-ci',
  'workspace-build-turbo-local'
].map((name) => tests + name + '.test.mjs')

export const requiredReaders = [
  [workflow, [sim]],
  ['apps/asyra-sim/package.json', [sim]],
  [tests + 'ci-hardware.cases.mjs', [tests + 'ci-cadence.test.mjs']],
  [tests + 'workspace-build-validation-helpers.mjs', buildChecks],
  [
    tests + 'fixtures/security-audit/picomatch.ndjson',
    [tests + 'security-audit.test.mjs']
  ],
  ['.github/dependabot.yml', [tests + 'workflow-definition.test.mjs']],
  [
    'packages/render-engine-pixi/vitest.config.ts',
    [tests + 'vitest-config.test.mjs']
  ],
  [
    'packages/ai-agent-runtime/vitest.config.ts',
    [tests + 'vitest-config.test.mjs']
  ]
]
