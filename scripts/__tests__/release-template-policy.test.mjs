import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

test('generated template smoke build resolves tooling through its synchronized canonical app', () => {
  const buildReleaseTemplate = readFileSync(
    path.join(repositoryRoot, 'scripts/build-release-template.js'),
    'utf8'
  )

  assert.match(
    buildReleaseTemplate,
    /const sourceRoot = path\.resolve\(repositoryRoot, releaseConfig\.src\)/
  )
  assert.match(
    buildReleaseTemplate,
    /const sourceConfigPath = path\.join\(sourceRoot, releaseConfig\.buildConfig\)/
  )
  assert.match(
    buildReleaseTemplate,
    /'build',\s+templateRoot,\s+'--config',\s+sourceConfigPath/
  )
})

test('release template exposes a non-mutating synchronization check', () => {
  const manifest = JSON.parse(
    readFileSync(path.join(repositoryRoot, 'package.json'), 'utf8')
  )
  const releaseTemplate = readFileSync(
    path.join(repositoryRoot, 'scripts/release-template.js'),
    'utf8'
  )

  assert.equal(
    manifest.scripts['release:app:check'],
    'node scripts/release-template.js --check'
  )
  assert.match(
    releaseTemplate,
    /const DEST_DIR = CHECK \? CHECK_DIRECTORY : CONFIGURED_DEST_DIR/
  )
})

test('general README checks do not force a selected app template to synchronize', () => {
  const manifest = JSON.parse(
    readFileSync(path.join(repositoryRoot, 'package.json'), 'utf8')
  )
  const command = manifest.scripts['docs:readme:check']

  assert.match(command, /docs:readme:packages:check/u)
  assert.match(command, /docs:readme:validate/u)
  assert.match(command, /docs:public:check/u)
  assert.doesNotMatch(command, /release:app:check|--prod=/u)
})

test('release template cleanup handles ignored files and directories', () => {
  const releaseTemplate = readFileSync(
    path.join(repositoryRoot, 'scripts/release-template.js'),
    'utf8'
  )

  assert.match(releaseTemplate, /\{\s+nodir: true,\s+dot: true\s+\}/)
  assert.match(releaseTemplate, /\{\s+onlyDirectories: true,\s+dot: true\s+\}/)
  assert.match(
    releaseTemplate,
    /const isIgnoredComparisonDirectory = \(name\) =>/
  )
  assert.match(releaseTemplate, /\/\^\\\..\+-data\$\/u\.test\(name\)/)
})

test('Asyra Design release template retains only active drawing fixtures', () => {
  const config = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'release-configs/asyra-design.json'),
      'utf8'
    )
  )

  assert.equal(config.cleanFiles.includes('visual-review-records'), true)

  for (const requiredPath of [
    'test-data/ai-drawing/detailed-tabby.ts',
    'test-data/ai-drawing/maximum-tabby-polygon.svg'
  ]) {
    assert.equal(
      existsSync(path.join(repositoryRoot, 'apps/asyra-design', requiredPath)),
      true,
      requiredPath
    )
  }
})

