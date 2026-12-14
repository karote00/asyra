import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { isRetainedEvidence } from '../ci/authored-files.mjs'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import yaml from 'js-yaml'
import { ESLint } from 'eslint'
import { getFileInfo } from 'prettier'
import { fileURLToPath, URL } from 'node:url'

test('frozen source formatting exemption preserves current-source lint and semantic checks', async () => {
  const cwd = fileURLToPath(new URL('../../', import.meta.url))
  const eslint = new ESLint({ cwd })
  const frozen =
    'apps/asyra-fieldscope/src/domain/__tests__/fixtures/pre-p5b-source/crop-models.ts'
  const current = 'apps/asyra-fieldscope/src/domain/crop-models.ts'
  const otherFixture =
    'apps/asyra-fieldscope/src/domain/__tests__/fixtures/current-example.ts'

  for (const filePath of [frozen, current, otherFixture]) {
    assert.equal(await eslint.isPathIgnored(filePath), false)
    const [result] = await eslint.lintText(
      'export function example(value: boolean) { if (value) return 1; return 0 }',
      { filePath }
    )

    assert.equal(
      result.messages.some((message) => message.ruleId === 'curly'),
      filePath !== frozen
    )
    const [semantic] = await eslint.lintText('export const value: any = 1\n', {
      filePath
    })

    assert.ok(
      semantic.messages.some(
        (message) => message.ruleId === '@typescript-eslint/no-explicit-any'
      )
    )
    const info = await getFileInfo(path.join(cwd, filePath), {
      ignorePath: path.join(cwd, '.prettierignore')
    })

    assert.equal(info.ignored, filePath === frozen)
  }
})

import {
  createWorkspaceVersionPlan,
  resolveWorkspaceDependencyRange
} from '../workspace-versions.js'
import {
  countUtilsBuildExecutions,
  runOwnedBuildCommand
} from './workspace-build-validation-helpers.mjs'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const readJSON = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8'))

const readText = (relativePath) =>
  fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8')

test('the local naming command runs the same formal gate retained in CI', () => {
  const scripts = readJSON('package.json').scripts

  assert.equal(
    scripts['lint:naming'],
    'node --test scripts/__tests__/brand-neutral-code.test.mjs scripts/__tests__/display-name-separators.test.mjs'
  )
  assert.ok(
    readJSON('scripts/ci-relationships.json').registeredScriptTests.includes(
      'scripts/__tests__/brand-neutral-code.test.mjs'
    )
  )
  assert.ok(
    readJSON('scripts/ci-relationships.json').registeredScriptTests.includes(
      'scripts/__tests__/display-name-separators.test.mjs'
    )
  )
})

test('the committed lockfile retains canonical descriptor order after workspace renames', () => {
  const descriptors = Object.keys(yaml.load(readText('yarn.lock'))).filter(
    (descriptor) => descriptor !== '__metadata'
  )

  for (let index = 1; index < descriptors.length; index++) {
    assert.ok(
      descriptors[index - 1] < descriptors[index],
      `Lockfile descriptors are out of order: ${descriptors[index - 1]} before ${descriptors[index]}. Regenerate with Yarn using a fresh install state before immutable validation.`
    )
  }
})

test('each shared Canvas consumer case belongs to exactly one SDK check', async () => {
  const { default: ts } = await import('typescript')
  const fixture = 'fixtures/canvas/__tests__/consumer.test.mjs'
  const cases = ts.createSourceFile(
    fixture,
    readText(fixture),
    ts.ScriptTarget.Latest
  )
  const filters = fs
    .globSync('sdk/*/package.json', { cwd: repositoryRoot })
    .flatMap((path) => {
      const command = readJSON(path).scripts?.['test:e2e:consumer'] ?? ''

      if (!command.includes(fixture)) {
        return []
      }

      const match = command.match(/--test-name-pattern="([^"]+)"/)

      assert.ok(match, path)

      return [new RegExp(match[1])]
    })

  assert.ok(filters.length)
  const titles = []

  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'test'
    ) {
      assert.ok(
        ts.isStringLiteralLike(node.arguments[0]),
        'Each SDK case needs a statically verifiable title'
      )
      titles.push(node.arguments[0].text)
    }

    ts.forEachChild(node, visit)
  }

  visit(cases)
  assert.ok(titles.length)
  assert.deepEqual(
    titles.filter(
      (title) => filters.filter((filter) => filter.test(title)).length !== 1
    ),
    []
  )
  for (const filter of filters) {
    assert.ok(titles.some((title) => filter.test(title)))
  }
})

