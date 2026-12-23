import { runtimeExports } from './runtime-exports.mjs'
import { requireCases } from './vitest-registration.mjs'
import { testRuntime } from './vitest-inputs.mjs'
import { nodeRequirements } from './node-cases.mjs'
import { validatePlacement } from './placement.mjs'
import { sourceBoundary } from './boundary.mjs'
import { posix as path } from 'node:path'
import { accessContracts } from './access.mjs'
import { inputGraph } from './inputs.mjs'
import { workspaceProviders } from './providers.mjs'
import { sourceOperation, testOwners } from './suites.mjs'
import { fileLinks } from './syntax.mjs'

const sourceRunners = new Set(['node', 'vitest', 'supervised', 'tsc'])

const environmentOf = (args) =>
  args.includes('--environment')
    ? args[args.indexOf('--environment') + 1]
    : undefined

function executable(row, scripts, options, files) {
  const { owner, file } = row
  const relative = path.relative(owner, file)
  const profile = {
    id: 'test:' + file,
    owner,
    events: row.events,
    runner: row.runner,
    roots: [file],
    inputs: [],
    cwd: owner
  }

  if (row.runner === 'node') {
    return { ...profile, cwd: '.', args: ['--test', file] }
  }

  if (row.runner === 'tsc') {
    const args = scripts['test:types']?.split(/\s+/)

    if (
      !args ||
      args[0] !== 'tsc' ||
      args.at(-1) !== relative ||
      !args.includes('--noEmit') ||
      args.some((value) => /[;&|$<>]/.test(value))
    ) {
      throw new Error('Unknown type test entry - ' + file)
    }

    return { ...profile, args: args.slice(1), tools: ['typescript'] }
  }

  const config = owner + '/vitest.config.ts'

  if (!files.has(config)) {
    throw new Error('Missing source runner configuration - ' + file)
  }

  profile.roots.push(config)
  const main = scripts['test:ci'] ?? ''
  const parts = main.split(/\s+/)
  const supervised =
    parts[0] === 'python3' && parts[1] === 'scripts/supervise-tests.py'

  if (supervised) {
    if (
      ![
        'python3 scripts/supervise-tests.py --',
        'python3 scripts/supervise-tests.py'
      ].includes(main) ||
      !files.has(owner + '/' + parts[1])
    ) {
      throw new Error('Unknown supervisor contract - ' + file)
    }

    return {
      ...profile,
      runner: 'supervised',
      inputs: [owner + '/' + parts[1]],
      tools: ['vite', 'vitest'],
      args: [parts[1], parts[2] ?? '--file', relative]
    }
  }

  if (row.runner === 'supervised') {
    throw new Error('Missing supervisor - ' + file)
  }

  const suites = options.vitest?.[owner]?.tasks ?? []
  const selected = suites
    .map((name) => scripts[name]?.split(/\s+/))
    .filter((args) => args?.[0] === 'vitest' && args.includes(relative))

  if (selected.length > 1) {
    throw new Error('Ambiguous Vitest source selection - ' + file)
  }

  const direct = options.vitest?.[owner]?.domRoots?.some((root) =>
    relative.startsWith(root + '/')
  )
  const env =
    environmentOf(selected[0] ?? parts) ?? (direct ? 'jsdom' : undefined)

  if (env && !['node', 'jsdom'].includes(env)) {
    throw new Error('Unknown source environment - ' + file)
  }

  return {
    ...profile,
    args: [
      'run',
      '--config',
      'vitest.config.ts',
      ...(env ? ['--environment', env] : []),
      '--no-file-parallelism',
      relative
    ]
  }
}

