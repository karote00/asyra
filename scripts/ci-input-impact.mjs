import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const scalar = (value) => (value.startsWith('"') ? JSON.parse(value) : value)

// Read only Yarn's generated top-level records and dependency edges. No YAML
// evaluation, tags or external parser is needed in the pre-install scope job.
export function readLockGraph(text) {
  const entries = new Map()
  let record
  let dependencies = false

  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) {
      continue
    }

    if (!line.startsWith(' ')) {
      if (!line.endsWith(':')) {
        throw new Error('Malformed Yarn lock record')
      }

      const key = scalar(line.slice(0, -1))

      record = { body: [], dependencies: [], keys: key.split(', ') }
      for (const descriptor of record.keys) {
        entries.set(descriptor, record)
      }

      dependencies = false
    } else {
      if (!record) {
        throw new Error('Yarn lock entry without owner')
      }

      record.body.push(line)
      if (/^ {2}\S/.test(line)) {
        dependencies = line === '  dependencies:'
      } else if (dependencies && /^ {4}\S/.test(line)) {
        const match = line.match(/^ {4}("(?:[^"\\]|\\.)+"|[^:]+): (.+)$/)

        if (!match) {
          throw new Error('Malformed Yarn dependency')
        }

        record.dependencies.push(`${scalar(match[1])}@${scalar(match[2])}`)
      }
    }
  }

  if (!entries.has('__metadata')) {
    throw new Error('Missing Yarn lock metadata')
  }

  return entries
}

function applyResolutions(graph, root) {
  for (const entry of [...new Set(graph.values())]) {
    for (const descriptor of entry.dependencies) {
      const separator = descriptor.lastIndexOf('@')
      const name = descriptor.slice(0, separator)
      const override =
        root.resolutions?.[descriptor] ?? root.resolutions?.[name]

      if (!override) {
        continue
      }

      const target = `${name}@${override.includes(':') ? override : `npm:${override}`}`

      if (!graph.has(target)) {
        throw new Error(`Unresolved Yarn resolution override: ${target}`)
      }

      graph.set(descriptor, graph.get(target))
    }
  }

  return graph
}

function closure(graph, starts) {
  const result = new Set()

  const visit = (key) => {
    if (result.has(key)) {
      return
    }

    const entry = graph.get(key)

    if (!entry) {
      throw new Error(`Unresolved Yarn dependency: ${key}`)
    }

    result.add(key)
    for (const dependency of entry.dependencies) {
      visit(dependency)
    }
  }

  for (const start of starts) {
    visit(start)
  }

  return result
}

// Resolve once per source snapshot. Only records reachable by this consumer
// and the shared build tools can change its installed code.
export function workspaceLockInputs(text, root) {
  const graph = applyResolutions(readLockGraph(text), root)
  const tools =
    graph
      .get(root.name + '@workspace:.')
      ?.dependencies.filter((key) =>
        /^(typescript|turbo|@playwright\/test|playwright)@/.test(key)
      ) ?? []
  const cache = new Map()

  return ({ name, directory }) => {
    const start = name + '@workspace:' + directory

    if (!cache.has(start)) {
      if (!graph.has(start)) {
        throw new Error('Missing workspace lock input: ' + name)
      }

      const keys = [...closure(graph, [start, ...tools])].sort()

      cache.set(
        start,
        keys.map((key) => [key, graph.get(key).body])
      )
    }

    return cache.get(start)
  }
}

// Yarn stores the same workspace under multiple descriptors. Ignore that
// record only when removing the proven additions reproduces its exact body.
// Other changed records still propagate through both dependency graphs.
function localDeclarations(base, head, changed, candidates) {
  const files = new Set()

  for (const [file, { name, directory, additions }] of candidates ?? []) {
    const key = name + '@workspace:' + directory
    const before = base.get(key)
    const after = head.get(key)

    if (
      !before ||
      !after ||
      JSON.stringify(before.keys) !== JSON.stringify(after.keys)
    ) {
      continue
    }

    const body = [...after.body]
    const proven = additions.every(([dependency, range]) => {
      const descriptor = dependency + '@npm:' + range
      const types = head.get(descriptor)
      const line = body.indexOf('    "' + dependency + '": "npm:' + range + '"')

      if (
        line < 0 ||
        !after.dependencies.includes(descriptor) ||
        !base.has(descriptor) ||
        changed.has(descriptor) ||
        !types ||
        types.dependencies.length ||
        !types.body.some(
          (row) =>
            row.startsWith('  resolution: "' + dependency + '@npm:') &&
            /@npm:\d+\.\d+\.\d+"$/.test(row)
        )
      ) {
        return false
      }

      body.splice(line, 1)

      return true
    })

    if (proven && JSON.stringify(body) === JSON.stringify(before.body)) {
      files.add(file)
      for (const alias of after.keys) {
        changed.delete(alias)
      }
    }
  }

  return files
}