test('filtered SDK commands reject a successful Node invocation with zero matched cases', () => {
  const checked = []

  for (const file of fs.globSync('sdk/*/package.json', {
    cwd: repositoryRoot
  })) {
    const command = readJSON(file).scripts?.['test:e2e:consumer'] ?? ''

    if (!command.includes('--test-name-pattern=')) {
      continue
    }

    const options = command
      .split(' ')
      .filter((s) => s.startsWith('--test-reporter'))
    const env = { ...process.env }

    delete env.NODE_TEST_CONTEXT
    const result = spawnSync(
      process.execPath,
      [
        '--test',
        ...options,
        '--test-name-pattern=^no such SDK proof$',
        '../../scripts/__tests__/main-integration.test.mjs'
      ],
      {
        cwd: path.dirname(path.join(repositoryRoot, file)),
        env,
        encoding: 'utf8',
        timeout: 30000
      }
    )

    assert.equal(result.status, 1, file)
    assert.match(result.stderr, /No executed tests/)
    checked.push(file)
  }

  assert.ok(checked.length)
})

test('workspace test gates never use a directory listing as evidence of a Vitest run', () => {
  for (const pattern of readJSON('package.json').workspaces) {
    for (const file of fs.globSync(pattern + '/package.json', {
      cwd: repositoryRoot
    })) {
      const { scripts = {} } = readJSON(file)

      assert.equal(scripts['has:test'], undefined, file)
      assert.doesNotMatch(scripts['test:ci'] ?? '', /\bhas:test\b/, file)
    }
  }
})

test('repository and workspace test commands must propagate runner failures', () => {
  const root = readJSON('package.json')
  const paths = root.workspaces.flatMap((pattern) =>
    fs.globSync(pattern + '/package.json', { cwd: repositoryRoot })
  )

  assert.ok(paths.includes('packages/core/package.json'))
  const unsafe = []

  for (const file of ['package.json', ...paths]) {
    for (const [task, command] of Object.entries(
      readJSON(file).scripts ?? {}
    )) {
      if (
        /^test(?::|$)/u.test(task) &&
        /\|\|\s*(?:echo\b|true\b|:|exit\s+0\b)|;\s*exit\s+0\b|--passWithNoTests(?:=true)?(?:\s|$)/u.test(
          command
        )
      ) {
        unsafe.push(file + ' ' + task)
      }
    }
  }

  assert.deepEqual(unsafe, [])
})

test('Asyra FieldScope E2E CI command supplies its portable local app URL', () => {
  const manifest = readJSON('apps/asyra-fieldscope/package.json')
  const example = readText('apps/asyra-fieldscope/.env.example')

  assert.match(
    manifest.scripts['test:e2e:ci'],
    /^APP_URL=http:\/\/127\.0\.0\.1:5178 node scripts\/run-e2e-ci\.mjs$/u
  )
  assert.match(example, /^APP_URL=http:\/\/127\.0\.0\.1:5178$/m)
})

test('root E2E commands name the app and separate local from CI runners', () => {
  const root = readJSON('package.json')

  for (const app of [
    'asyra-design',
    'asyra-framework-site',
    'asyra-sim',
    'asyra-fieldscope',
    'starter-app'
  ]) {
    const manifest = readJSON(`apps/${app}/package.json`)

    assert.equal(
      root.scripts[`test:e2e:${app}`],
      `yarn workspace @asyra/${app} test:e2e`,
      `${app} local E2E command`
    )
    if (manifest.scripts['test:e2e:ci']) {
      assert.equal(
        root.scripts[`test:e2e:${app}:ci`],
        `yarn workspace @asyra/${app} test:e2e:ci`,
        `${app} CI E2E command`
      )
    }
  }
})

