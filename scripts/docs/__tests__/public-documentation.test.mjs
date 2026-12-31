import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath, URL } from 'node:url'

import {
  checkPages,
  publicationPages,
  WEBSITE_LLM_DISCOVERY_PATH
} from '../public-pages.mjs'
import { readApiIndex } from '../public-api-index.mjs'

import { readApprovedDocumentationInputs } from '../public-documentation-inputs.mjs'
import { validatePublicContentManifest } from '../public-content-contract.mjs'
const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
)

let checked

const current = () =>
  (checked ??= checkPages({ repositoryRoot }).then((pages) => ({
    ...pages,
    apiIndex: readApiIndex(repositoryRoot),
    sourceMap: JSON.parse(
      fs.readFileSync(
        path.join(repositoryRoot, 'docs/public/generated/source-map.json'),
        'utf8'
      )
    )
  })))

const declaredPages = JSON.parse(
  fs.readFileSync(
    path.join(repositoryRoot, 'docs/public/content-manifest.json'),
    'utf8'
  )
).pages

test('public indexes derive the exact page, source, and API inventories', async () => {
  const bundle = await current()

  assert.equal(bundle.contentIndex.schemaVersion, 1)
  assert.equal(bundle.contentIndex.pages.length, declaredPages.length)
  assert.equal(bundle.sourceMap.pages.length, declaredPages.length)
  assert.equal(bundle.apiIndex.packages.length, 19)
  assert.deepEqual(
    bundle.contentIndex.sections.map(({ id }) => id),
    ['overview', 'start', 'concepts', 'extend', 'customize', 'reference']
  )
  const sections = Object.fromEntries(
    bundle.contentIndex.sections.map(({ id, pageIds }) => [id, pageIds])
  )

  assert.deepEqual(sections.start, [
    'start/create-design-app',
    'start/install-skill',
    'start/preset-2d',
    'cases/asyra-design'
  ])
  assert.deepEqual(sections.concepts, [
    'learn/information-models',
    'learn/intent-and-features',
    'learn/canonical-state',
    'learn/transactions-and-durability',
    'learn/validation-load-migration',
    'learn/projection-registration-replacement',
    'learn/runtime-boundaries-roadmap'
  ])
  assert.deepEqual(
    sections.extend,
    declaredPages
      .filter((page) => page.section === 'Extend')
      .map((page) => page.id)
  )

  assert.deepEqual(sections.customize, [
    'start/custom-composition',
    'build/render-boundary'
  ])

  for (const page of bundle.contentIndex.pages) {
    assert.match(page.contentSha256, /^[a-f0-9]{64}$/)
    assert.ok(page.wordCount > 0)
    assert.ok(page.headings.length > 1)
    assert.ok(fs.existsSync(path.join(repositoryRoot, page.markdownPath)))
    assert.equal('examples' in page, false)
  }

  for (const page of bundle.sourceMap.pages) {
    assert.ok(page.sources.length > 0)
    for (const source of page.sources) {
      assert.match(source.sha256, /^[a-f0-9]{64}$/)
      assert.ok(fs.existsSync(path.join(repositoryRoot, source.path)))
      assert.doesNotMatch(
        source.path,
        /\/(audits|decisions|plans\/completed|task-breakdowns)\//
      )
    }
  }

  for (const packageRecord of bundle.apiIndex.packages) {
    assert.deepEqual(
      packageRecord.entries.map(({ path: entryPath }) => entryPath),
      packageRecord.publicEntries
    )
    for (const entry of packageRecord.entries) {
      if (entry.path.endsWith('.css')) {
        assert.deepEqual(entry.symbols, [])
        assert.deepEqual(entry.members, [])
      } else {
        assert.ok(entry.symbols.length > 0)
        assert.deepEqual(entry.symbols, [...entry.symbols].sort())
        assert.deepEqual(entry.members, [...entry.members].sort())
      }
    }
  }

  const core = bundle.apiIndex.packages.find(
    ({ name }) => name === '@asyra/core'
  )

  const root = core.entries.find((entry) => entry.path === '.')
  const contracts = core.entries.find((entry) => entry.path === './contracts')
  const factory = bundle.apiIndex.packages.find(
    ({ name }) => name === '@asyra/factory'
  )

  assert.ok(root.symbols.includes('Core'))
  assert.ok(contracts.symbols.includes('CoreCollaborationBridge'))
  assert.ok(!contracts.symbols.includes('SharedPublication'))
  assert.ok(
    factory.entries
      .find((entry) => entry.path === '.')
      .symbols.includes('SharedPublication')
  )
  for (const method of [
    'defineSystemProperty',
    'getFeatureInteraction',
    'updateFeatureInteraction',
    'setFeatureInteractionEnabled',
    'setRenderLayerOrder'
  ]) {
    assert.ok(root.members.includes(method), method)
  }
})

