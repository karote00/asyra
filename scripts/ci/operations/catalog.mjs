import { reviewSources } from './source-review.mjs'
import { reviewedSource } from './timing.mjs'
import { auditDeclaration } from './advisories.mjs'
import { sourceBoundary } from './boundary.mjs'
import { operationGraph } from './graph.mjs'
import { testIndex } from './test-index.mjs'
import { buildDeclarations } from './builds.mjs'
import { fileChecks, dependencySubjects } from './file-checks.mjs'

export function operationIndex({
  files,
  read: load,
  boundary,
  prepare,
  syntax,
  prefetch
}) {
  const contents = new Map()
  const names = new Set(files)

  for (const file of names) {
    if (/(?:^|\/)\.env$/.test(file)) {
      throw Error('Tracked local environment - ' + file)
    }
  }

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

  const policy = json('scripts/ci/test-cadence.json')
  const metadata = {
    policy,
    discovery: policy.browserCadence.discovery,
    isolated: policy.isolatedBrowserProofs,
    journeys: json('scripts/ci/design-journeys.json')
  }
  const forbidden = boundary ?? sourceBoundary(metadata)

  function admitted(file) {
    if (forbidden(file)) {
      throw new Error('Attempted to open a dedicated input - ' + file)
    }

    return read(file)
  }

  const pending = new Set()

  function request(paths) {
    if (!prefetch) {
      return
    }

    const selected = []

    for (const file of paths) {
      if (!names.has(file) || forbidden(file)) {
        throw new Error('Disallowed batch input - ' + file)
      }

      if (!contents.has(file) && !pending.has(file)) {
        pending.add(file)
        selected.push(file)
      }
    }

    if (selected.length) {
      prefetch(selected)
    }
  }

  let subjects

  function beforeSources(providers) {
    subjects = dependencySubjects(files, providers, forbidden)
    prepare?.(
      files.filter(
        (file) =>
          !forbidden(file) &&
          (reviewedSource(file) ||
            (subjects.has(file) && file !== subjects.get(file)))
      )
    )
  }

  const tests = testIndex({
    files,
    read: admitted,
    forbidden,
    beforeSources,
    prefetch: request,
    syntax,
    ...metadata
  })

  reviewSources({ files, forbidden, links: tests.links, read: admitted })
  const builds = buildDeclarations({
    files,
    read: admitted,
    forbidden,
    links: tests.links,
    prefetch: request,
    bindings: tests.bindings,
    providers: tests.providers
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

  function graph() {
    return operationGraph({
      files,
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

  return { tests, builds, checks, forbidden, graph }
}

export function sourceOperations(snapshot) {
  return operationIndex(snapshot).graph()
}