test('root lint ignores App consumer artifacts without excluding maintained source or tests', async () => {
  const { ESLint } = await import('eslint')
  const eslint = new ESLint({ cwd: repositoryRoot })

  for (const relativePath of [
    'apps/asyra-sim/.artifacts/consumers/example/app/src/main.tsx',
    'apps/asyra-sim/distribution/example/sdk/app/src/main.tsx'
  ]) {
    assert.equal(
      await eslint.isPathIgnored(path.join(repositoryRoot, relativePath)),
      true,
      relativePath
    )
  }

  for (const relativePath of [
    'apps/asyra-sim/src/main.tsx',
    'apps/asyra-sim/src/storage/__tests__/project-format.test.ts'
  ]) {
    assert.equal(
      await eslint.isPathIgnored(path.join(repositoryRoot, relativePath)),
      false,
      relativePath
    )
  }
})

const retainedEvidence = readJSON(
  'scripts/__tests__/fixtures/retained-app-update-evidence.json'
)

test('historical path exceptions require exact retained evidence bytes', () => {
  for (const [file, digest] of Object.entries(retainedEvidence)) {
    assert.match(digest, /^[a-f0-9]{64}$/)
    const bytes = fs.readFileSync(path.join(repositoryRoot, file))

    assert.equal(isRetainedEvidence(file, bytes), true, file)
    assert.equal(
      isRetainedEvidence(file, Buffer.concat([bytes, Buffer.from('changed')])),
      false
    )
    assert.equal(isRetainedEvidence(`${file}.new`, bytes), false)
    assert.equal(
      isRetainedEvidence(
        'fixtures/app-update-text-consumer/src/main.ts',
        bytes
      ),
      false
    )
  }
})