test('Asyra Design excludes repository-only fixtures and live benchmarks from the template', () => {
  const config = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'release-configs/asyra-design.json'),
      'utf8'
    )
  )
  const canonicalFixture = path.join(
    repositoryRoot,
    'apps/asyra-design/samples/crdt-7076/action-batch.json'
  )

  assert.equal(existsSync(canonicalFixture), true)
  const manifest = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'apps/asyra-design/package.json'),
      'utf8'
    )
  )

  assert.equal(
    manifest.scripts['test:live:taipei-101'],
    'node test-data/ai-drawing/taipei-101-live.mjs'
  )
  assert.ok(config.cleanFiles.includes('test-data/ai-drawing'))
  assert.ok(
    config.cleanFiles.includes('__tests__/taipei-101-live-contract.test.mjs')
  )
  assert.deepEqual(config.removeScripts, [
    'generate:crdt-7076-document',
    'test:e2e:crdt-7076',
    'test:e2e:collaboration',
    'prepare:e2e:endpoint-performance',
    'test:e2e:crdt-endpoint-performance',
    'test:e2e:ai-attribution:16',
    'test:e2e:ai-attribution:16-reduced-motion',
    'test:e2e:ai-attribution:1280',
    'test:e2e:ai-attribution:maximum',
    'test:e2e:ai-crdt-activity:16',
    'test:e2e:ai-crdt-attribution:1280',
    'test:e2e:ai-crdt-attribution:320',
    'test:e2e:ai-crdt-video',
    'test:live:taipei-101',
    'test:knowledge-evidence',
    'test:drawing',
    'test:consultation',
    'test:knowledge-sources',
    'test:knowledge-dom',
    'test:knowledge-server'
  ])
  const generated = JSON.parse(
    readFileSync(path.join(repositoryRoot, config.dest, 'package.json'), 'utf8')
  )

  for (const name of config.removeScripts) {
    assert.ok(manifest.scripts[name], name)
    assert.equal(generated.scripts[name], undefined, name)
  }

  const published = { ...manifest.scripts, ...config.scriptOverrides }

  for (const name of config.removeScripts) {
    Reflect.deleteProperty(published, name)
  }

  for (const entry of ['test:ci', 'test:local']) {
    for (const call of published[entry].split(' && ')) {
      const name = call.replace(/^npm run /, '')

      assert.ok(published[name], call)
      const files = published[name]
        .split(/\s+/u)
        .filter(
          (file) =>
            file.includes('.test.') &&
            !config.removeScriptArguments[name]?.includes(file)
        )

      if (name.startsWith('test:')) {
        assert.ok(files.length, name)
      }

      for (const file of files) {
        assert.ok(
          !config.cleanFiles.some(
            (path) => file === path || file.startsWith(path + '/')
          ),
          file
        )
      }
    }
  }

  for (const [name, removed] of Object.entries(config.removeScriptArguments)) {
    const retained = Object.values(generated.scripts).join(' ').split(/\s+/u)

    assert.ok(manifest.scripts[name], name)

    for (const file of removed) {
      assert.equal(retained.includes(file), false, file)
    }
  }

  assert.equal(
    existsSync(
      path.join(
        repositoryRoot,
        'apps/asyra-design/test-data/ai-drawing/maximum-tabby-polygon.svg'
      )
    ),
    true
  )
})

test('Asyra Design canonical source excludes retired CRA and duplicate template artifacts', () => {
  const manifest = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'apps/asyra-design/package.json'),
      'utf8'
    )
  )
  const config = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'release-configs/asyra-design.json'),
      'utf8'
    )
  )

  assert.equal(manifest.dependencies?.['web-vitals'], undefined)
  assert.equal(manifest.dependencies?.['react-scripts'], undefined)
  assert.equal(config.readme, undefined)
  assert.equal(config.exampleEnvironment, undefined)

  for (const retiredPath of [
    'TEMPLATE.md',
    'public/logo512.png',
    'public/manifest.json',
    'src/logo.svg',
    'src/react-app-env.d.ts',
    'src/reportWebVitals.ts'
  ]) {
    assert.equal(
      existsSync(path.join(repositoryRoot, 'apps/asyra-design', retiredPath)),
      false,
      retiredPath
    )
  }

  assert.equal(
    existsSync(
      path.join(repositoryRoot, 'apps/asyra-design/src/animation/index.tsx')
    ),
    true,
    'the reserved animation source must remain available'
  )
})

test('canonical app supplies a public environment example', () => {
  assert.equal(
    existsSync(path.join(repositoryRoot, 'apps/asyra-design', '.env.example')),
    true
  )
})

test('canonical Asyra Design source uses workspace Framework dependencies during development', () => {
  const manifest = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'apps/asyra-design/package.json'),
      'utf8'
    )
  )
  const frameworkDependencies = Object.entries(
    manifest.dependencies ?? {}
  ).filter(([packageName]) => packageName.startsWith('@asyra/'))

  assert.ok(frameworkDependencies.length > 0)
  for (const [packageName, version] of frameworkDependencies) {
    assert.equal(version, 'workspace:*', packageName)
  }

  assert.equal(
    manifest.scripts?.typecheck,
    'tsc -p tsconfig.typecheck.json && tsc -p tsconfig.ai-server.json && tsc -p tsconfig.flow-proof.json'
  )

  const typecheckConfig = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'apps/asyra-design/tsconfig.typecheck.json'),
      'utf8'
    )
  )

  assert.equal(typecheckConfig.extends, './tsconfig.json')
  assert.ok(typecheckConfig.exclude.includes('src/**/__tests__/**'))
  assert.ok(typecheckConfig.exclude.includes('src/**/*.test.*'))
})