test('llms discovery gives the published Starter command and current/future boundary', async () => {
  const { llms } = await current()

  assert.match(llms, /^# Asyra Framework/m)
  assert.ok(llms.includes(`${declaredPages.length} public Markdown pages`))
  assert.match(llms, /Current: browser\/Core/)
  assert.match(llms, /Future: Headless Core and Core Kernel/)
  assert.match(
    llms,
    /npx create-asyra-app@0\.1\.0 my-app --package-manager=npm/u
  )
  assert.match(llms, /Node\.js 24; npm and Yarn are supported/u)
  assert.match(llms, /\]\(index\.md#generic-starter-source\)/u)
  assert.doesNotMatch(llms, /docs\/ai\//)
  assert.doesNotMatch(llms, /AI_PROVIDER_API_KEY|ws:\/\/|package-private/)
  assert.equal((llms.match(/^- \[/gm) ?? []).length, declaredPages.length)
})

test('checked public documentation artifacts are deterministic and current', async () => {
  const bundle = await current()

  assert.equal(bundle.contentIndex.pages.length, declaredPages.length)
  assert.equal(bundle.apiIndex.packages.length, 19)
  assert.equal(
    fs.readFileSync(
      path.join(repositoryRoot, WEBSITE_LLM_DISCOVERY_PATH),
      'utf8'
    ),
    bundle.websiteLlms
  )
})

test('website llms links resolve to documentation routes while repository links resolve to files', async () => {
  const { contentIndex, llms } = await current()
  const websiteLlms = fs.readFileSync(
    path.join(repositoryRoot, WEBSITE_LLM_DISCOVERY_PATH),
    'utf8'
  )

  const pageLinks = (source) => [
    ...source.matchAll(/^- \[([^\]]+)\]\(([^)]+)\)/gm)
  ]

  assert.ok(
    llms.includes('[embed a whiteboard](index.md#embed-the-whiteboard-sdk)')
  )
  assert.ok(
    websiteLlms.includes('[embed a whiteboard](/docs#embed-the-whiteboard-sdk)')
  )
  assert.ok(llms.includes('[Design SDK](../../sdk/design/README.md)'))
  assert.ok(
    websiteLlms.includes(
      '[Design SDK](https://raw.githubusercontent.com/karote00/asyra/main/sdk/design/README.md)'
    )
  )
  assert.ok(fs.existsSync(path.join(repositoryRoot, 'sdk/design/README.md')))
  const websiteLinks = pageLinks(websiteLlms)
  const repositoryLinks = pageLinks(llms)

  assert.equal(websiteLinks.length, contentIndex.pages.length)
  assert.equal(repositoryLinks.length, contentIndex.pages.length)
  for (const [index, page] of contentIndex.pages.entries()) {
    const [, title, href] = websiteLinks[index]

    assert.equal(title, page.title)
    assert.equal(
      new URL(href, 'https://example.invalid/llms.txt').pathname,
      page.id === 'overview'
        ? '/docs'
        : `/docs/${page.id.replace(/\/index$/u, '/')}`
    )
    assert.equal(repositoryLinks[index][2], page.path)
    assert.ok(
      fs.existsSync(
        path.join(repositoryRoot, 'docs/public', repositoryLinks[index][2])
      )
    )
  }
})

test('update guides are discoverable and Text instructions resolve public package APIs', async () => {
  const { apiIndex, contentIndex, llms } = await current()
  const guideId = 'updates/text-official-fields-example-1-r3'
  const guide = contentIndex.pages.find(({ id }) => id === guideId)

  assert.ok(guide)
  assert.match(llms, /\]\(updates\/index\.md\)/)
  assert.ok(llms.includes(`](${guideId}.md)`))
  const source = fs.readFileSync(
    path.join(repositoryRoot, guide.markdownPath),
    'utf8'
  )

  for (const [name, required] of [
    [
      '@asyra/core',
      [
        'getPropertyTypeDefinition',
        'redefinePropertyType',
        'getComponentPropertyRelations',
        'removeComponentPropertyRelation',
        'defineComponentPropertyRelation',
        'registerLoadHook'
      ]
    ],
    ['@asyra/utils', ['createDefaultFill']],
    [
      '@asyra/preset',
      [
        'TEXT_PROPERTY_SCHEMA',
        'TEXT_PROPERTY_DEFINITION',
        'TEXT_COMPONENT_DEFINITION',
        'TEXT_COMPONENT_TYPE',
        'TEXT_PROPERTY_TYPE',
        'TEXT_RENDER_STRATEGY'
      ]
    ]
  ]) {
    const entry = apiIndex.packages
      .find((item) => item.name === name)
      .entries.find((item) => item.path === '.')
    const available = new Set([...entry.members, ...entry.symbols])

    for (const api of required) {
      assert.ok(available.has(api), `${name} must expose ${api}`)
      assert.ok(source.includes(api), `Text guide must name ${api}`)
    }
  }

  const target = source.match(
    /target is official Text at source commit\s+`([a-f0-9]{40})`/
  )[1]
  const references = [
    ...source.matchAll(
      /\]\(https:\/\/github\.com\/karote00\/asyra\/blob\/([a-f0-9]{40})\/([^)]+)\)/g
    )
  ]

  assert.ok(references.length >= 10)
  for (const [, revision] of references) {
    assert.equal(revision, target)
  }

  for (const owner of ['core', 'preset']) {
    assert.ok(
      references.some(([, , file]) => file === `packages/${owner}/package.json`)
    )
    assert.ok(
      references.some(([, , file]) => file === `packages/${owner}/src/index.ts`)
    )
  }

  assert.match(source, /first independent acceptance\s+used revision 2/)
  assert.match(source, /npm Preset 0\.5\.8 lacks the required Text exports/)
  assert.ok(
    contentIndex.pages.some(
      ({ id }) => id === 'updates/text-official-fields-example-1-r2'
    )
  )
  assert.match(
    source,
    /supersedes \[revision 2\]\(text-official-fields-example-1-r2\.md\)/
  )
  const index = fs.readFileSync(
    path.join(repositoryRoot, 'docs/public/updates/index.md'),
    'utf8'
  )

  assert.ok(index.includes(`](${path.basename(guideId)}.md)`))
  assert.doesNotMatch(source, /Task [1-4]/)
})

