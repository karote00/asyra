import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import {
  runBundle,
  checkBundle,
  createBundle,
  inspectPlugin,
  inspectSkill,
  exportSkill,
  renderReference,
  writeBundle
} from '../developer-agent-bundle.mjs'
import {
  ROOT,
  PLUGIN,
  SKILL,
  RECORD,
  scratch,
  read,
  write,
  saveJson,
  linkFixture,
  fixture,
  changeVersion
} from './developer-agent-fixture.mjs'

test('public Skill identity matches the distributed instruction entry', () => {
  assert.equal(PLUGIN, 'plugins/asyra-skill')
  assert.equal(SKILL, 'skills/asyra-skill')
  assert.ok(
    read(ROOT, `${PLUGIN}/${SKILL}/SKILL.md`).includes('\nname: asyra-skill\n')
  )
})

test('maintained plugin is current, self-contained and has valid local reference links', () => {
  const record = checkBundle(ROOT)

  assert.equal(
    record.referenceVersions['@asyra/core'],
    JSON.parse(read(ROOT, 'packages/core/package.json')).version
  )
  const destination = fs.mkdtempSync(path.join(scratch, 'standalone-'))

  fs.cpSync(path.join(ROOT, PLUGIN), path.join(destination, 'plugin'), {
    recursive: true
  })
  const plugin = path.join(destination, 'plugin')

  assert.deepEqual(inspectPlugin(plugin), record)
  for (const relative of Object.keys(record.files).filter((file) =>
    file.endsWith('.md')
  )) {
    const source = read(plugin, relative).replace(/```[\s\S]*?```/g, '')

    for (const [, href] of source.matchAll(
      /(?<!!)\[[^\]\n]+\]\(([^\s)]+)\)/g
    )) {
      if (/^(https?:|#)/.test(href)) {
        continue
      }

      const target = path.resolve(
        plugin,
        path.dirname(relative),
        href.split('#')[0]
      )

      assert.ok(
        target.startsWith(plugin + path.sep),
        `Escaping link: ${relative} -> ${href}`
      )
      assert.ok(fs.existsSync(target), `Missing link: ${relative} -> ${href}`)
    }
  }
})

test('standalone Skill offers SDK routes and ships their matching guides and versions', () => {
  const root = fixture()

  exportSkill(root, 'consumer/asyra-skill')
  const destination = path.join(root, 'consumer/asyra-skill')
  const record = inspectSkill(destination)
  const instructions = read(destination, 'SKILL.md')

  assert.ok(instructions.includes('](references/sdk/README.md)'))
  const overview = read(destination, 'references/sdk/README.md')

  for (const sdk of ['design', 'sdk-components', 'simulation', 'whiteboard']) {
    const guide = `sdk/${sdk}/README.md`
    const manifest = JSON.parse(read(ROOT, `sdk/${sdk}/package.json`))

    assert.ok(overview.includes(`(${sdk}/README.md)`))
    assert.ok(record.inputs[guide])
    assert.equal(record.referenceVersions[manifest.name], manifest.version)
  }

  for (const guide of ['FEATURES', 'UI', 'RELEASE_NOTES']) {
    assert.ok(record.inputs[`sdk/design/${guide}.md`])
  }
})

test('standalone framework routes resolve every public package guide offline', () => {
  const { packages } = JSON.parse(
    read(ROOT, 'docs/public/generated/package-reference.json')
  )
  const root = fixture()

  exportSkill(root, 'consumer/asyra-skill')
  const destination = path.join(root, 'consumer/asyra-skill')
  const routes = read(destination, 'SKILL.md')
  const { documents } = JSON.parse(read(ROOT, `${PLUGIN}/bundle.config.json`))

  for (const { guidePath, name } of packages) {
    const reference = `references/${guidePath}`

    assert.ok(
      routes.includes(`](${reference})`),
      `Missing offline route for ${name}`
    )
    assert.equal(
      read(destination, reference),
      renderReference(guidePath, read(ROOT, guidePath), documents),
      name
    )
  }
})