test('Dependabot separates routine, major, and security update lanes', () => {
  const dependabot = readText('.github/dependabot.yml')

  assert.match(
    dependabot,
    /github-actions-version-updates:\n\s+applies-to: ['"]version-updates['"]\n\s+patterns:\n\s+- ['"]\*['"]/
  )
  assert.match(
    dependabot,
    /github-actions-security-updates:\n\s+applies-to: ['"]security-updates['"]\n\s+patterns:\n\s+- ['"]\*['"]/
  )
  assert.match(
    dependabot,
    /npm-minor-and-patch:\n\s+applies-to: ['"]version-updates['"]\n\s+patterns:\n\s+- ['"]\*['"]\n\s+update-types:\n\s+- ['"]minor['"]\n\s+- ['"]patch['"]/
  )
  assert.match(
    dependabot,
    /npm-security-updates:\n\s+applies-to: ['"]security-updates['"]\n\s+patterns:\n\s+- ['"]\*['"]/
  )
  assert.doesNotMatch(
    dependabot,
    /npm-minor-and-patch:[\s\S]*?update-types:[\s\S]*?- ['"]major['"]/
  )
})

test('workspace manifests omit confirmed unused dependencies', () => {
  const designSystem = readJSON('packages/design-system/package.json')
  const preset = readJSON('packages/preset/package.json')

  for (const dependency of [
    '@storybook/blocks',
    '@storybook/types',
    'postcss-cli'
  ]) {
    assert.equal(designSystem.devDependencies?.[dependency], undefined)
  }

  assert.equal(preset.devDependencies?.['@types/bezier-js'], undefined)
  assert.equal(preset.dependencies?.['bezier-js'], undefined)
})

test('repository root is a private workspace and not a publishable package', () => {
  const rootManifest = readJSON('package.json')

  assert.equal(rootManifest.private, true)
  assert.equal(rootManifest.main, undefined)
  assert.equal(fs.existsSync(path.join(repositoryRoot, 'index.js')), false)
  assert.equal(rootManifest.license, 'MIT')
  assert.match(rootManifest.repository.url, /github\.com\/karote00\/asyra/)
})

test('root commands validate the committed Turbo graph without rewriting it', () => {
  const rootManifest = readJSON('package.json')

  assert.equal(rootManifest.scripts.predev, undefined)
  assert.match(rootManifest.scripts['react:build'], /gen:turbo:check/)
  assert.equal(
    rootManifest.scripts['gen:turbo'],
    'node scripts/gen-turbo.js --write'
  )
  assert.equal(
    rootManifest.scripts['gen:turbo:check'],
    'node scripts/gen-turbo.js --check'
  )
  assert.match(rootManifest.scripts['test:workspaces:local'], /test:scripts/)
  assert.match(rootManifest.scripts['test:workspaces:ci'], /test:scripts/)
  assert.match(
    rootManifest.scripts['test:workspaces:local'],
    /turbo run test:local --concurrency=2/
  )
  for (const scriptName of [
    'examples:run',
    'examples:inventory',
    'examples:inventory:check',
    'examples:verify',
    'examples:verify:prebuilt',
    'examples:verify:registry'
  ]) {
    assert.equal(rootManifest.scripts[scriptName], undefined)
  }

  assert.doesNotMatch(
    readJSON('scripts/ci-relationships.json').registeredScriptTests.join(' '),
    /example-inventory|example-package-inputs|examples-readiness/
  )
})

test('Asyra Design keeps frontend startup, live transport, and local persistence separate', () => {
  const rootManifest = readJSON('package.json')
  const developmentGuide = readText('apps/asyra-design/docs/development.md')
  const collaborationReference = readText(
    'docs/ai/apps/asyra-design/modules/collaboration-reference.md'
  )

  assert.equal(
    rootManifest.scripts['start:asyra-design'],
    'yarn workspace @asyra/asyra-design start'
  )
  assert.equal(rootManifest.scripts['dev:all'], undefined)
  assert.match(developmentGuide, /yarn start:asyra-design/)
  assert.match(developmentGuide, /In a generated project:[\s\S]*yarn start/)
  assert.match(developmentGuide, /fileId.*must be non-empty/i)
  assert.match(developmentGuide, /yarn document:backend/)
  assert.match(developmentGuide, /yarn collaboration:server/)
  assert.match(collaborationReference, /durable unaccepted-publication outbox/i)
  assert.match(
    collaborationReference,
    /three-second persistence window, and backend materialization/i
  )
  assert.match(
    collaborationReference,
    /yarn workspace @asyra\/asyra-design collaboration:server:start/
  )
})

test('Framework site deployments are independent of PR CI and Git pushes', () => {
  const deployment = readText('.github/workflows/site-cloudflare.yml')
  const ci = readText('.github/workflows/main.yml')
  const sitePlaywright = readText(
    'apps/asyra-framework-site/playwright.config.ts'
  )

  assert.match(sitePlaywright, /new URL\(process\.env\.SITE_URL/)
  assert.match(deployment, /workflow_dispatch:/)
  assert.doesNotMatch(
    deployment,
    /^ {2}(push|pull_request|workflow_run|schedule):/m
  )
  assert.doesNotMatch(ci, /^ {2}deploy:/m)
})

test('Vite builds rely on dedicated lint gates and static output configuration', () => {
  const designManifest = readJSON('apps/asyra-design/package.json')
  const designViteConfig = readText('apps/asyra-design/vite.config.ts')
  const designSystemManifest = readJSON('packages/design-system/package.json')
  const designSystemViteConfig = readText(
    'packages/design-system/vite.config.ts'
  )

  for (const manifest of [designManifest, designSystemManifest]) {
    assert.equal(manifest.devDependencies?.['vite-plugin-eslint'], undefined)
  }

  assert.doesNotMatch(designViteConfig, /vite-plugin-eslint/)
  assert.doesNotMatch(designSystemViteConfig, /vite-plugin-eslint/)
})

test('Tailwind 4 uses the dedicated Vite plugin in canonical and generated apps', () => {
  const appManifest = readJSON('apps/asyra-design/package.json')
  const appViteConfig = readText('apps/asyra-design/vite.config.ts')
  const appStyles = readText('apps/asyra-design/src/index.css')
  const designSystemManifest = readJSON('packages/design-system/package.json')
  const designSystemViteConfig = readText(
    'packages/design-system/vite.config.ts'
  )
  const generatedManifest = readJSON(
    'create-app/asyra-design/template/package.json'
  )
  const generatedViteConfig = readText(
    'create-app/asyra-design/template/vite.config.ts'
  )
  const generatedStyles = readText(
    'create-app/asyra-design/template/src/index.css'
  )

  for (const manifest of [
    appManifest,
    designSystemManifest,
    generatedManifest
  ]) {
    assert.equal(manifest.devDependencies.tailwindcss, '^4.3.3')
    assert.equal(manifest.devDependencies['@tailwindcss/vite'], '^4.3.3')
    assert.equal(manifest.devDependencies.autoprefixer, undefined)
    assert.equal(manifest.devDependencies.postcss, undefined)
  }

  for (const viteConfig of [
    appViteConfig,
    designSystemViteConfig,
    generatedViteConfig
  ]) {
    assert.match(viteConfig, /from '@tailwindcss\/vite'/u)
    assert.doesNotMatch(viteConfig, /from 'tailwindcss'/u)
  }

  for (const styles of [appStyles, generatedStyles]) {
    assert.match(styles, /@import 'tailwindcss';/u)
    assert.match(styles, /@config '\.\.\/tailwind\.config\.js';/u)
    assert.match(styles, /@source inline\('h-8'\);/u)
    assert.doesNotMatch(styles, /@tailwind/u)
  }

  assert.equal(
    fs.existsSync(
      path.join(repositoryRoot, 'apps/asyra-design/postcss.config.js')
    ),
    false
  )
  assert.equal(
    fs.existsSync(
      path.join(repositoryRoot, 'packages/design-system/postcss.config.js')
    ),
    false
  )
  assert.equal(
    fs.existsSync(
      path.join(
        repositoryRoot,
        'create-app/asyra-design/template/postcss.config.js'
      )
    ),
    false
  )
})

test('collaboration follows the shared TypeScript library build convention', () => {
  const collaboration = readJSON('packages/collaboration/package.json')
  const collaborationTypeScript = readJSON(
    'packages/collaboration/tsconfig.json'
  )
  const factory = readJSON('packages/factory/package.json')
  const factoryTypeScript = readJSON('packages/factory/tsconfig.json')

  assert.equal(
    collaboration.scripts['build:collaboration'],
    factory.scripts['build:factory']
  )
  assert.deepEqual(
    collaborationTypeScript.compilerOptions,
    factoryTypeScript.compilerOptions
  )
  assert.deepEqual(collaborationTypeScript.include, factoryTypeScript.include)
  assert.deepEqual(collaborationTypeScript.exclude, factoryTypeScript.exclude)
})

test('AI agent runtime isolates optional adapters behind explicit public entries', () => {
  const manifestPath = path.join(
    repositoryRoot,
    'packages/ai-agent-runtime/package.json'
  )

  assert.ok(
    fs.existsSync(manifestPath),
    '@asyra/ai-agent-runtime must have a workspace manifest'
  )

  const runtime = readJSON('packages/ai-agent-runtime/package.json')
  const runtimeTypeScript = readJSON('packages/ai-agent-runtime/tsconfig.json')
  const app = readJSON('apps/asyra-design/package.json')
  const factory = readJSON('packages/factory/package.json')
  const factoryTypeScript = readJSON('packages/factory/tsconfig.json')
  const turbo = readJSON('turbo.json')

  assert.equal(runtime.name, '@asyra/ai-agent-runtime')
  assert.match(runtime.version, /^\d+\.\d+\.\d+$/u)
  assert.equal(runtime.main, 'dist/index.js')
  assert.equal(runtime.types, 'dist/index.d.ts')
  assert.equal(
    runtime.scripts['build:ai-agent-runtime'],
    factory.scripts['build:factory']
  )
  assert.deepEqual(runtime.dependencies ?? {}, {})
  assert.deepEqual(runtime.peerDependencies, { lodash: '^4.18.1' })
  assert.deepEqual(runtime.peerDependenciesMeta, { lodash: { optional: true } })
  assert.equal(runtime.devDependencies.lodash, runtime.peerDependencies.lodash)
  assert.equal(app.dependencies.lodash, runtime.peerDependencies.lodash)
  const entries = {
    '.': 'index',
    './node': 'node/index',
    './schema': 'schema/index'
  }
  const exports = {}
  const paths = {}

  for (const [subpath, entry] of Object.entries(entries)) {
    exports[subpath] = {
      types: `./dist/${entry}.d.ts`,
      import: `./dist/${entry}.js`,
      default: `./dist/${entry}.js`
    }
    paths[runtime.name + subpath.slice(1)] = [`./src/${entry}.ts`]
    assert.ok(
      fs.existsSync(
        path.join(
          repositoryRoot,
          'packages/ai-agent-runtime/src',
          `${entry}.ts`
        )
      ),
      `${subpath} must have a current source entry`
    )
  }

  assert.deepEqual(runtime.exports, exports)
  assert.deepEqual(runtime.typesVersions, {
    '*': { node: ['dist/node/index.d.ts'], schema: ['dist/schema/index.d.ts'] }
  })
  assert.deepEqual(runtimeTypeScript.compilerOptions, {
    ...factoryTypeScript.compilerOptions,
    lib: ['ES2022', 'DOM'],
    paths
  })
  assert.deepEqual(runtimeTypeScript.include, factoryTypeScript.include)
  assert.deepEqual(runtimeTypeScript.exclude, factoryTypeScript.exclude)
  assert.equal(
    app.dependencies['@asyra/ai-agent-runtime'],
    'workspace:*',
    'Asyra Design must opt into the optional workspace runtime explicitly'
  )
  assert.deepEqual(
    turbo.tasks['@asyra/ai-agent-runtime#build:ai-agent-runtime']?.dependsOn,
    []
  )
  assert.ok(
    turbo.tasks['@asyra/asyra-design#react:build']?.dependsOn.includes(
      '@asyra/ai-agent-runtime#build:ai-agent-runtime'
    )
  )
})

test('root app commands are scoped by app and purpose', () => {
  const rootScripts = readJSON('package.json').scripts
  const appCommands = {
    'asyra-design': ['@asyra/asyra-design', 'start', 'test:local', 'test:ci'],
    'asyra-framework-site': [
      '@asyra/asyra-framework-site',
      'dev',
      'test:local',
      'test:ci'
    ],
    'asyra-sim': ['@asyra/asyra-sim', 'dev', 'test:local', 'test:ci'],
    'asyra-fieldscope': [
      '@asyra/asyra-fieldscope',
      'dev',
      'test:local',
      'test:ci'
    ],
    'starter-app': ['@asyra/starter-app', 'dev', 'test:local', 'test:ci']
  }

  for (const [
    app,
    [workspace, startTask, localTestTask, ciTestTask]
  ] of Object.entries(appCommands)) {
    assert.ok(rootScripts[`start:${app}`], `missing start:${app}`)
    assert.ok(rootScripts[`test:${app}`], `missing test:${app}`)
    assert.ok(rootScripts[`test:${app}:ci`], `missing test:${app}:ci`)
    assert.ok(rootScripts[`lint:${app}`], `missing lint:${app}`)
    assert.ok(rootScripts[`test:e2e:${app}`], `missing test:e2e:${app}`)
    assert.equal(
      rootScripts[`start:${app}`],
      `yarn workspace ${workspace} ${startTask}`
    )
    assert.equal(
      rootScripts[`test:${app}`],
      `yarn workspace ${workspace} ${localTestTask}`
    )
    assert.equal(
      rootScripts[`test:${app}:ci`],
      `yarn workspace ${workspace} ${ciTestTask}`
    )
    if (app === 'asyra-design') {
      assert.equal(rootScripts[`lint:${app}`], 'yarn eslint apps/asyra-design')
      assert.equal(
        rootScripts[`test:e2e:${app}`],
        'yarn workspace @asyra/asyra-design test:e2e'
      )
    } else {
      assert.equal(
        rootScripts[`lint:${app}`],
        `yarn workspace ${workspace} lint`
      )
      assert.equal(
        rootScripts[`test:e2e:${app}`],
        `yarn workspace ${workspace} test:e2e`
      )
    }
  }

  const simRunner = readText('apps/asyra-sim/scripts/run-e2e.mjs')

  assert.match(simRunner, /process\.argv\.length === 2/)
  assert.match(simRunner, /run-e2e-ci\.mjs/)
  assert.match(
    simRunner,
    /require\.resolve\('@playwright\/test\/cli'\),\s*'test',\s*\.\.\.process\.argv\.slice\(2\)/
  )
  assert.ok(
    readJSON('scripts/ci-relationships.json').registeredScriptTests.includes(
      'apps/asyra-sim/scripts/__tests__/e2e-ci-groups.test.mjs'
    )
  )
  for (const script of [
    'test',
    'test:local',
    'test:ci',
    'test:e2e',
    'lint:ci',
    'dev:all'
  ]) {
    assert.equal(
      rootScripts[script],
      undefined,
      `ambiguous root script remains: ${script}`
    )
  }

  assert.equal(rootScripts.lint, 'eslint .')
  assert.equal(rootScripts['lint:workspaces:ci'], undefined)
})

test('workspace version planning materializes release ranges without changing files', () => {
  const factoryManifest = readJSON('packages/factory/package.json')
  const dependencyVersion = factoryManifest.version

  assert.equal(
    resolveWorkspaceDependencyRange({
      environment: 'prod',
      dependencyVersion
    }),
    `^${dependencyVersion}`
  )
  assert.equal(
    resolveWorkspaceDependencyRange({
      environment: 'dev',
      dependencyVersion
    }),
    'workspace:*'
  )
  assert.equal(
    resolveWorkspaceDependencyRange({
      environment: 'release',
      dependencyVersion
    }),
    dependencyVersion
  )

  const plan = createWorkspaceVersionPlan({
    rootDirectory: repositoryRoot,
    environment: 'release'
  })
  const appManifest = readJSON('apps/asyra-design/package.json')
  const collaborationManifest = readJSON('packages/collaboration/package.json')
  const appUpdate = plan.find(
    ({ packageName }) => packageName === '@asyra/asyra-design'
  )
  const collaborationUpdate = plan.find(
    ({ packageName }) => packageName === '@asyra/collaboration'
  )

  assert.equal(appManifest.dependencies['@asyra/collaboration'], 'workspace:*')
  assert.equal(
    appUpdate?.manifest.dependencies['@asyra/collaboration'],
    collaborationManifest.version
  )
  assert.equal(
    appUpdate?.manifest.devDependencies['@asyra/factory'],
    factoryManifest.version
  )
  assert.equal(
    collaborationUpdate?.manifest.dependencies['@asyra/factory'],
    factoryManifest.version
  )
})

test('build execution counter includes nested local and CI task starts', () => {
  const outer =
    '@asyra/utils:build:utils: cache bypass, force executing a6eb2e98342a9a8d'
  const nestedLocal = `@asyra/starter-app:react:build: ${outer}`
  const nestedCi =
    '@asyra/starter-app:react:build: ::group::@asyra/utils:build:utils'

  assert.equal(countUtilsBuildExecutions(`${outer}\n${nestedLocal}`), 2)
  assert.equal(countUtilsBuildExecutions(`${outer}\n${nestedCi}`), 2)
  assert.equal(countUtilsBuildExecutions(outer), 1)
})

test('a timed-out build command terminates its descendant process', async () => {
  let failure

  try {
    await runOwnedBuildCommand(
      'sh',
      ['-c', 'sleep 30 & echo "descendant=$!"; wait'],
      { githubActions: false, timeoutMs: 100 }
    )
  } catch (error) {
    failure = error
  }

  assert.match(failure?.message ?? '', /timed out/u)
  const descendantPid = Number(failure.output.match(/descendant=(\d+)/u)?.[1])

  assert.ok(Number.isInteger(descendantPid) && descendantPid > 0)
  let status = ''

  for (let attempt = 0; attempt < 20; attempt += 1) {
    status = spawnSync('ps', ['-o', 'stat=', '-p', String(descendantPid)], {
      encoding: 'utf8'
    }).stdout.trim()
    if (status === '' || status.startsWith('Z')) {
      break
    }

    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  assert.ok(status === '' || status.startsWith('Z'), status)
})
