import path from 'node:path'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { catalogForFiles } from '../workspace-catalog.mjs'
import {
  browserLocal,
  browserLock,
  browserExternal,
  browserConsumers
} from './browser-inputs.mjs'
import { packageChange, isTestData } from './browser-routing.mjs'
import { gitSnapshot, parseTree } from './planning/trees.mjs'
import { digest } from './planning/identity.mjs'
import { testCadence } from '../ci-cadence.mjs'
import { visualReviewExamples } from '../visual-review-examples.mjs'

function runtime(file) {
  return (
    !browserLocal(file) &&
    !isTestData(file) &&
    (!/\.mdx?$/.test(file) ||
      file.startsWith('domain-knowledge/') ||
      file.includes('/knowledge/')) &&
    !/(?:^|\/)(?:__tests__|e2e|fixtures?|__fixtures__|__mocks__|test-utils)\//.test(
      file
    ) &&
    !/\.(?:test|spec|type-test)\.[cm]?[jt]sx?$/.test(file) &&
    !/\/playwright[.-]/.test(file)
  )
}

function productManifest(data) {
  if (!data) {
    return
  }

  const scripts = Object.fromEntries(
    Object.entries(data.scripts ?? {}).filter(([key]) =>
      /^(?:pre|post)?(?:build|react:build|start|dev|preview|test:e2e)(?:$|:)/.test(
        key
      )
    )
  )

  return { ...data, scripts }
}

function owners(files, read) {
  const catalog = catalogForFiles([...files], read)

  return new Map(
    catalog.map((entry) => [entry.name, { ...entry, directory: entry.dir }])
  )
}

function verifyVisualReview(changedPaths, files, head, read) {
  const guide = '.agents/skills/app-visual-review-sync/SKILL.md'

  if (
    !changedPaths.some(
      (file) => file === guide || /^apps\/[^/]+\/e2e\/.*\.spec\.ts$/.test(file)
    )
  ) {
    return
  }

  for (const { workspace, spec } of visualReviewExamples(read(guide))) {
    const owner = head.get(workspace)

    if (!owner || !files.has(owner.directory + '/' + spec)) {
      throw new Error(
        'Missing visual review spec - ' + workspace + ' - ' + spec
      )
    }
  }
}

export function browserOwners(root, { baseRevision, changedPaths }) {
  const git = (args, input) =>
    execFileSync('git', ['--no-replace-objects', ...args], {
      input,
      cwd: root,
      maxBuffer: 128 * 1024 * 1024
    })

  const files = new Set(
    git(['ls-files', '--cached', '--others', '--exclude-standard', '-z'])
      .toString()
      .split('\0')
      .filter(Boolean)
  )
  const gone = new Set(
    changedPaths.filter((f) => !fs.existsSync(path.join(root, f)))
  )

  for (const file of gone) {
    files.delete(file)
  }

  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

  const head = owners(files, read)

  verifyVisualReview(changedPaths, files, head, read)
  const tree = gitSnapshot(
    parseTree(git(['ls-tree', '-rz', '--full-tree', baseRevision])),
    { git }
  )
  const prior = new Set(tree.entries.keys())

  tree.prefetch(
    [...prior].filter((f) => /^(?:[^/]+\/){0,2}package\.json$/.test(f))
  )
  const base = owners(prior, tree.read)
  const consumers = new Map()
  const directories = new Map()

  for (const row of [...base.values(), ...head.values()]) {
    directories.set(row.directory, row)
    for (const dependency of row.dependencies) {
      if (!consumers.has(dependency)) {
        consumers.set(dependency, new Set())
      }

      consumers.get(dependency).add(row.name)
    }
  }

  const shared = new Set()
  const inputs = new Map()
  const direct = new Set()

  const isRuntime = (file) =>
    runtime(file) && !file.endsWith('/tsconfig.manual.json')

  const admit = (name, file, propagate, primary = false) => {
    const names = new Set([name])

    for (const target of names) {
      if (propagate) {
        for (const next of consumers.get(target) ?? []) {
          names.add(next)
        }
      }

      if (!head.has(target)) {
        continue
      }

      if (!inputs.has(target)) {
        inputs.set(target, new Set())
      }

      inputs.get(target).add(file)

      if (primary && name === target) {
        direct.add(target)
      }
    }
  }

  const relevant = new Set()

  for (const file of changedPaths) {
    if (
      browserLocal(file) &&
      !file.includes('/e2e/') &&
      !file.endsWith('.browser.spec.ts')
    ) {
      continue
    }

    const owner = directories.get(file.split('/').slice(0, 2).join('/'))

    if (owner && file === owner.directory + '/package.json') {
      const change = packageChange(
        productManifest(base.get(owner.name)?.manifest),
        productManifest(head.get(owner.name)?.manifest)
      )

      if (change === 'unchanged-manifest') {
        continue
      }
    }

    relevant.add(file)
    const consumer = owner && browserConsumers.has(owner.directory)
    const product = isRuntime(file)

    if (
      owner &&
      (product ||
        consumer ||
        isTestData(file) ||
        file.includes('/e2e/') ||
        file.endsWith('.browser.spec.ts') ||
        file.includes('/playwright.'))
    ) {
      admit(owner.name, file, product, product)
    }

    for (const row of head.values()) {
      if (
        browserExternal(file, row.directory) ||
        (file.startsWith('domain-knowledge/') &&
          row.directory === 'apps/asyra-design')
      ) {
        admit(row.name, file, product, product)
      }
    }
  }

  if (
    [...relevant].some(
      (file) =>
        [
          '.yarnrc.yml',
          'tsconfig.json',
          'package.json',
          'yarn.lock',
          'turbo.json'
        ].includes(file) || file.startsWith('.yarn/patches/')
    )
  ) {
    const rootNow = JSON.parse(read('package.json'))
    const rootThen = JSON.parse(tree.read('package.json'))
    const changedToolchain =
      ['.yarnrc.yml', 'tsconfig.json'].some((f) => relevant.has(f)) ||
      ['packageManager', 'engines'].some(
        (key) => digest(rootNow[key] ?? null) !== digest(rootThen[key] ?? null)
      )
    const before =
      prior.has('yarn.lock') && browserLock(tree.read('yarn.lock'), rootThen)
    const after =
      files.has('yarn.lock') && browserLock(read('yarn.lock'), rootNow)

    const turbo = (load, known) =>
      known.has('turbo.json') ? JSON.parse(load('turbo.json')) : {}

    const previous = turbo(tree.read, prior)
    const current = turbo(read, files)

    for (const owner of head.values()) {
      const { name, directory } = owner

      if (!testCadence.browser[directory] && !browserConsumers.has(directory)) {
        continue
      }

      const priorOwner = base.get(name)
      const left = before && priorOwner ? before(priorOwner) : null
      const right = after ? after(owner) : null

      const settings = ({ tasks = {}, ...rest }) => [
        rest,
        tasks[name + '#' + owner.buildTask] ?? null
      ]

      if (
        changedToolchain ||
        digest(left) !== digest(right) ||
        [...(left?.patches ?? []), ...(right?.patches ?? [])].some((f) =>
          relevant.has(f)
        ) ||
        digest(settings(previous)) !== digest(settings(current))
      ) {
        shared.add(name)
        if (!inputs.has(name)) {
          inputs.set(name, new Set())
        }
      }
    }
  }

  return { files, head, base, gone, shared, inputs, direct, isRuntime }
}