export function rootInputImpact(changedPaths, manifests, options = {}) {
  const result = {
    workspaces: new Set(),
    all: false,
    rootDependencies: [],
    reasons: []
  }

  if (
    !changedPaths.some(
      (file) =>
        ['package.json', 'yarn.lock', 'turbo.json', 'turbo.base.json'].includes(
          file
        ) || file.startsWith('.yarn/patches/')
    )
  ) {
    return result
  }

  const root = options.repositoryRoot ?? process.cwd()

  const readBase = (file) =>
    options.baseRevision
      ? execFileSync('git', ['show', `${options.baseRevision}:${file}`], {
          cwd: root,
          encoding: 'utf8',
          maxBuffer: 16 * 1024 * 1024
        })
      : fs.readFileSync(path.join(root, file), 'utf8')

  const changes = options.inputChanges ?? {}
  const baseRoot = changes.baseRoot ?? JSON.parse(readBase('package.json'))
  const headRoot =
    changes.headRoot ??
    JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

  for (const file of ['turbo.json', 'turbo.base.json']) {
    if (!changedPaths.includes(file)) {
      continue
    }

    let detachedOnly = file === 'turbo.json'
    let removedTask = false
    const before = JSON.parse(readBase(file))
    const after = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
    const currentGraph = JSON.stringify(after)

    for (const key of new Set([
      ...Object.keys(before),
      ...Object.keys(after)
    ])) {
      if (
        key === 'tasks' ||
        JSON.stringify(before[key]) === JSON.stringify(after[key])
      ) {
        continue
      }

      detachedOnly = false
      result.all = true
      result.reasons.push(`${file}:${key}`)
    }

    for (const task of new Set([
      ...Object.keys(before.tasks ?? {}),
      ...Object.keys(after.tasks ?? {})
    ])) {
      if (
        JSON.stringify(before.tasks?.[task]) ===
        JSON.stringify(after.tasks?.[task])
      ) {
        continue
      }

      const relevant = [...manifests.values()].filter(
        (workspace) =>
          task.startsWith(`${workspace.name}#`) ||
          [workspace.buildTask, workspace.testTask].includes(task)
      )

      // Keep the build probes for unknown edits, global tasks and active
      // owners on either side of the diff. Deleted generated entries that
      // no remaining task consumes need only the graph and generator guards.
      const removed =
        task.indexOf('#') > 0 &&
        !task.startsWith('//') &&
        !Object.hasOwn(after.tasks ?? {}, task) &&
        !relevant.length &&
        !currentGraph.includes(task)

      detachedOnly &&= removed
      removedTask ||= removed
      for (const workspace of relevant) {
        result.workspaces.add(workspace.name)
      }

      result.reasons.push(`${file}:tasks.${task}`)
    }

    if (detachedOnly && removedTask) {
      result.detachedTurboOnly = true
    }
  }

  if (changedPaths.includes('package.json')) {
    const { scripts: beforeScripts = {}, ...baseFields } = baseRoot
    const { scripts: afterScripts = {}, ...headFields } = headRoot

    result.changedScripts = [
      ...new Set([...Object.keys(beforeScripts), ...Object.keys(afterScripts)])
    ].filter((key) => beforeScripts[key] !== afterScripts[key])
    result.onlyScripts =
      result.changedScripts.length > 0 &&
      JSON.stringify(baseFields) === JSON.stringify(headFields)
    const removedTools =
      Array.isArray(baseRoot.workspaces) &&
      baseRoot.workspaces.includes('tools/*') &&
      JSON.stringify(
        baseRoot.workspaces.filter((pattern) => pattern !== 'tools/*')
      ) === JSON.stringify(headRoot.workspaces) &&
      ![...manifests.values()].some((w) => w.directory.startsWith('tools/'))

    for (const key of [
      ...(removedTools ? [] : ['workspaces']),
      'engines',
      'packageManager',
      'installConfig'
    ]) {
      if (JSON.stringify(baseRoot[key]) !== JSON.stringify(headRoot[key])) {
        result.all = true
        result.reasons.push(`package.json:${key}`)
      }
    }

    for (const key of [
      'dependencies',
      'devDependencies',
      'optionalDependencies'
    ]) {
      for (const name of new Set([
        ...Object.keys(baseRoot[key] ?? {}),
        ...Object.keys(headRoot[key] ?? {})
      ])) {
        if (baseRoot[key]?.[name] !== headRoot[key]?.[name]) {
          result.rootDependencies.push(name)
        }
      }
    }
  }

  if (
    changedPaths.includes('yarn.lock') ||
    changedPaths.some((file) => file.startsWith('.yarn/patches/')) ||
    JSON.stringify(baseRoot.resolutions) !==
      JSON.stringify(headRoot.resolutions)
  ) {
    const base = applyResolutions(
      readLockGraph(changes.baseLock ?? readBase('yarn.lock')),
      baseRoot
    )
    const head = applyResolutions(
      readLockGraph(
        changes.headLock ??
          fs.readFileSync(path.join(root, 'yarn.lock'), 'utf8')
      ),
      headRoot
    )
    const changed = new Set(
      [...new Set([...base.keys(), ...head.keys()])].filter((key) => {
        if (key === '__metadata') {
          return false
        }

        if (
          changedPaths.some(
            (file) =>
              file.startsWith('.yarn/patches/') &&
              decodeURIComponent(key).includes(file)
          )
        ) {
          return true
        }

        return (
          JSON.stringify(base.get(key)?.body) !==
          JSON.stringify(head.get(key)?.body)
        )
      })
    )

    const previousKeys = [...base.keys()]
    const sameDescriptors =
      previousKeys.length === head.size &&
      previousKeys.every((key) => head.has(key))
    const sameMetadata =
      JSON.stringify(base.get('__metadata')?.body) ===
      JSON.stringify(head.get('__metadata')?.body)

    result.declarationInputs = localDeclarations(
      base,
      head,
      changed,
      options.declarations
    )

    // The shared immutable install still checks the complete lock. Only
    // proven leaf additions can use the unchanged workspace install policy.
    if (
      result.declarationInputs.size &&
      changedPaths.includes('yarn.lock') &&
      sameDescriptors &&
      sameMetadata &&
      !changed.size &&
      JSON.stringify(baseRoot.resolutions) ===
        JSON.stringify(headRoot.resolutions)
    ) {
      result.focusedInstallInputs = [
        'yarn.lock',
        ...result.declarationInputs
      ].sort()
    }

    for (const workspace of manifests.values()) {
      for (const graph of [base, head]) {
        const starts = [...graph.keys()].filter(
          (key) => key === `${workspace.name}@workspace:${workspace.directory}`
        )

        if (!starts.length) {
          continue
        } // Added/removed workspaces are visited in the other snapshot.

        const dependencies = closure(graph, starts)

        if ([...dependencies].some((key) => changed.has(key))) {
          result.workspaces.add(workspace.name)
        }
      }
    }

    for (const graph of [base, head]) {
      for (const name of Object.keys({
        ...baseRoot.dependencies,
        ...baseRoot.devDependencies,
        ...headRoot.dependencies,
        ...headRoot.devDependencies
      })) {
        const rootEntries = [...new Set(graph.values())].filter((entry) =>
          entry.keys.some((key) => key.endsWith('@workspace:.'))
        )
        const starts = rootEntries.flatMap((entry) =>
          entry.dependencies.filter((key) => key.startsWith(`${name}@`))
        )

        if (
          starts.length &&
          [...closure(graph, starts)].some((key) => changed.has(key))
        ) {
          result.rootDependencies.push(name)
        }
      }
    }

    if (changed.size) {
      result.reasons.push('yarn.lock:resolved-dependency-closure')
    }
  }

  // Compiler/build runner changes really affect every workspace. Test/lint-only
  // root dependencies select repository contracts, not browser product suites.
  if (
    result.rootDependencies.some((name) =>
      ['typescript', 'turbo'].includes(name)
    )
  ) {
    result.all = true
  }

  result.rootDependencies = [...new Set(result.rootDependencies)].sort()

  return result
}
