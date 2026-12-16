import { auditDeclaration } from './advisories.mjs'
import { sourceBoundary } from './boundary.mjs'
import { operationGraph } from './graph.mjs'
import { testIndex } from './test-index.mjs'
import { buildDeclarations } from './builds.mjs'
import { fileChecks, dependencySubjects } from './file-checks.mjs'

export function operationIndex({ files, read: load, prepare, syntax }) {
  const contents = new Map()
  const names = new Set(files)

  function read(file) {
    if (!names.has(file)) {
      throw new Error('Untracked operation input - ' + file)
    }

    if (!contents.has(file)) {
      contents.set(file, load(file))
    }

    return contents.get(file)
  }

  const json = (file) => JSON.parse(read(file))

  const { browserCadence, isolatedBrowserProofs } = json(
    'scripts/ci-relationships.json'
  )
  const metadata = {
    policy: json('scripts/ci/test-cadence.json'),
    discovery: browserCadence.discovery,
    isolated: isolatedBrowserProofs,
    journeys: json('scripts/ci/design-journeys.json')
  }
  const forbidden = sourceBoundary(metadata)

  function admitted(file) {
    if (forbidden(file)) {
      throw new Error('Attempted to open a dedicated input - ' + file)
    }

    return read(file)
  }

  let subjects

  function beforeSources(providers) {
    subjects = dependencySubjects(files, providers, forbidden)
    prepare?.(
      [...subjects.keys()].filter((file) => file !== subjects.get(file))
    )
  }

  const tests = testIndex({
    files,
    read: admitted,
    forbidden,
    beforeSources,
    syntax,
    ...metadata
  })
  const builds = buildDeclarations({
    files,
    read: admitted,
    forbidden,
    links: tests.links
  })
  const checks = fileChecks({
    files,
    read: admitted,
    forbidden,

    imports: (file) => tests.links(file).workspaceImports,

    providers: tests.providers,
    subjects
  })

  checks.push(auditDeclaration(files, admitted, tests.providers))

  return { tests, builds, checks, forbidden }
}

export function sourceOperations(snapshot) {
  const { tests, builds, checks, forbidden } = operationIndex(snapshot)

  return operationGraph({
    files: snapshot.files,
    forbidden,
    sources: tests.sources,
    runtimeTools: new Map(
      [...tests.providers.values()].map((provider) => [
        provider.manifest,
        provider.runtimeTools
      ])
    ),
    declarations: [...tests.declarations(), ...builds, ...checks]
  })
}