test('standalone consumers receive the complete maintained Starter architecture', () => {
  const source = 'apps/starter-app/docs/ARCHITECTURE.md'
  const { documents } = JSON.parse(read(ROOT, `${PLUGIN}/bundle.config.json`))

  assert.ok(
    documents.includes(source),
    'Complete App architecture must be bundled'
  )
  const root = fixture()

  writeBundle(root)
  const directory = fs.mkdtempSync(path.join(scratch, 'relocated-'))
  const plugin = path.join(directory, 'custom-cache', 'developer', 'candidate')

  fs.cpSync(path.join(root, PLUGIN), plugin, { recursive: true })
  const record = inspectPlugin(plugin)
  const skillFile = path.join(plugin, SKILL, 'SKILL.md')
  const skill = fs.readFileSync(skillFile, 'utf8')
  const links = [...skill.matchAll(/\[[^\]\n]+\]\(([^\s)]+)\)/g)]
  const architecture = links.find(([, href]) => href.endsWith(source))

  assert.ok(
    architecture,
    'The loaded Skill must route to the architecture guide'
  )
  const resolved = path.resolve(path.dirname(skillFile), architecture[1])

  assert.equal(
    fs.readFileSync(resolved, 'utf8'),
    renderReference(source, read(ROOT, source), documents)
  )
  assert.ok(record.inputs[source])
  write(root, source, read(root, source) + '\nUpdated architecture contract.\n')
  assert.throws(() => checkBundle(root), /Stale bundle/)
})

test('capability decisions retain their public contracts in a relocated standalone Skill', () => {
  const sources = [
    'docs/public/reference/packages/ui-context.md',
    'docs/public/learn/intent-and-features.md',
    'docs/public/learn/projection-registration-replacement.md',
    'docs/public/learn/runtime-boundaries-roadmap.md'
  ]
  const { documents } = JSON.parse(read(ROOT, `${PLUGIN}/bundle.config.json`))

  for (const source of sources) {
    assert.ok(documents.includes(source), source)
  }

  const root = fixture()

  writeBundle(root)
  exportSkill(root, 'consumer/asyra-skill')
  const destination = path.join(root, 'consumer/asyra-skill')

  fs.rmSync(path.join(root, PLUGIN), { recursive: true })
  const record = inspectSkill(destination)
  const guide = 'references/docs/public/start/assess-an-existing-product.md'
  const links = [
    ...read(destination, guide).matchAll(/\[[^\]\n]+\]\(([^\s)]+)\)/g)
  ]

  for (const source of sources) {
    const expected = path.join(destination, 'references', source)
    const localLink = links.some(
      ([, href]) =>
        !/^(https?:|#)/.test(href) &&
        path.resolve(destination, path.dirname(guide), href.split('#')[0]) ===
          expected
    )

    assert.ok(localLink, `Decision guide must reach ${source} offline`)
    assert.ok(record.inputs[source])
    assert.equal(
      fs.readFileSync(expected, 'utf8'),
      renderReference(source, read(ROOT, source), documents)
    )
  }
})

test('standalone Skill links the multi-selection measurement procedure to its offline guide', () => {
  const root = fixture()

  writeBundle(root)
  exportSkill(root, 'consumer/asyra-skill')
  const destination = path.join(root, 'consumer/asyra-skill')
  const skill = read(destination, 'SKILL.md')
  const guide = 'references/docs/public/start/custom-composition.md'
  const anchor = 'measure-a-multi-selection-drag'
  const policy = 'references/docs/public/build/feature-session.md'

  assert.match(skill, /Default every Feature to `COMMIT_CURRENT`/)
  assert.match(skill, /explicit approval before.*`ROLLBACK`/)
  assert.doesNotMatch(
    skill.replace(/\s+/g, ' '),
    /Undo and cancellation apply the inverse|Cancellation restores data/i,
    'Session interruption can commit the current edit'
  )
  assert.ok(skill.includes(`](${policy}#choose-the-cancellation-policy)`))
  assert.match(
    read(destination, policy),
    /^## Choose the cancellation policy$/m
  )
  assert.match(skill, /dragThreshold/)
  assert.match(skill, /never poll presence per sample/)
  assert.match(skill, /derived inputs.*selection/)

  assert.ok(skill.includes(`(${guide}#${anchor})`))
  assert.ok(
    read(destination, guide).includes('## Measure a multi-selection drag')
  )
})