// One read cache and one syntax cache per immutable snapshot. All runners
// consume the same relationships, including configuration and setup imports.
export function testIndex({
  files,
  read: load,
  policy,
  discovery,
  isolated,
  journeys,
  forbidden = sourceBoundary({ policy, discovery }),
  beforeSources,
  prefetch,
  syntax: reuse,
  parse = fileLinks
}) {
  const names = new Set(files)

  if (names.size !== files.length) {
    throw new Error('Duplicate snapshot path')
  }

  const contents = new Map()
  const syntax = new Map()
  const manifests = new Map()

  function read(file) {
    if (!names.has(file)) {
      throw new Error('Outside source snapshot - ' + file)
    }

    if (!contents.has(file)) {
      contents.set(file, load(file))
    }

    return contents.get(file)
  }

  function links(file) {
    if (!syntax.has(file)) {
      syntax.set(
        file,
        reuse
          ? reuse(file, () => parse(file, read(file)))
          : parse(file, read(file))
      )
    }

    return syntax.get(file)
  }

  function scripts(owner) {
    const file = owner + '/package.json'

    if (!manifests.has(file)) {
      manifests.set(file, JSON.parse(read(file)).scripts ?? {})
    }

    return manifests.get(file)
  }

  const providers = workspaceProviders(names, read)

  beforeSources?.(providers)
  const owners = testOwners({
    files,
    providers,
    policy,
    discovery,
    isolated,
    journeys,

    imports: (file) => links(file).modules,

    independent: (owner) =>
      names.has(owner + '/package.json') && Boolean(scripts(owner).test)
  })

  validatePlacement(files, owners)
  const roots = new Map()
  const entries = new Map()
  const runtimes = new Map()
  const nodeRuntime = runtimeExports(providers, names)

  for (const row of owners.values()) {
    // Weekly command fixtures own the builds they inspect. Keep their
    // reverse input edges without admitting them as ordinary test entries.
    if (
      row.runner === 'fixture' &&
      row.file.startsWith('scripts/__tests__/workspace-build-')
    ) {
      roots.set(row.file, '.')
      continue
    }

    if (!sourceOperation(row) || !sourceRunners.has(row.runner)) {
      continue
    }

    const entry = executable(
      row,
      row.runner === 'node' ? {} : scripts(row.owner),
      policy.workspaces,
      names
    )

    if (['vitest', 'supervised'].includes(entry.runner)) {
      entry.moduleType =
        JSON.parse(read(entry.owner + '/package.json')).type ?? 'commonjs'
      // Vitest reads the snapshot by convention, without a source import.
      // The before and after graphs cover removal as well as introduction.
      const snapshot = path.join(
        path.dirname(row.file),
        '__snapshots__',
        path.basename(row.file) + '.snap'
      )

      if (names.has(snapshot)) {
        entry.inputs.push(snapshot)
      }

      const runtime = testRuntime(entry, links, providers, names)

      for (const root of entry.roots) {
        runtimes.set(root, runtime)
      }
    }

    if (row.runner === 'node') {
      runtimes.set(row.file, nodeRuntime)
    }

    if (row.runner === 'supervised') {
      const change = policy.supervised?.[row.owner]?.change

      if (change !== 'edited' || entry.runner !== 'supervised') {
        throw new Error('Invalid deferred test selection - ' + row.file)
      }

      entry.change = change
    }

    entries.set(row.file, entry)
    for (const root of entry.roots) {
      if (roots.has(root) && roots.get(root) !== entry.cwd) {
        throw new Error('Conflicting source directories - ' + root)
      }

      roots.set(root, entry.cwd)
    }
  }

  const declarations = accessContracts(
    files,
    read,
    providers,
    forbidden,
    prefetch
  )
  const sources = inputGraph({
    forbidden,
    files,
    roots: roots.keys(),
    runtimes,
    read,
    links,
    workspace: providers,
    declarations,

    cwd: (file) => roots.get(file)
  })

  function declaration(file) {
    const row = entries.get(file)

    if (!row) {
      throw new Error('Unknown source operation - ' + file)
    }

    for (const root of row.roots) {
      sources.requireResolved(root)
      for (const module of sources.modules(root)) {
        if (module !== file && owners.has(module)) {
          throw new Error(file + ' imports another test - ' + module)
        }
      }
    }

    if (row.runner === 'node') {
      const modules = sources.modules(file)
      const cases = modules
        .filter((f) => /\.[cm]?[jt]sx?$/.test(f))
        .flatMap((f) =>
          nodeRequirements(f, links(f).registrations, declarations[f]?.caseSets)
        )

      if (!cases.length) {
        throw new Error('No reviewed Node registrations - ' + file)
      }

      const profileFixture = declarations[file]?.fixtureProfiles
      const profileNames = profileFixture
        ? [...owners.values()]
            .filter(
              (other) =>
                other.runner === 'profile' &&
                other.owner === row.owner &&
                (profileFixture === 'catalog' ||
                  other.file.endsWith('/crop-models.source.profile.test.ts'))
            )
            .map((other) => other.file)
            .sort()
        : undefined

      if (
        profileFixture &&
        (!profileNames.length ||
          !['catalog', 'selection'].includes(profileFixture))
      ) {
        throw new Error('Missing profile fixture - ' + file)
      }

      const compiler = declarations[file]?.compiler === true
      const typeSources = sources.typeSources(file)

      if (typeSources.length && !compiler) {
        throw new Error('Undeclared compiler - ' + file)
      }

      const aliases = {}

      if (compiler) {
        const inputs = new Set(sources.dependencies(file))

        for (const [name, provider] of providers) {
          if (!inputs.has(provider.manifest)) {
            continue
          }

          for (const [key, entry] of Object.entries(provider.entries)) {
            if (entry && inputs.has(entry)) {
              aliases[key === '.' ? name : name + key.slice(1)] = entry
            }
          }
        }
      }

      const independent = declarations[file]?.independent
      const controls = independent && new Set(modules)

      return structuredClone({
        ...row,
        cases,
        ...(independent
          ? {
              reduction: { ...declarations[file].reduction, modules },
              independent: independent
                .filter(
                  (subject) =>
                    !controls.has(subject) &&
                    path.basename(subject) !== 'package.json'
                )
                .sort()
            }
          : {}),
        ...(profileFixture ? { profileNames } : {}),
        ...(compiler ? { aliases, typeSources } : {}),
        ...(declarations[file]?.thread
          ? { thread: declarations[file].thread }
          : {}),
        tools: declarations[file]?.tools ?? [],
        scratch: declarations[file]?.scratch ?? [],
        fixtureLinks: declarations[file]?.fixtureLinks ?? []
      })
    }

    if (['vitest', 'supervised'].includes(row.runner)) {
      const svg = sources
        .modules(file)
        .some(
          (f) =>
            /\.[cm]?[tj]sx?$/.test(f) &&
            [...links(f).modules].some((spec) => spec.endsWith('.svg?react'))
        )

      return structuredClone({
        ...row,
        ...(svg ? { svg: true } : {}),
        ...(row.roots.some((root) => sources.tools(root).includes('sharp'))
          ? {
              imageVersion: JSON.parse(read(row.owner + '/package.json'))
                .dependencies.sharp
            }
          : {}),
        ...(declarations[file]?.thread
          ? { thread: declarations[file].thread }
          : {}),
        ...(declarations[file]?.fixture
          ? { fixture: declarations[file].fixture }
          : {}),
        ...(declarations[file]?.scratch
          ? { scratch: declarations[file].scratch }
          : {}),
        cases: requireCases(file, links(file).vitestCases)
      })
    }

    return structuredClone(row)
  }

  return {
    sources,
    owners,
    providers,
    bindings: declarations,
    links,
    declaration,

    declarations: () => [...entries.keys()].map(declaration)
  }
}
