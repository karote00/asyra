import assert from 'node:assert/strict'
import { expression as ref } from './workflow-values.mjs'

export const install = 'corepack enable && yarn install --immutable'
export const dependencies = 'yarn install --immutable'
export const enable = 'corepack enable'
export const tooling = 'corepack enable && corepack install'

export const upstream = {
  run: 'exit 1',
  when: "needs.plan.result != 'success' || (needs.worker.result != 'success' && needs.worker.result != 'skipped')"
}

// Shared shell state makes this one atomic decision.
export const completion = {
  env: {
    ADMISSION: ref('needs.scope.result'),
    CONSUMERS: ref('needs.scope.outputs.post_merge_apps'),
    RESULT: ref('needs.post-merge-integration.result')
  },
  run: [
    'test "$ADMISSION" = success',
    'test -n "$CONSUMERS"',
    'if [ "$CONSUMERS" = \'[]\' ]; then',
    'test "$RESULT" = skipped',
    'else',
    'test "$RESULT" = success',
    'fi'
  ]
}

export function releaseChecks(apps) {
  return [
    install,
    'yarn security:audit',
    apps
      ? 'node --test scripts/__tests__/app-cloudflare.test.mjs .github/__tests__/app-cloudflare.test.mjs'
      : {
          independent: true,
          run: [
            'yarn workspace @asyra/asyra-framework-site lint',
            'node --test .github/__tests__/site-cloudflare.test.mjs'
          ]
        }
  ]
}

const driver = 'node scripts/production-artifact-verification.mjs '
export const productionChecks = [
  driver + 'build',
  ...['bundles', 'framework-bundles'].map((name) => ({
    run: 'yarn workspace @asyra/asyra-design test:' + name,
    when: "github.event_name != 'push' && contains(fromJSON(inputs.apps), 'asyra-design')"
  })),
  driver + 'test'
]

const admission = './apps/asyra-design/scripts/native-client-admission.mjs'
const nativeRoot = '$GITHUB_WORKSPACE/tmp/native-test-client'
export const functionalChecks = [
  dependencies,
  'yarn workspace @asyra/asyra-design exec playwright install ffmpeg',
  {
    env: { npm_config_cache: ref('github.workspace') + '/tmp/npm-cache' },
    run: [
      `native_version="$(node --input-type=module -e "import { nativeTestClientVersion } from '${admission}'; process.stdout.write(nativeTestClientVersion.replace('codex-cli ', ''))")"`,
      `npm install --prefix "${nativeRoot}" --no-save --package-lock=false "@openai/codex@$native_version"`,
      `export NATIVE_DELIVERY_CODEX="${nativeRoot}/node_modules/.bin/codex"`,
      `node --input-type=module -e "import { resolveNativeTestExecutable } from '${admission}'; resolveNativeTestExecutable()"`,
      `printf 'NATIVE_DELIVERY_CODEX=%s\\n' "$NATIVE_DELIVERY_CODEX" >> "$GITHUB_ENV"`
    ]
  }
]

// Both source paths start from the same minimal tree. Compare literal
// positive entries as a set. Globs or negations could change its meaning.
const controlFiles = [
  '/package.json',
  '/yarn.lock',
  '/.yarnrc.yml',
  '/scripts/workspace-catalog.mjs',
  '/scripts/security-audit.mjs',
  ...[
    'dependency-source.mjs',
    'lint-files.mjs',
    'source-test-links.mjs',
    'hosted/',
    'planning/',
    'operations/',
    'execution/',
    'naming/'
  ].map((file) => '/scripts/ci/' + file)
].sort()

export function checkSourceTree(settings, context) {
  assert.equal(settings['sparse-checkout-cone-mode'], false, context)
  const paths = settings['sparse-checkout']

  assert.equal(typeof paths, 'string', context)
  assert.deepEqual(
    paths.trim().split('\n').sort(),
    controlFiles,
    context + ' - source toolchain'
  )
}