test('revision 2 summaries retain the passed independent result and its limits', async () => {
  const { contentIndex, llms, websiteLlms } = await current()
  const guideId = 'updates/text-official-fields-example-1-r2'
  const guide = contentIndex.pages.find(({ id }) => id === guideId)

  assert.ok(guide)
  for (const summary of [
    guide.description,
    llms.split('\n').find((line) => line.includes(`](${guideId}.md)`)),
    websiteLlms.split('\n').find((line) => line.includes(`](/docs/${guideId})`))
  ]) {
    assert.equal(typeof summary, 'string')
    assert.match(summary, /independent local-candidate acceptance passed/)
    assert.match(
      summary,
      /published-package support and subsequent updates remain unverified/
    )
    assert.doesNotMatch(summary, /independent integration remains pending/)
  }
})

test('subsequent update discovery reports the modeled artifact and independent acceptance separately', async () => {
  const { contentIndex, llms, websiteLlms } = await current()
  const guideId = 'updates/text-spacing-example-2-r1'
  const guide = contentIndex.pages.find(({ id }) => id === guideId)

  assert.ok(guide)
  const source = fs.readFileSync(
    path.join(repositoryRoot, guide.markdownPath),
    'utf8'
  )
  const fixture = path.join(
    repositoryRoot,
    'fixtures/app-update-text-subsequent'
  )
  const artifact = JSON.parse(
    fs.readFileSync(path.join(fixture, 'updates/model-artifact.json'), 'utf8')
  )
  const delivered = fs.readFileSync(
    path.join(fixture, 'updates/text-spacing-example-2-r1.md'),
    'utf8'
  )

  for (const record of [artifact.from, artifact.to]) {
    assert.ok(source.includes(record.sha256))
    assert.ok(delivered.includes(record.sha256))
  }

  assert.match(source, /test-only derived artifact/)
  assert.match(source, /29 passing tests/)
  assert.match(delivered, /Independent acceptance is pending/)
  for (const summary of [
    guide.description,
    llms.split('\n').find((line) => line.includes(`](${guideId}.md)`)),
    websiteLlms.split('\n').find((line) => line.includes(`](/docs/${guideId})`))
  ]) {
    assert.match(
      summary,
      /fresh-AI local-candidate acceptance passed with 29 tests/
    )
    assert.match(summary, /not a published release comparison/)
  }

  assert.match(source, /App document versions 1\/2/)
  assert.match(source, /previous session's undo stack is not promised/)
})

test('revision 2 subsequent guide distinguishes the independent run and context rerun with a retained delivery', async () => {
  const { contentIndex, llms, websiteLlms } = await current()
  const guideId = 'updates/text-spacing-example-2-r2'
  const guide = contentIndex.pages.find(({ id }) => id === guideId)

  assert.ok(guide, 'Revision 2 must be discoverable')
  for (const summary of [
    guide.description,
    llms.split('\n').find((line) => line.includes(`](${guideId}.md)`)),
    websiteLlms.split('\n').find((line) => line.includes(`](/docs/${guideId})`))
  ]) {
    assert.match(summary, /revision 1 independent acceptance: 29 tests/)
    assert.match(summary, /revision 2 existing-context rerun: 34 tests/)
    assert.match(summary, /not a new independent acceptance/)
  }

  const source = fs.readFileSync(
    path.join(repositoryRoot, guide.markdownPath),
    'utf8'
  )

  assert.doesNotMatch(source, /<a\s/)
  assert.match(source, /TypeScript patch warning/)
  assert.match(source, /not been published/)
  for (const name of [
    'text-spacing-r2-independent.tar.gz',
    'text-spacing-r2-independent.tar.gz.sha256',
    'TASK-PROMPT.md'
  ]) {
    assert.ok(source.includes(`delivery/revision-2/${name}`))
    assert.ok(
      fs.existsSync(
        path.join(
          repositoryRoot,
          'fixtures/app-update-text-subsequent/delivery/revision-2',
          name
        )
      )
    )
  }

  const index = fs.readFileSync(
    path.join(repositoryRoot, 'docs/public/updates/index.md'),
    'utf8'
  )

  assert.match(
    index,
    /\[subsequent Text update\]\(text-spacing-example-2-r2\.md\)/
  )
  assert.ok(index.includes('(text-spacing-example-2-r1.md)'))
})

function releaseHistoryFixture() {
  const guide = 'updates/range-fixture-guide.md'
  const sources = new Map([
    [
      guide,
      '# Modeled guide\n\n## Canonical sources\n\nKeep custom fields, reads, writes, projections and saved data.\n'
    ]
  ])
  const pages = [{ id: guide.slice(0, -3), path: guide }]

  const record = (id, previous, extra = {}) => ({
    id,
    owner: '@fixture/core',
    channel: 'npm',
    previous,
    ...(previous
      ? {}
      : {
          boundary:
            'First verified fixture boundary; earlier history is unsupported.'
        }),
    status: 'verified',
    target: {
      version: id,
      sourceSha: 'a'.repeat(40),
      integrity: `sha512-${id}`
    },
    evidence: ['https://example.test/permanent/release-evidence'],
    requires: [],
    changes: [
      {
        change: id,
        summary: `Modeled ${id} change`,
        impact: 'integration',
        reason: 'Inspect custom fields and data',
        guides: [guide]
      }
    ],
    ...extra
  })

  const entries = [
    record('first', null),
    record('second', 'first'),
    record('third', 'second')
  ]

  const bundle = async () => {
    const { createHash } = await import('node:crypto')

    for (const item of entries) {
      item.guideHashes = Object.fromEntries(
        item.changes
          .flatMap((change) => change.guides)
          .map((file) => [
            file,
            createHash('sha256')
              .update(JSON.stringify(sources.get(file) ?? ''))
              .digest('hex')
          ])
      )
      const file = `updates/releases/${item.id}.md`

      sources.set(
        file,
        '# Modeled release fixture\n\n```release-summary\n' +
          JSON.stringify(item) +
          '\n```\n\n## Canonical sources\n'
      )
      if (!pages.some((page) => page.path === file)) {
        pages.push({ id: file.slice(0, -3), path: file, title: item.id })
      }
    }

    return {
      pages,

      read: (file) => sources.get(file)
    }
  }

  return { guide, sources, pages, entries, record, bundle }
}

test('durable release records support multi-release and earlier pending adoption without chat context', async () => {
  const { readReleaseHistory, selectReleaseUpdates, renderReleaseHistory } =
    await import('../release-history.mjs')
  const f = releaseHistoryFixture()
  const intermediateGuide = 'updates/intermediate-fixture-guide.md'

  f.sources.set(intermediateGuide, f.sources.get(f.guide))
  f.pages.push({ path: intermediateGuide })
  f.entries[1].changes[0].guides = [intermediateGuide]
  const history = readReleaseHistory(await f.bundle())
  const selected = selectReleaseUpdates(history, {
    from: 'first',
    to: 'third',
    pending: []
  })

  assert.deepEqual(selected.releases, ['second', 'third'])
  assert.deepEqual(selected.guides, [intermediateGuide, f.guide])
  assert.deepEqual(selected.gaps, [])
  const resumed = selectReleaseUpdates(history, {
    from: 'third',
    to: 'third',
    pending: ['second']
  })

  assert.ok(resumed.releases.includes('second'))
  assert.ok(
    resumed.releases.indexOf('first') < resumed.releases.indexOf('second')
  )
  assert.ok(resumed.guides.includes(f.guide))
  assert.ok(resumed.guides.includes(intermediateGuide))
  assert.equal(
    selectReleaseUpdates(history, { from: 'first', to: 'third' })
      .needsInspection,
    true
  )
  assert.match(
    renderReleaseHistory(history),
    /updates\/releases\/second\.md|releases\/second\.md/
  )
  assert.match(renderReleaseHistory([]), /No verified release summaries/)
})

test('release discovery reports unsupported ranges, unavailable targets and incompatible prerequisites', async () => {
  const { readReleaseHistory, selectReleaseUpdates } =
    await import('../release-history.mjs')
  const f = releaseHistoryFixture()

  f.entries.push(
    f.record('app', null, { owner: '@fixture/app', requires: ['third'] })
  )
  const history = readReleaseHistory(await f.bundle())

  assert.match(
    selectReleaseUpdates(history, {
      from: 'missing',
      to: 'third',
      pending: []
    }).gaps.join(' '),
    /baseline/
  )
  assert.match(
    selectReleaseUpdates(history, {
      from: 'first',
      to: 'missing',
      pending: []
    }).gaps.join(' '),
    /target/
  )
  assert.match(
    selectReleaseUpdates(history, {
      from: 'app',
      to: 'app',
      pending: [],
      dependencies: {
        'npm:@fixture/core': { from: 'first', to: 'second', pending: [] }
      }
    }).gaps.join(' '),
    /Incompatible prerequisite/
  )
  f.entries[2].status = 'candidate'
  assert.match(
    selectReleaseUpdates(readReleaseHistory(await f.bundle()), {
      from: 'first',
      to: 'third',
      pending: []
    }).gaps.join(' '),
    /unavailable/
  )
})

test('release validation rejects missing middle records, missing or changed guides and cyclic history', async () => {
  const { readReleaseHistory } = await import('../release-history.mjs')

  for (const mutation of ['middle', 'guide', 'hash', 'cycle', 'dependency']) {
    const f = releaseHistoryFixture()
    const inputs = await f.bundle()

    if (mutation === 'middle') {
      inputs.pages = inputs.pages.filter(
        (page) => !page.path.endsWith('/second.md')
      )
    }

    if (mutation === 'guide') {
      f.sources.delete(f.guide)
    }

    if (mutation === 'hash') {
      f.sources.set(f.guide, '# Changed guide after release')
    }

    if (mutation === 'cycle') {
      f.entries[0].previous = 'third'
      await f.bundle()
    }

    if (mutation === 'dependency') {
      f.entries[2].requires = ['missing']
      await f.bundle()
    }

    assert.throws(
      () => readReleaseHistory(inputs),
      /Missing|changed|cycle/i,
      mutation
    )
  }
})

test('guide corrections preserve old records and required changes', async () => {
  const { readReleaseHistory, selectReleaseUpdates } =
    await import('../release-history.mjs')
  const f = releaseHistoryFixture()
  const correction = {
    ...f.entries[1],
    id: 'second-corrected',
    supersedes: 'second',
    correction: 'Clarify retained data verification'
  }

  f.entries.push(correction)
  const history = readReleaseHistory(await f.bundle())

  assert.equal(history.length, 4)
  assert.ok(
    selectReleaseUpdates(history, {
      from: 'first',
      to: 'third',
      pending: []
    }).releases.includes('second-corrected')
  )
  correction.changes = []
  const invalid = await f.bundle()

  assert.throws(() => readReleaseHistory(invalid), /required changes/)
})

test('adopted guide revisions remain distinct from later corrections', async () => {
  const { readReleaseHistory, selectReleaseUpdates } =
    await import('../release-history.mjs')
  const f = releaseHistoryFixture()
  const guide = 'updates/corrected-guide.md'

  f.sources.set(guide, f.sources.get(f.guide))
  f.pages.push({ path: guide })
  f.entries.push({
    ...f.entries[1],
    id: 'second-r2',
    supersedes: 'second',
    correction: 'Add data preservation checks',
    changes: [{ ...f.entries[1].changes[0], guides: [guide] }]
  })
  const history = readReleaseHistory(await f.bundle())

  for (const to of ['second', 'third']) {
    const result = selectReleaseUpdates(history, {
      from: 'second',
      to,
      pending: []
    })

    assert.ok(result.releases.includes('second-r2'))
    assert.ok(result.guides.includes(guide))
    assert.equal(result.needsInspection, true)
    assert.deepEqual(result.gaps, [])
  }

  const alreadyAdopted = selectReleaseUpdates(history, {
    from: 'second-r2',
    to: 'third',
    pending: []
  })

  assert.deepEqual(alreadyAdopted.releases, ['third'])
  assert.equal(alreadyAdopted.needsInspection, false)
  assert.equal(history.find((r) => r.id === 'second').id, 'second')
})

test('prerequisites include their own cross-version and pending guides', async () => {
  const { readReleaseHistory, selectReleaseUpdates } =
    await import('../release-history.mjs')
  const f = releaseHistoryFixture()
  const intermediate = 'updates/dependency-middle.md'

  f.sources.set(intermediate, f.sources.get(f.guide))
  f.pages.push({ path: intermediate })
  f.entries[1].changes[0].guides = [intermediate]
  f.entries.push(
    f.record('app', null, { owner: '@fixture/app', requires: ['third'] })
  )
  const history = readReleaseHistory(await f.bundle())
  const dependencies = {
    'npm:@fixture/core': { from: 'first', to: 'third', pending: [] }
  }
  const result = selectReleaseUpdates(history, {
    from: 'app',
    to: 'app',
    pending: [],
    dependencies
  })

  assert.deepEqual(result.releases, ['second', 'third'])
  assert.deepEqual(result.guides, [intermediate, f.guide])
  assert.deepEqual(result.gaps, [])
  assert.equal(result.needsInspection, false)
  dependencies['npm:@fixture/core'] = {
    from: 'third',
    to: 'third',
    pending: ['second']
  }
  const resumed = selectReleaseUpdates(history, {
    from: 'app',
    to: 'app',
    pending: [],
    dependencies
  })

  assert.ok(resumed.guides.includes(intermediate))
  assert.deepEqual(resumed.gaps, [])
})

test('prerequisite baseline gaps and unavailable middle releases cannot claim coverage', async () => {
  const { readReleaseHistory, selectReleaseUpdates } =
    await import('../release-history.mjs')
  const f = releaseHistoryFixture()

  f.entries.push(
    f.record('app', null, { owner: '@fixture/app', requires: ['third'] })
  )
  const history = readReleaseHistory(await f.bundle())

  for (const from of [undefined, 'missing', 'app']) {
    const result = selectReleaseUpdates(history, {
      from: 'app',
      to: 'app',
      pending: [],
      dependencies: { 'npm:@fixture/core': { from, to: 'third', pending: [] } }
    })

    assert.match(result.gaps.join(' '), /baseline/i)
    assert.equal(result.needsInspection, true)
  }

  f.entries[1].status = 'candidate'
  const result = selectReleaseUpdates(readReleaseHistory(await f.bundle()), {
    from: 'app',
    to: 'app',
    pending: [],
    dependencies: {
      'npm:@fixture/core': { from: 'first', to: 'third', pending: [] }
    }
  })

  assert.match(result.gaps.join(' '), /Release unavailable: second/)
})

test('prerequisites preserve adopted revisions and recursively collect shared requirements once', async () => {
  const { readReleaseHistory, selectReleaseUpdates } =
    await import('../release-history.mjs')
  const f = releaseHistoryFixture()

  f.entries.push({
    ...f.entries[1],
    id: 'second-r2',
    supersedes: 'second',
    correction: 'Clarify data checks'
  })
  f.entries.push(
    f.record('plugin', null, { owner: '@fixture/plugin', requires: ['third'] })
  )
  f.entries.push(
    f.record('app', null, {
      owner: '@fixture/app',
      requires: ['plugin', 'third']
    })
  )
  const result = selectReleaseUpdates(readReleaseHistory(await f.bundle()), {
    from: 'app',
    to: 'app',
    pending: [],
    dependencies: {
      'npm:@fixture/plugin': { from: 'plugin', to: 'plugin', pending: [] },
      'npm:@fixture/core': { from: 'second', to: 'third', pending: [] }
    }
  })

  assert.deepEqual(result.releases, ['second-r2', 'third'])
  assert.equal(result.needsInspection, true)
  assert.deepEqual(result.gaps, [])
})

test('release guide validation shares one read per invocation and rereads changed inputs', async () => {
  const { readReleaseHistory } = await import('../release-history.mjs')
  const f = releaseHistoryFixture()
  const inputs = await f.bundle()
  let reads = 0

  const read = (file) => {
    if (file === f.guide) {
      reads++
    }

    return inputs.read(file)
  }

  readReleaseHistory({ ...inputs, read })
  assert.equal(reads, 1)
  f.sources.set(f.guide, '# Changed input')
  assert.throws(
    () => readReleaseHistory({ ...inputs, read }),
    /sources|changed/
  )
  assert.equal(reads, 2)
})

test('a correction cannot create an effective predecessor cycle', async () => {
  const { readReleaseHistory } = await import('../release-history.mjs')
  const f = releaseHistoryFixture()

  f.entries.push({
    ...f.entries[1],
    id: 'second-corrected',
    supersedes: 'second',
    correction: 'Clarify guide',
    requires: ['third']
  })
  const inputs = await f.bundle()

  assert.throws(() => readReleaseHistory(inputs), /cycle/)
})

function assertHistoryAvailability(bundle) {
  const verified = bundle.contentIndex.releaseHistory.some(
    (record) => record.status === 'verified'
  )

  assert.equal(
    bundle.releaseHistory.includes('No verified release summaries'),
    !verified
  )
  for (const record of bundle.contentIndex.releaseHistory) {
    const href = path.posix.relative('updates', record.path)

    assert.ok(bundle.releaseHistory.includes(`](${href})`))
  }
}

test('history availability uses declared paths when record IDs differ from filenames', async () => {
  const { readReleaseHistory, renderReleaseHistory } =
    await import('../release-history.mjs')
  const f = releaseHistoryFixture()
  const inputs = await f.bundle()
  const page = inputs.pages.find(
    (page) => page.path === 'updates/releases/first.md'
  )
  const original = page.path

  page.path = 'updates/releases/core-1-0-0.md'
  page.id = 'updates/releases/core-1-0-0'
  f.sources.set(page.path, f.sources.get(original))
  f.sources.delete(original)
  const records = readReleaseHistory(inputs)
  const releaseHistory = renderReleaseHistory(records)

  assert.ok(releaseHistory.includes('[first](releases/core-1-0-0.md)'))
  assertHistoryAvailability({
    contentIndex: { releaseHistory: records },
    releaseHistory
  })
})

test('public history availability follows empty, candidate and verified records', async () => {
  const { readReleaseHistory, renderReleaseHistory } =
    await import('../release-history.mjs')

  assertHistoryAvailability({
    contentIndex: { releaseHistory: [] },
    releaseHistory: renderReleaseHistory([])
  })
  for (const status of ['candidate', 'modeled', 'verified']) {
    const f = releaseHistoryFixture()

    f.entries.forEach((record) => {
      record.status = status
    })
    const records = readReleaseHistory(await f.bundle())

    assertHistoryAvailability({
      contentIndex: { releaseHistory: records },
      releaseHistory: renderReleaseHistory(records)
    })
  }
})

test('release history is discoverable from repository and website entries without a fixed page count', async () => {
  const { contentIndex, releaseHistory, llms, websiteLlms } = await current()

  assert.ok(contentIndex.pages.some((page) => page.id === 'updates/history'))
  assert.ok(llms.includes('](updates/history.md)'))
  assert.ok(websiteLlms.includes('](/docs/updates/history)'))
  assertHistoryAvailability({ contentIndex, releaseHistory })
  assert.match(releaseHistory, /Without a note, inspect/)
  assert.match(
    fs.readFileSync(
      path.join(repositoryRoot, 'docs/public/updates/index.md'),
      'utf8'
    ),
    /\]\(history\.md\)/
  )
})