test('ordinary tasks lead to public owners in a checkout and standalone Skill', () => {
  const root = fixture()

  exportSkill(root, 'consumer/offline')
  const local = path.join(root, 'consumer/offline')
  const guide = 'docs/public/start/custom-composition.md'
  const inventory = 'docs/public/generated/api-index.json'
  const routes = read(local, 'SKILL.md')
  const renderGuide = 'references/docs/public/reference/packages/render.md'
  const render = read(local, renderGuide)

  assert.ok(routes.includes('](references/' + inventory + ')'))
  assert.ok(routes.includes(`](${renderGuide}#state-driven-custom-layers)`))
  assert.match(render, /^## State-driven custom layers$/m)
  assert.match(render, /RenderLayerRegistration\.shouldUpdate/)
  assert.doesNotMatch(render, /RenderLayerRegistration\.subscribe/)
  assert.ok(render.includes('new Render({ engine })'))
  assert.ok(render.includes('new Render({ engineProvider })'))
  for (const page of [
    'references/docs/public/build/render-boundary.md',
    'references/docs/public/learn/projection-registration-replacement.md'
  ]) {
    assert.ok(
      read(local, page).includes(
        '](../reference/packages/render.md#public-entrypoints-and-prerequisites)'
      ),
      page
    )
  }

  for (const location of [root, path.join(local, 'references')]) {
    const index = JSON.parse(read(location, inventory))
    const source = read(location, guide)
    const tasks = source
      .split('\n')
      .filter((line) => line.startsWith('| ') && line.includes('`@asyra/'))

    for (const [query, pkg, receiver] of [
      ['undo a drag', 'core', 'default.startHistoryGroup'],
      ['future hits', 'reactive-events', 'subscribeToEventBatches'],
      ['skip a layer update', 'core', 'default.registerRenderLayer'],
      ['disable a tool', 'core', 'default.setFeatureInteractionEnabled'],
      [
        'keyboard shortcut',
        'input-system',
        'default.shortcuts.api.registerShortcuts'
      ],
      ['search tools', 'ai-agent-runtime', 'readCapabilityMetadata'],
      ['invoke an owner', 'ai-agent-runtime/schema', 'invokeAiToolOwner'],
      ['run a batch', 'preset/batch-actions', 'batchActions'],
      ['browser storage', 'persistence', 'new LocalStoragePersistence().load']
    ]) {
      const row = tasks.find((line) => line.toLowerCase().includes(query))

      assert.ok(
        row?.includes('`@asyra/' + pkg + '`') &&
          row.includes('`' + receiver + '`'),
        query
      )
      const [owner, subpath] = pkg.split('/')
      const entry = index.packages
        .find((record) => record.name === '@asyra/' + owner)
        .entries.find((e) => e.path === (subpath ? './' + subpath : '.'))

      assert.ok(entry.calls.includes(receiver), receiver)
      if (location !== root) {
        const match = index.tasks.find((item) =>
          item.task.toLowerCase().includes(query)
        )

        assert.equal(match?.receiver, receiver)
        assert.equal(match.source, '@asyra/' + pkg)
        assert.ok(match.lifecycle)
      }
    }

    assert.ok(!JSON.stringify(index).includes('bindToolInput'))
  }

  const index = JSON.parse(read(root, inventory))
  const input = index.packages.find(
    (record) => record.name === '@asyra/input-system'
  )

  input.entries[0].calls = input.entries[0].calls.filter(
    (call) => call !== 'default.shortcuts.api.registerShortcuts'
  )
  saveJson(root, inventory, index)
  assert.throws(() => writeBundle(root), /registerShortcuts/)
})

test('the guide allowlist rejects unrelated private App documents', () => {
  const root = fixture()
  const file = `${PLUGIN}/bundle.config.json`
  const config = JSON.parse(read(root, file))

  config.documents.push('apps/starter-app/docs/private-notes.md')
  saveJson(root, file, config)
  assert.throws(() => createBundle(root), /Unapproved guide source/)
})

test('same inputs reproduce identical bytes; document changes require regeneration and a release bump', () => {
  const root = fixture()
  const baseline = checkBundle(root)

  assert.deepEqual(createBundle(root).record, baseline)
  writeBundle(root)
  assert.deepEqual(checkBundle(root), baseline)
  const guide = 'docs/public/learn/canonical-state.md'

  write(root, guide, read(root, guide) + '\nNew documented boundary.\n')
  assert.throws(() => checkBundle(root), /Stale bundle/)
  writeBundle(root)
  assert.throws(() => checkBundle(root, baseline), /bump the plugin version/)
  const nextVersion = baseline.pluginVersion.replace(/\d+$/, (patch) =>
    String(Number(patch) + 1)
  )

  changeVersion(root, nextVersion)
  writeBundle(root)
  assert.equal(checkBundle(root, baseline).pluginVersion, nextVersion)
  const later = checkBundle(root)

  changeVersion(root, '0.1.0')
  writeBundle(root)
  assert.throws(() => checkBundle(root, later), /older/)
})

test('Skill changes are versioned and package reference changes invalidate the bundle', () => {
  const root = fixture()
  const baseline = checkBundle(root)

  write(
    root,
    `${PLUGIN}/${SKILL}/SKILL.md`,
    read(root, `${PLUGIN}/${SKILL}/SKILL.md`) + '\nAdditional guidance.\n'
  )
  assert.throws(() => checkBundle(root), /Changed or stale/)
  writeBundle(root)
  assert.throws(() => checkBundle(root, baseline), /bump/)
  const inventory = JSON.parse(
    read(root, 'docs/public/generated/package-reference.json')
  )

  inventory.packages.find((item) => item.name === '@asyra/core').version =
    '99.0.0'
  saveJson(root, 'docs/public/generated/package-reference.json', inventory)
  assert.throws(() => checkBundle(root), /Stale bundle/)
})

test('package metadata, formatting and ordering do not change the Skill identity', () => {
  const root = fixture()
  const baseline = writeBundle(root)
  const file = 'docs/public/generated/package-reference.json'
  const inventory = JSON.parse(read(root, file))

  inventory.packages.reverse()
  inventory.packages[0].description = 'Updated public catalog description'
  write(root, file, JSON.stringify(inventory))
  assert.deepEqual(checkBundle(root, baseline), baseline)
})

test('export generates current guides and identity without rewriting the maintained plugin', () => {
  const root = fixture()

  writeBundle(root)
  const before = read(root, RECORD)
  const guide = 'docs/public/learn/canonical-state.md'

  write(root, guide, read(root, guide) + '\nNew canonical guidance.\n')
  const record = exportSkill(root, 'dist/skill')

  assert.notEqual(record.contentDigest, JSON.parse(before).contentDigest)
  assert.equal(read(root, RECORD), before)
  assert.deepEqual(inspectSkill(path.join(root, 'dist/skill')), record)
  assert.match(
    read(root, `dist/skill/references/${guide}`),
    /New canonical guidance/
  )
  assert.throws(() => checkBundle(root), /Stale bundle/)
})

test('export ignores retained reference copies and excludes unrelated plugin files', () => {
  const root = fixture()
  const guide = 'docs/public/learn/canonical-state.md'

  write(
    root,
    `${PLUGIN}/${SKILL}/references/${guide}`,
    'Outdated generated copy'
  )
  write(root, `${PLUGIN}/${SKILL}/private.txt`, 'not distributable')
  const record = exportSkill(root, 'dist/skill')

  assert.deepEqual(inspectSkill(path.join(root, 'dist/skill')), record)
  assert.doesNotMatch(
    read(root, `dist/skill/references/${guide}`),
    /Outdated generated copy/
  )
  assert.ok(!fs.existsSync(path.join(root, 'dist/skill/private.txt')))
})

test('missing inputs fail before any generated file is replaced', () => {
  const root = fixture()
  const before = read(root, RECORD)

  fs.unlinkSync(path.join(root, 'docs/public/build/ai-actions.md'))
  assert.throws(() => writeBundle(root), /ENOENT/)
  assert.equal(read(root, RECORD), before)
})

test('unlisted files and secrets never enter a deliverable', () => {
  const root = fixture()

  write(root, `${PLUGIN}/.env`, 'secret=fixture-only')
  assert.throws(() => checkBundle(root), /Unexpected plugin file/)
  assert.throws(() => writeBundle(root), /unexpected or modified file/)
  assert.equal(read(root, `${PLUGIN}/.env`), 'secret=fixture-only')
})

test('source traversal and symlinked destinations cannot escape the checkout', () => {
  const root = fixture()

  saveJson(root, `${PLUGIN}/bundle.config.json`, {
    ...JSON.parse(read(root, `${PLUGIN}/bundle.config.json`)),
    documents: ['docs/public/../../.env.md']
  })
  assert.throws(() => writeBundle(root), /Unsafe bundle path/)
  const clean = fixture()
  const destination = path.join(clean, PLUGIN, SKILL, 'references')
  const saved = path.join(clean, 'saved-references')

  fs.renameSync(destination, saved)
  linkFixture(saved, destination, 'dir')
  assert.throws(() => writeBundle(clean), /Symlink bundle path/)
  assert.throws(
    () => inspectPlugin(path.join(clean, PLUGIN)),
    /Symlink bundle path/
  )
})

test('symlinked input files are rejected before writes', () => {
  const root = fixture()
  const source = path.join(root, 'docs/public/learn/canonical-state.md')
  const saved = path.join(root, 'saved-guide.md')

  fs.renameSync(source, saved)
  linkFixture(saved, source)
  assert.throws(() => writeBundle(root), /Symlink bundle path/)
})

test('removed allowlist entries remove only unchanged previously generated guides', () => {
  const root = fixture()
  const config = JSON.parse(read(root, `${PLUGIN}/bundle.config.json`))
  const removed = config.documents.pop()

  saveJson(root, `${PLUGIN}/bundle.config.json`, config)
  writeBundle(root)
  assert.equal(
    fs.existsSync(path.join(root, PLUGIN, SKILL, 'references', removed)),
    false
  )
  checkBundle(root)
  const modified = fixture()

  saveJson(modified, `${PLUGIN}/bundle.config.json`, config)
  write(
    modified,
    `${PLUGIN}/${SKILL}/references/${removed}`,
    'local user change'
  )
  assert.throws(() => writeBundle(modified), /unexpected or modified file/)
  assert.equal(
    read(modified, `${PLUGIN}/${SKILL}/references/${removed}`),
    'local user change'
  )
})

test('invalid versions, record formats and marketplace paths reject', () => {
  const root = fixture()

  changeVersion(root, 'latest')
  assert.throws(() => writeBundle(root), /version/)
  changeVersion(root, '0.1.0')
  const record = JSON.parse(read(root, RECORD))

  record.schemaVersion = 99
  saveJson(root, RECORD, record)
  assert.throws(
    () => inspectPlugin(path.join(root, PLUGIN)),
    /Invalid bundle identity/
  )
  const clean = fixture()
  const market = JSON.parse(read(clean, '.agents/plugins/marketplace.json'))

  market.plugins[0].source.path = '../elsewhere'
  saveJson(clean, '.agents/plugins/marketplace.json', market)
  assert.throws(() => checkBundle(clean), /marketplace/)
})

test('reference conversion keeps code and bundled links, externalizes provenance links', () => {
  const source =
    '[local](b.md) [owner](../../ai/framework/README.md)\n```md\n[code](missing.md)\n```\n'
  const rendered = renderReference('docs/public/a.md', source, [
    'docs/public/a.md',
    'docs/public/b.md'
  ])

  assert.ok(rendered.includes('[local](b.md)'))
  assert.ok(rendered.includes('[code](missing.md)'))
  assert.ok(rendered.includes('target="_blank" rel="noopener noreferrer"'))
  assert.ok(
    rendered.includes(
      'https://github.com/karote00/asyra/blob/main/ai/framework/README.md'
    )
  )
})

test('CLI rejects unsupported arguments without touching its bundle', () => {
  const before = read(ROOT, RECORD)

  assert.throws(() => runBundle(['--write', '--unknown']), /Usage:/)
  assert.equal(read(ROOT, RECORD), before)
})

test('release listing includes bounded text, starter prompts and the packaged square icon', () => {
  const manifest = JSON.parse(read(ROOT, `${PLUGIN}/.codex-plugin/plugin.json`))
  const listing = manifest.interface

  assert.ok(listing, 'Missing release listing')
  for (const key of ['displayName', 'shortDescription']) {
    assert.ok(listing[key]?.length > 0 && listing[key].length <= 30)
  }

  assert.ok(
    listing.longDescription?.length > 0 &&
      listing.longDescription.length <= 4000
  )
  assert.ok(
    listing.developerName?.length > 0 && listing.developerName.length <= 80
  )
  assert.equal(listing.category, 'Developer Tools')
  assert.deepEqual(listing.capabilities, [])
  assert.ok(
    listing.defaultPrompt.length > 0 && listing.defaultPrompt.length <= 3
  )
  for (const prompt of listing.defaultPrompt) {
    assert.ok(prompt.length <= 128)
  }

  for (const key of ['logo', 'composerIcon']) {
    assert.equal(listing[key], './assets/icon.svg')
    const svg = read(ROOT, `${PLUGIN}/assets/icon.svg`)

    assert.match(svg, /viewBox="0 0 64 64"/)
    const record = JSON.parse(read(ROOT, RECORD))

    assert.ok(record.files['assets/icon.svg'])
  }
})

test('Asyra Skill uses the unified plugin and Skill installation identity', () => {
  const manifest = JSON.parse(read(ROOT, `${PLUGIN}/.codex-plugin/plugin.json`))
  const market = JSON.parse(read(ROOT, '.agents/plugins/marketplace.json'))
  const entry = market.plugins.find((item) => item.name === manifest.name)

  assert.equal(manifest.name, 'asyra-skill')
  assert.equal(manifest.interface.displayName, 'Asyra Skill')
  assert.equal(entry.source.path, `./${PLUGIN}`)
  assert.deepEqual(fs.readdirSync(path.join(ROOT, PLUGIN, 'skills')), [
    manifest.name
  ])
  assert.ok(
    read(ROOT, `${PLUGIN}/${SKILL}/SKILL.md`).startsWith(
      `---\nname: ${manifest.name}\n`
    )
  )
  const record = inspectPlugin(path.join(ROOT, PLUGIN))

  assert.ok(record.files[`${SKILL}/SKILL.md`])
})

test('both host manifests are generated from one neutral release identity', () => {
  const root = fixture()

  changeVersion(root, '1.2.3')
  writeBundle(root)
  const identity = JSON.parse(
    read(root, `${PLUGIN}/bundle.config.json`)
  ).identity

  for (const host of ['codex', 'claude']) {
    const file = `${PLUGIN}/.${host}-plugin/plugin.json`
    const manifest = JSON.parse(read(root, file))

    for (const [key, value] of Object.entries(identity)) {
      assert.deepEqual(manifest[key], value)
    }

    manifest.version = '1.2.2'
    saveJson(root, file, manifest)
    assert.throws(() => checkBundle(root), /identity|stale/)
    writeBundle(root)
  }

  assert.equal(checkBundle(root).pluginVersion, '1.2.3')
})

test('standalone Skill is byte-identical across documented host locations', () => {
  const root = fixture()
  const record = checkBundle(root)

  for (const location of ['.agents/skills', '.claude/skills', '.grok/skills']) {
    const relative = path.posix.join('consumer', location, 'asyra-skill')

    exportSkill(root, relative)
    const destination = path.join(root, relative)

    assert.deepEqual(inspectSkill(destination), record)
    for (const file of Object.keys(record.files).filter((file) =>
      file.startsWith(`${SKILL}/`)
    )) {
      assert.equal(
        read(root, `${relative}/${file.slice(SKILL.length + 1)}`),
        read(root, `${PLUGIN}/${file}`)
      )
    }

    assert.equal(read(root, `${relative}/bundle.json`), read(root, RECORD))
    assert.ok(!fs.existsSync(path.join(destination, '.codex-plugin')))
  }

  // No source checkout or plugin manifest is needed to verify the relocated Skill.
  fs.rmSync(path.join(root, PLUGIN), { recursive: true })
  assert.deepEqual(
    inspectSkill(path.join(root, 'consumer/.grok/skills/asyra-skill')),
    record
  )
})

test('standalone inspection rejects changed, missing, extra and symlinked resources', () => {
  for (const mutation of ['changed', 'missing', 'extra', 'symlink']) {
    const root = fixture()

    exportSkill(root, 'consumer/asyra-skill')
    const destination = path.join(root, 'consumer/asyra-skill')
    const resource = 'references/apps/starter-app/docs/ARCHITECTURE.md'

    if (mutation === 'changed') {
      write(destination, resource, 'changed')
    }

    if (mutation === 'missing') {
      fs.unlinkSync(path.join(destination, resource))
    }

    if (mutation === 'extra') {
      write(destination, 'private.txt', 'not distributable')
    }

    if (mutation === 'symlink') {
      fs.renameSync(
        path.join(destination, resource),
        path.join(root, 'original.md')
      )
      linkFixture(
        path.join(root, 'original.md'),
        path.join(destination, resource)
      )
    }

    assert.throws(
      () => inspectSkill(destination),
      /stale|ENOENT|Unexpected|Symlink/
    )
  }
})

test('Skill export refuses overwrites, traversal, symlinks and missing sources', () => {
  const root = fixture()

  write(root, 'existing/keep.txt', 'user data')
  for (const destination of [
    'existing',
    '../outside',
    '/outside',
    'consumer/../outside'
  ]) {
    assert.throws(() => exportSkill(root, destination), /must not exist|Unsafe/)
  }

  assert.equal(read(root, 'existing/keep.txt'), 'user data')
  linkFixture(path.join(root, 'existing'), path.join(root, 'linked'), 'dir')
  assert.throws(() => exportSkill(root, 'linked/skill'), /Symlink/)
  assert.throws(
    () => exportSkill(root, `${PLUGIN}/${SKILL}/nested`),
    /inside its source/
  )
  assert.throws(
    () => exportSkill(root, `${PLUGIN}/exported-skill`),
    /inside its source/
  )
  fs.unlinkSync(path.join(root, 'docs/public/learn/canonical-state.md'))
  assert.throws(() => exportSkill(root, 'new-skill'), /ENOENT/)
  assert.ok(!fs.existsSync(path.join(root, 'new-skill')))
})

test('public Skill distribution advertises only maintained installer routes', () => {
  for (const file of [
    `${PLUGIN}/README.md`,
    `${PLUGIN}/${SKILL}/references/docs/public/start/install-skill.md`
  ]) {
    assert.doesNotMatch(
      read(ROOT, file),
      /vercel|npx skills (?:add|update)/i,
      file
    )
  }
})

test('current installation guides point to the published Skill release', () => {
  const { identity } = JSON.parse(read(ROOT, `${PLUGIN}/bundle.config.json`))
  const tag = `${identity.name}-v0.1.22`
  const releaseUrl = `https://github.com/karote00/asyra/releases/tag/${tag}`
  const guide = 'docs/public/start/install-skill.md'

  for (const file of [
    'README.md',
    guide,
    `${PLUGIN}/README.md`,
    `${PLUGIN}/${SKILL}/references/${guide}`
  ]) {
    assert.ok(read(ROOT, file).includes(releaseUrl), file)
  }

  assert.ok(read(ROOT, `${PLUGIN}/README.md`).includes(`--ref ${tag}`))
})
