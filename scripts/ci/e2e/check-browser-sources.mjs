import fs from 'node:fs'
import path from 'node:path'
import { ESLint } from 'eslint'
import { sharedLintConfig } from '../../../eslint.config.js'
import {
  discoverDependencies,
  validateSourceImports
} from '../../deps-validate.js'
import { repositoryFiles } from '../cadence-inventory.mjs'
import { browserSource } from '../source-test-policy.cjs'

if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
  throw new Error('Browser source checks require an explicit browser run')
}

const root = process.cwd()
const { workspaces, setupError } = await discoverDependencies(root)

if (setupError || !workspaces.length) {
  throw new Error(setupError ?? 'No workspaces')
}

const names = new Set(workspaces.map((w) => w.name))
const owners = new Map(
  workspaces.map((w) => [path.relative(root, w.directory), w])
)
const files = repositoryFiles().filter(
  (file) =>
    browserSource(file) &&
    /\.[cm]?[tj]sx?$/.test(file) &&
    !file.startsWith('create-app/')
)

if (!files.length) {
  throw new Error('No browser sources')
}

const lint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: sharedLintConfig,
  globInputPaths: false
})
const fixtures = files.filter((file) => file.startsWith('fixtures/'))
const results = await lint.lintFiles(
  files.filter((file) => !file.startsWith('fixtures/'))
)

if (fixtures.length) {
  const projectLint = new ESLint({ globInputPaths: false })

  results.push(...(await projectLint.lintFiles(fixtures)))
}

const actual = new Set(
  results.map((result) => path.relative(root, result.filePath))
)

if (actual.size !== files.length || files.some((file) => !actual.has(file))) {
  throw new Error('Incomplete browser lint selection')
}

if (results.some((result) => result.errorCount || result.warningCount)) {
  console.log((await lint.loadFormatter('stylish')).format(results))
}

if (results.some((result) => result.errorCount)) {
  throw new Error('Browser lint failed')
}

for (const file of files) {
  const owner = owners.get(file.split('/').slice(0, 2).join('/'))

  if (!owner) {
    continue
  }

  const missing = validateSourceImports({
    ...owner,
    workspaceName: owner.name,
    workspaceNames: names,
    relativeFile: path.relative(owner.directory, file),
    source: fs.readFileSync(file, 'utf8')
  })

  if (missing.length) {
    throw new Error(
      'Missing browser dependencies - ' + file + ' - ' + missing.join(', ')
    )
  }
}

console.log('Checked ' + files.length + ' browser sources')
