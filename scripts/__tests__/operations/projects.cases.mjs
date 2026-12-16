import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import ts from 'typescript'
import { workspaceCatalog } from '../../workspace-catalog.mjs'
import { forbiddenSource } from '../../ci/operations/checkout-boundary.mjs'

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
)
  .split('\0')
  .filter(Boolean)

const read = (f) => fs.readFileSync(f, 'utf8')

const catalog = workspaceCatalog('.')

const manual = (file) =>
  forbiddenSource(file) ||
  /-production-(bundle|exclusion)\.test\./.test(file) ||
  /\.(manual|profile)\.test\./.test(file)

const parse = (file) => {
  const project = ts.getParsedCommandLineOfConfigFile(
    path.resolve(file),
    {},
    ts.sys
  )

  assert.deepEqual(project.errors, [], file)

  return project.fileNames
    .map((f) => path.relative('.', f))
    .filter((f) => files.includes(f))
    .sort()
}

test('manual and performance roots are checked only by their dedicated type projects', () => {
  const bad = []

  for (const { dir } of catalog) {
    if (!files.includes(dir + '/tsconfig.json')) {
      continue
    }

    for (const name of files.filter(
      (name) =>
        path.dirname(name) === dir &&
        /^tsconfig(?:\.(?:ai-server|ai-source-tests|conversation-verification|flow-proof|pen-handoff|build|typecheck))?\.json$/.test(
          path.basename(name)
        )
    )) {
      bad.push(...parse(name).filter(manual))
    }
  }

  assert.deepEqual(bad, [])
  for (const [name, suffix] of [
    ['asyra-sim', 'manual'],
    ['asyra-fieldscope', 'profiles'],
    ['asyra-framework-site', 'manual']
  ]) {
    const dir = 'apps/' + name + '/'
    const expected = files
      .filter(
        (f) =>
          f.startsWith(dir) &&
          (/\.(?:manual|profile)\.test\.ts$/.test(f) ||
            (name === 'asyra-framework-site' &&
              f.startsWith(dir + '__tests__/') &&
              f.endsWith('.test.mjs') &&
              forbiddenSource(f) &&
              !f.includes('/e2e/') &&
              !f.endsWith('/visual-output-paths.test.mjs')))
      )
      .sort()

    assert.ok(expected.length)
    const settings = dir + 'tsconfig.' + suffix + '.json'
    const scripts = JSON.parse(read(dir + 'package.json')).scripts

    assert.equal(
      scripts['typecheck:' + suffix],
      'tsc -p tsconfig.' + suffix + '.json --noEmit'
    )
    assert.deepEqual(
      parse(settings).filter((f) => !f.endsWith('.d.ts')),
      expected
    )
  }
})
test('the immutable tree reproduces TypeScript membership and rejects missing and newly forbidden roots', async () => {
  const { projectFiles } = await import('../../ci/operations/projects.mjs')
  const snapshot = projectFiles(files, read)

  for (const file of [
    '../escape',
    'app//nested',
    './file.ts',
    'a/../b',
    'a\\b'
  ]) {
    assert.throws(() => projectFiles([file], read), /Invalid path/)
  }

  for (const { dir } of catalog) {
    const config = dir + '/tsconfig.json'

    if (!files.includes(config)) {
      continue
    }

    assert.deepEqual(snapshot(config).roots, parse(config), config)
  }

  const data = {
    'tsconfig.json': '{"include":["src/**/*.ts"]}',
    'tsconfig.check.json': '{"extends":"./tsconfig.json"}',
    'src/first.ts': '',
    'src/nested/new.ts': '',
    'src/other.js': ''
  }
  const result = projectFiles(
    Object.keys(data),
    (name) => data[name]
  )('tsconfig.check.json')

  assert.deepEqual(result.roots, ['src/first.ts', 'src/nested/new.ts'])
  assert.deepEqual(result.configs, ['tsconfig.check.json', 'tsconfig.json'])
  delete data['tsconfig.json']
  assert.throws(() =>
    projectFiles(Object.keys(data), (name) => data[name])('tsconfig.check.json')
  )
  data['tsconfig.json'] = '{"files":["e2e/one.spec.ts"]}'
  data['e2e/one.spec.ts'] = ''
  assert.throws(
    () =>
      projectFiles(
        Object.keys(data),
        (name) => data[name]
      )('tsconfig.check.json'),
    /Forbidden/
  )
})

test('module declaration selection belongs to the compiler project and never falls through to the live tree', async () => {
  const { projectFiles } = await import('../../ci/operations/projects.mjs')
  const data = {
    'tsconfig.json':
      '{"include":["src"],"compilerOptions":{"module":"ESNext","moduleResolution":"Bundler"}}',
    'src/a.ts': '',
    'data.mjs': '',
    'data.d.mts': '',
    'local.d.cts': '',
    'local.cjs': '',
    'value.ts': '',
    'value.js': ''
  }

  const load = () =>
    projectFiles(Object.keys(data), (name) => data[name])('tsconfig.json')

  const prior = load()

  assert.equal(prior.relativeModule('src/a.ts', '../data.mjs'), 'data.d.mts')
  assert.equal(prior.relativeModule('src/a.ts', '../local.cjs'), 'local.d.cts')
  assert.equal(prior.relativeModule('src/a.ts', '../value.js'), 'value.ts')
  delete data['data.d.mts']
  assert.equal(load().relativeModule('src/a.ts', '../data.mjs'), 'data.mjs')
  assert.equal(prior.relativeModule('src/a.ts', '../data.mjs'), 'data.d.mts')
  data['data.mts'] = ''
  assert.equal(load().relativeModule('src/a.ts', '../data.mjs'), 'data.mts')
  const blocked = projectFiles(
    Object.keys(data),
    (name) => data[name],
    (name) => name === 'data.mts'
  )('tsconfig.json')

  assert.throws(
    () => blocked.relativeModule('src/a.ts', '../data.mjs'),
    /Forbidden/
  )
})