test('registered release pages retain existing verified history through real generation without CI artifacts', async () => {
  const f = releaseHistoryFixture()

  await f.bundle()
  const inputs = await readApprovedDocumentationInputs({ repositoryRoot })
  const manifest = JSON.parse(
    fs.readFileSync(
      path.join(repositoryRoot, 'docs/public/content-manifest.json'),
      'utf8'
    )
  )
  const markdown = new Map(
    manifest.pages.map((page) => [
      page.path,
      fs.readFileSync(
        path.join(repositoryRoot, 'docs/public', page.path),
        'utf8'
      )
    ])
  )

  function generate() {
    const content = validatePublicContentManifest({
      inputs,
      manifest: structuredClone(manifest),
      repositoryRoot
    })

    return publicationPages({
      content,
      release: inputs.release,

      readMarkdown: (file) => markdown.get(file)
    })
  }

  const template = manifest.pages.find((page) => page.id === 'updates/index')

  const registerPage = (page, source) => {
    markdown.set(page.path, source)
    manifest.pages.push({
      ...template,
      ...page,
      title: page.title ?? 'Modeled test guide',
      description: 'Modeled discovery fixture; not a real release claim.'
    })
  }

  const existing = f.record('existing-release', null, {
    owner: '@fixture/existing',
    changes: [
      {
        change: 'existing-release',
        summary: 'Existing verified fixture',
        impact: 'no-action',
        reason: 'Model retained release evidence',
        guides: []
      }
    ],
    guideHashes: {}
  })

  registerPage(
    {
      id: 'updates/releases/existing-1-0-0',
      path: 'updates/releases/existing-1-0-0.md'
    },
    '# Existing verified fixture\n\n```release-summary\n' +
      JSON.stringify(existing) +
      '\n```\n\n## Canonical sources\n'
  )
  const before = generate()

  assert.ok(
    before.contentIndex.releaseHistory.some(
      (record) => record.id === existing.id && record.status === 'verified'
    )
  )
  for (const page of f.pages) {
    registerPage(page, f.sources.get(page.path))
  }

  const bundle = generate()

  assert.deepEqual(
    bundle.contentIndex.releaseHistory.map((record) => record.id),
    [
      ...before.contentIndex.releaseHistory.map((record) => record.id),
      ...f.entries.map((record) => record.id)
    ]
  )
  assert.deepEqual(
    bundle.contentIndex.releaseHistory.slice(
      0,
      before.contentIndex.releaseHistory.length
    ),
    before.contentIndex.releaseHistory
  )
  assertHistoryAvailability(bundle)
  assert.equal(bundle.contentIndex.pages.length, manifest.pages.length)
  for (const record of bundle.contentIndex.releaseHistory) {
    const page = manifest.pages.find((page) => page.path === record.path)

    assert.ok(page, `Release page missing from manifest: ${record.id}`)
    assert.ok(bundle.llms.includes(`](${record.path})`))
    assert.ok(bundle.websiteLlms.includes(`](/docs/${page.id})`))
  }

  assert.ok(!Object.hasOwn(bundle, 'apiIndex'))
})
