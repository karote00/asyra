import assert from 'node:assert/strict'
import test from 'node:test'
import { productionBundle } from '../../../scripts/production-bundle.mjs'

test('production bundle keeps local-only and configured collaboration modes distinct', async () => {
  const configuredEndpoint = 'wss://collaboration.example.test/socket'
  const [localOnlyChunks, configuredChunks] = await Promise.all([
    productionBundle({ endpoint: undefined }),
    productionBundle({ endpoint: configuredEndpoint })
  ])
  const localChunks = new Map(
    localOnlyChunks
      .filter((output) => output.type === 'chunk')
      .map((chunk) => [chunk.fileName, chunk])
  )
  const staticModules = new Set()
  const visited = new Set()

  const visit = (name) => {
    if (visited.has(name)) {
      return
    }

    visited.add(name)
    const chunk = localChunks.get(name)

    if (!chunk) {
      return
    }

    Object.keys(chunk.modules).forEach((id) => staticModules.add(id))
    chunk.imports.forEach(visit)
  }

  for (const chunk of localChunks.values()) {
    if (chunk.isEntry) {
      visit(chunk.fileName)
    }
  }

  const isSessionOwner = (id) =>
    /[/\\]src[/\\]collaboration[/\\]lifecycle\.ts$/.test(id) ||
    /[/\\]collaboration[/\\](?:dist|src)[/\\]document[/\\](?:session|websocket-provider|publication-outbox)\.[jt]s$/.test(
      id
    )

  assert.deepEqual(
    [...staticModules].filter(isSessionOwner),
    [],
    'local-only entry eagerly imports collaboration session owners'
  )
  assert.equal(
    [...localChunks.values()].some((chunk) =>
      Object.keys(chunk.modules).some(isSessionOwner)
    ),
    true,
    'explicit Reset must retain deferred collaboration support'
  )
  const chunks = configuredChunks
  const moduleIds = chunks
    .filter((output) => output.type === 'chunk')
    .flatMap((chunk) => Object.keys(chunk.modules))
  const bundledCode = chunks
    .filter((output) => output.type === 'chunk')
    .map((chunk) => chunk.code)
    .join('\n')

  assert.equal(
    moduleIds.some(
      (moduleId) =>
        /[/\\]src[/\\]collaboration[/\\]/.test(moduleId) ||
        /[/\\](?:packages[/\\]collaboration|node_modules[/\\]@asyra[/\\]collaboration)[/\\](?:src|dist)[/\\]/.test(
          moduleId
        )
    ),
    true,
    'deployable collaboration modules are missing from the production graph'
  )
  assert.equal(
    localOnlyChunks
      .filter((output) => output.type === 'chunk')
      .some((chunk) => chunk.code.includes(configuredEndpoint)),
    false,
    'local-only production bundle must not contain a configured collaboration endpoint'
  )
  assert.equal(
    bundledCode.includes(configuredEndpoint),
    true,
    'configured production bundle is missing its collaboration endpoint'
  )
  assert.equal(
    bundledCode.includes('ws://127.0.0.1'),
    false,
    'production bundle must not connect a public page to the visitor loopback interface'
  )
  assert.equal(
    moduleIds.some((moduleId) =>
      /[/\\]apps[/\\]asyra-design[/\\]src[/\\]document-persistence\.ts$/.test(
        moduleId
      )
    ),
    false,
    'browser document persistence must not be bundled'
  )
  assert.equal(
    moduleIds.some((moduleId) =>
      /[/\\]src[/\\]toolbar[/\\]reset-stored-document\.ts$/.test(moduleId)
    ),
    true,
    'the permanent standalone Reset utility is missing from the production graph'
  )
  assert.equal(
    bundledCode.includes('/api/documents/'),
    false,
    'the browser bundle must not contain a direct document-backend route'
  )
  assert.equal(
    bundledCode.includes('/bootstrap-checkpoint'),
    false,
    'browser bootstrap persistence must not be bundled'
  )
  assert.equal(
    bundledCode.includes('/persistence-batches'),
    false,
    'browser persistence batches must not be bundled'
  )
})
