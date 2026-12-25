import { validateSourceImports } from '../../../scripts/deps-validate.js'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import ts from 'typescript'
import { appDirectory } from './playwright-discovery.mjs'

const directory = path.join(appDirectory, 'e2e')

test('Browser handoff compiles the pen and conversation consumers and their declaration', () => {
  const config = ts.getParsedCommandLineOfConfigFile(
    path.join(appDirectory, 'tsconfig.browser-handoff.json'),
    {},
    ts.sys
  )

  assert.deepEqual(config.errors, [])
  for (const file of [
    '../src/types.d.ts',
    'pen-tool.spec.ts',
    'properties.spec.ts',
    'rectangle-handoff.spec.ts',
    'tool-shortcut-handoff.spec.ts',
    'conversation-provider-handoff.spec.ts',
    'design-construction.spec.ts',
    'ai-repeated-detail.spec.ts',
    'crdt-endpoint-performance.spec.ts'
  ]) {
    assert.ok(config.fileNames.includes(path.resolve(directory, file)), file)
  }

  const program = ts.createProgram(config.fileNames, config.options)
  const diagnostics = ts.getPreEmitDiagnostics(program)

  assert.equal(
    diagnostics.length,
    0,
    ts.formatDiagnostics(diagnostics, {
      getCurrentDirectory: () => appDirectory,

      getCanonicalFileName: (file) => file,

      getNewLine: () => '\n'
    })
  )
})

test('Formal browser suites do not enable live model inference', () => {
  for (const file of readdirSync(directory, { recursive: true })) {
    if (/\.(test|spec)\.(ts|tsx|mjs)$/.test(file)) {
      assert.doesNotMatch(
        readFileSync(path.join(directory, file), 'utf8'),
        /process\.env\.(E2E_LOCAL_AI|LOCAL_AI_DISCOVERY_PROBE)\b/,
        file
      )
    }
  }
})

test('validates browser helpers against runtime and development dependencies', () => {
  const directory = appDirectory
  const manifest = JSON.parse(
    readFileSync(path.join(directory, 'package.json'), 'utf8')
  )
  const dependencies = Object.keys(manifest.dependencies)
  const devDependencies = Object.keys(manifest.devDependencies)
  const workspaceNames = new Set([...dependencies, ...devDependencies])

  assert.ok(manifest.dependencies['@asyra/reactive-events'])
  assert.equal(manifest.devDependencies['@asyra/reactive-events'], undefined)
  assert.ok(manifest.devDependencies['@asyra/render-engine-pixi'])
  assert.equal(manifest.dependencies['@asyra/render-engine-pixi'], undefined)
  for (const relativeFile of [
    'e2e/hierarchy-handoff-probe.ts',
    'e2e/fixtures/__tests__/render-engine-access.ts'
  ]) {
    assert.deepEqual(
      validateSourceImports({
        workspaceName: manifest.name,
        relativeFile,
        source: readFileSync(path.join(directory, relativeFile), 'utf8'),
        dependencies,
        devDependencies,
        workspaceNames
      }),
      []
    )
  }
})

test('README evidence is captured before geometry mutations', () => {
  const spec = readFileSync(
    path.join(directory, 'crdt-7076-render.spec.ts'),
    'utf8'
  )
  const capture = spec.indexOf("testInfo.outputPath('crdt-7076-render.png')")

  assert.ok(capture >= 0 && capture < spec.indexOf('const moved ='))
})
