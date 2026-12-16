import fs from 'node:fs'
import { isDeepStrictEqual as same } from 'node:util'
import { runtime } from './check-reuse.cjs'
import { projectInput } from './project-inputs.cjs'
import { reviewRevisionInputs } from '../__tests__/source-audits.cjs'
import {
  modifiedFiles,
  modifiedTests,
  projectable,
  revisionInputs,
  sameRevisionSeries
} from './revision-groups.cjs'
import policy from '../ci-relationships.json' with { type: 'json' }
import path from 'node:path'
import { checkImportRoots } from './test-import-checks.mjs'
import { checkTestSource } from './test-source-checks.cjs'
import { executableLinks } from './source-test-links.mjs'
import {
  commandInventory,
  sourceTaskIds,
  shellCommands,
  unboundedNodeTests
} from './command-inventory.mjs'
import { browserSource, forbiddenSource } from './source-test-policy.cjs'
import { repositoryFiles, testInventory } from './cadence-inventory.mjs'
import { workspaceCatalog } from '../workspace-catalog.mjs'

const extensions = [
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '/index.ts',
  '/index.tsx',
  '/index.js'
]
const wrapper = /\.(?:sh|py)$/

function wrapperCommands(file, text) {
  if (file.endsWith('.sh')) {
    return text
      .replace(/\\\n/g, ' ')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
  }

  // Python supervisors pass argument lists or shell strings to subprocess.
  return [
    ...text.matchAll(
      /\b(?:subprocess\.(?:run|Popen|call|check_call|check_output)|os\.system)\(\s*(\[[^\]]*\]|'[^']*'|"[^"]*")/g
    )
  ].map(([, args]) =>
    [...args.matchAll(/(['"])(.*?)\1/g)].map(([, , arg]) => arg).join(' ')
  )
}

const localCode = /\.[cm]?[jt]sx?$/

export function reviewSourceTests(
  entries,
  { sources, roots, packages, paths, taskIds, matrix, reviewTests = [] } = {}
) {
  const names = new Set(sources ? sources.keys() : (paths ?? repositoryFiles()))

  const read = (file) =>
    sources ? sources.get(file) : fs.readFileSync(file, 'utf8')

  const owners =
    packages ??
    (sources
      ? []
      : workspaceCatalog(process.cwd()).map((item) => ({
          ...item,
          directory: item.dir
        })))
  const byName = new Map(owners.map((w) => [w.name, w]))
  const blocked = new Set(
    entries.filter((row) => row.pullRequest === 'none').map((row) => row.file)
  )
  const pending = new Set(reviewTests)
  const reviewedTests = []
  const testFiles = new Set(entries.map((row) => row.file))

  const fromTest = (route) => route.some((f) => testFiles.has(f))

  const nested = new Map(
    entries.filter((row) => row.via).map((row) => [row.file, row.via])
  )
  const inputs =
    roots ??
    entries
      .filter(
        (row) =>
          ['affected', 'edited'].includes(row.pullRequest) &&
          !row.via &&
          localCode.test(row.file)
      )
      .map((row) => row.file)
  const definitions = sources
    ? owners
    : [{ directory: '.', ...JSON.parse(read('package.json')) }, ...owners]
  // Helpers can add type-only and CLI references without editing their
  // importing test. Follow the active driver and launcher roots in that case.
  const changedHelper = reviewTests.some(
    (file) => localCode.test(file) && !testFiles.has(file)
  )
  const trees = checkImportRoots(
    new Set(
      changedHelper ? inputs : inputs.filter((file) => pending.has(file))
    ),
    read
  )
  const commands = commandInventory(definitions)
  const tasks = new Map(commands.map((row) => [row.id, row]))
  const seenTasks = new Set()
  const files = new Set()
  const violations = []

  const reject = (route) => violations.push(route.join(' -> '))

  const resolve = (name) => {
    const base = name.replace(/\.[cm]?js$/, '')
    const match = extensions
      .map((ext) => base + ext)
      .find((f) => names.has(f) || blocked.has(f))

    return names.has(name) ? name : (match ?? name)
  }

  function visitCommand(id, route) {
    if (seenTasks.has(id)) {
      return
    }

    const row = tasks.get(id)

    if (!row) {
      return
    }

    seenTasks.add(id)
    const chain = [...route, id]

    if (row.risks.length || /(?:#test:e2e|#test:workspaces:)/.test(id)) {
      reject(chain)
    }

    inspectShell(row.command, row.directory, row.directory, chain)
    for (const next of row.calls) {
      visitCommand(next, chain)
    }
  }

  function inspectShell(command, cwd, directory, chain) {
    for (const words of shellCommands(command)) {
      inspectCommand(words, cwd, directory, chain)
    }
  }

  function inspectCommand(words, cwd, directory, chain) {
    if (
      /^(?:.*\/)?(?:ba|z)?sh$/.test(words[0]) &&
      words[1] === '-c' &&
      words[2]
    ) {
      inspectShell(words[2], cwd, directory, chain)

      return
    }

    const text = words.join(' ')

    // ESLint reads its targets as data. Custom configs and preload modules
    // still execute and must be traversed as code.
    if (
      /^(?:(?:yarn|npx) |node (?:\.\.\/)*node_modules\/eslint\/bin\/)?eslint(?:\.js)?(?:\s|$)/.test(
        text
      )
    ) {
      for (const [, config] of text.matchAll(
        /(?:--config|-c|--require|--import)[= ](\S+)/g
      )) {
        inspectCommand(['node', config], cwd, directory, chain)
      }

      return
    }

    if (
      fromTest(chain) &&
      (unboundedNodeTests(words) ||
        words.some((word) =>
          /(?:^|\/)vitest(?:\.mjs|\/dist\/cli\.js)?$/.test(word)
        ))
    ) {
      reject([...chain, text])
    }

    if (
      /\b(?:playwright(?:\s+test)?|test:e2e\b|test:workspaces:|vitest.*--mode[= ]native|turbo run test\b)/.test(
        text
      )
    ) {
      reject([...chain, text])
    }

    for (const [i, word] of words.entries()) {
      const token = word
        .replace(
          /^--(?:import|require|loader|experimental-loader|config|test-reporter)=/,
          ''
        )
        .replace(/^['"]|['"]$/g, '')

      if (['yarn', 'npm', 'pnpm'].includes(token)) {
        let j = i + 1
        let owner = cwd

        if (words[j] === '--cwd') {
          owner = path.join(owner, words[j + 1] ?? '.')
          j += 2
        }

        if (words[j] === 'workspace') {
          owner = byName.get(words[j + 1])?.directory
          j += 2
        }

        if (words[j] === 'run') {
          j++
        }

        if (owner && words[j]) {
          const hooks = token === 'npm' ? ['pre', '', 'post'] : ['']

          for (const prefix of hooks) {
            visitCommand(owner + '#' + prefix + words[j], chain)
          }
        }
      }

      if (
        (!localCode.test(token) && !wrapper.test(token)) ||
        token.includes('node_modules/')
      ) {
        continue
      }

      for (const dir of new Set([cwd, directory, '.'])) {
        const child = resolve(path.join(dir, token))

        // Importing the selection API is safe. Invoking its CLI dispatches
        // another registered group, which could include the caller itself.
        if (fromTest(chain) && child === 'scripts/run-repository-tests.mjs') {
          reject([...chain, child])
          break
        }

        if (blocked.has(child) || forbiddenSource(child) || names.has(child)) {
          follow(child, chain)
          break
        }
      }
    }
  }

  function follow(file, parents) {
    const chain = [...parents, file]

    const parent = parents.findLast((item) => testFiles.has(item))

    if (
      blocked.has(file) ||
      forbiddenSource(file) ||
      (testFiles.has(file) && nested.get(file) !== parent)
    ) {
      reject(chain)

      return
    }

    if (files.has(file) || (!localCode.test(file) && !wrapper.test(file))) {
      return
    }

    if (!names.has(file)) {
      if (!parents.length) {
        reject(chain)
      }

      return
    }

    files.add(file)
    for (const [child, via] of nested) {
      if (via === file) {
        follow(child, chain)
      }
    }

    const directory = path.dirname(file)
    const owner = owners.find((w) => file.startsWith(w.directory + '/'))
    const cwd = owner?.directory ?? '.'

    if (wrapper.test(file)) {
      for (const command of wrapperCommands(file, read(file))) {
        inspectShell(command, cwd, directory, chain)
      }

      if (pending.has(file) && testFiles.has(file)) {
        reviewedTests.push(file)
      }

      return
    }

    const inspect = (spec) => {
      const id = spec.split(/[?#]/)[0]

      if (id.startsWith('.')) {
        follow(resolve(path.join(directory, id)), chain)
      } else if (
        forbiddenSource(id) ||
        (fromTest(chain) && /^vitest\/(?:node|cli)(?:$|\/)/.test(id))
      ) {
        reject([...chain, id])
      } else if (id.startsWith('@asyra/')) {
        const key = id.split('/').slice(0, 2).join('/')
        const pkg = byName.get(key)
        const sub = '.' + id.slice(key.length)
        const entry = pkg?.manifest?.exports?.[sub]
        const target =
          typeof entry === 'string'
            ? entry
            : (entry?.import ??
              entry?.default ??
              (sub === '.' ? pkg?.manifest?.main : null))

        if (typeof target === 'string') {
          follow(
            resolve(
              path.join(pkg.directory, target.replace(/^(\.\/)?dist\//, 'src/'))
            ),
            chain
          )
        }
      }
    }

    for (const { specifier, argv, runner, read: input } of executableLinks(
      file,
      trees.get(file) ?? read(file),
      pending.has(file) && testFiles.has(file)
        ? (tree) => {
            checkTestSource(tree)
            reviewedTests.push(file)
          }
        : undefined
    )) {
      if (
        input &&
        (browserSource(input) ||
          browserSource(path.join(directory, input)) ||
          browserSource(path.join(cwd, input)))
      ) {
        reject([...chain, input])
      }

      if (runner && fromTest(chain)) {
        reject([...chain, runner])
      }

      if (specifier) {
        inspect(specifier)
      }

      if (argv?.length === 1) {
        inspectShell(argv[0], cwd, directory, chain)
      } else if (argv?.length) {
        inspectCommand(argv, cwd, directory, chain)
      }
    }
  }

  // A full inventory covers every ordinary command. Scope admission uses
  // the actual matrix, including the prerequisite builds selected by Turbo.
  const work =
    matrix ??
    (sources
      ? []
      : owners.map((w) => ({
          name: w.name,
          directory: w.directory,
          lintTask: 'lint',
          testTask: 'test:ci',
          lintSelection: { mode: w.scripts.lint ? 'full' : 'not-selected' },
          testSelection: {
            mode: w.scripts['test:ci'] ? 'full' : 'not-selected'
          }
        })))
  const selected = taskIds ?? sourceTaskIds(byName, work)
  const directories = new Set([
    ...work.map((w) => w.directory),
    ...selected.map((id) => id.split('#')[0])
  ])
  const configurations = [...names].filter(
    (file) =>
      directories.has(path.dirname(file)) &&
      /^(?:vite(?:st)?\.config|vitest\.setup)\.[cm]?[jt]s$/.test(
        path.basename(file)
      )
  )

  for (const file of [...inputs, ...configurations]) {
    follow(file, [])
  }

  for (const id of selected) {
    visitCommand(id, [])
  }

  return {
    configurations,
    reviewedTests: reviewedTests.sort(),
    tasks: [...seenTasks],
    roots: inputs,
    files: [...files],
    visited: files.size,
    violations: [...new Set(violations)]
  }
}

export function sourceBoundaryPlan(
  classification,
  entries,
  history,
  environment
) {
  const checks = classification.executionPlan.checks
  const shared = new Set(checks.repositoryScripts.tests ?? [])

  if (checks.naming?.mode === 'full') {
    for (const file of policy.namingTests) {
      shared.add(file)
    }
  }

  const active = classification.workspaceMatrix.filter(
    (w) => w.testSelection.mode !== 'not-selected'
  )
  const roots = entries
    .filter(
      (entry) =>
        shared.has(entry.file) ||
        (['affected', 'edited'].includes(entry.pullRequest) &&
          active.some((w) => entry.file.startsWith(w.directory + '/')))
    )
    .map((row) => row.file)

  const {
    identity,
    relationshipMapDigest,
    executionPlan: plan
  } = classification
  const via = new Map(
    entries.filter((row) => row.via).map((row) => [row.file, row.via])
  )

  const rootFor = (file) => via.get(file) ?? file

  const prior = history?.testReview
  const changes = history?.changes?.filter(projectInput) ?? []

  // The previous successful run checked the same roots and workspace tasks.
  // A changed test cannot import another test. Follow its entire new graph,
  // including subprocesses, without reopening unchanged sibling roots.
  if (
    prior &&
    identity &&
    identity.repository !== 'local' &&
    plan.cadence === 'change' &&
    !plan.localOnly &&
    environment &&
    environment === prior.environment &&
    same(prior.identity, history.identity) &&
    sameRevisionSeries(identity, prior.identity) &&
    relationshipMapDigest &&
    prior.relationshipMapDigest === relationshipMapDigest &&
    modifiedTests(history, changes) &&
    changes.every(
      (file) =>
        roots.includes(rootFor(file)) && plan.changedPaths.includes(file)
    )
  ) {
    return {
      roots: [...new Set(changes.map(rootFor))],
      reviewTests: changes,
      matrix: [],
      from: prior.identity
    }
  }

  return {
    roots,
    reviewTests: [...new Set([...plan.changedPaths, ...changes])],
    matrix: classification.workspaceMatrix
  }
}

export function requireSourceBoundary(classification, history) {
  const paths = repositoryFiles()
  const entries = testInventory(paths)
  const environment = runtime()
  const review = sourceBoundaryPlan(
    classification,
    entries,
    history,
    environment
  )
  const { violations, reviewedTests } = reviewSourceTests(entries, {
    ...review,
    paths
  })

  if (violations.length) {
    throw new Error('Forbidden PR execution path - ' + violations.join('\n'))
  }

  if (review.from && !same([...review.reviewTests].sort(), reviewedTests)) {
    throw new Error('Missing changed test review')
  }

  const changes = history?.changes?.filter(projectInput) ?? []
  const inputs =
    environment &&
    environment === history?.environment &&
    sameRevisionSeries(classification.identity, history.identity) &&
    projectable(changes) &&
    modifiedFiles(history, changes)
      ? reviewRevisionInputs(revisionInputs(changes))
      : []

  return {
    identity: classification.identity,
    ...(inputs.length ? { inputs } : {}),
    relationshipMapDigest: classification.relationshipMapDigest,
    environment,
    files: reviewedTests,
    ...(review.from ? { from: review.from } : {})
  }
}
