import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import {
  bundleInputPaths,
  checkBundle,
  createBundle,
  inspectPlugin,
  inspectSkill,
  exportSkill,
  renderReference,
  writeBundle
} from '../developer-agent-bundle.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PLUGIN = 'plugins/asyra-skill'
const SKILL = 'skills/asyra-skill'
const RECORD = `${PLUGIN}/${SKILL}/bundle.json`
const scratch = path.join(ROOT, 'tmp/developer-agent-tests')

fs.mkdirSync(scratch, { recursive: true })

const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8')

const write = (root, file, bytes) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  fs.writeFileSync(path.join(root, file), bytes)
}

const saveJson = (root, file, value) =>
  write(root, file, JSON.stringify(value, null, 2) + '\n')

function fixture() {
  const root = fs.mkdtempSync(path.join(scratch, 'case-'))

  fs.cpSync(path.join(ROOT, PLUGIN), path.join(root, PLUGIN), {
    recursive: true
  })
  for (const file of [
    ...bundleInputPaths(ROOT),
    '.agents/plugins/marketplace.json',
    '.claude-plugin/marketplace.json'
  ]) {
    write(root, file, read(ROOT, file))
  }

  return root
}

function changeVersion(root, version) {
  const file = `${PLUGIN}/bundle.config.json`
  const value = JSON.parse(read(root, file))

  value.identity.version = version
  saveJson(root, file, value)
}

test('public Skill identity and contributor discovery metadata are consistent', () => {
  for (const directory of fs.readdirSync(path.join(ROOT, '.claude/skills'))) {
    const file = `.claude/skills/${directory}/SKILL.md`

    if (!fs.existsSync(path.join(ROOT, file))) {
      continue
    }

    const frontmatter = read(ROOT, file).split('---')[1]

    assert.match(
      frontmatter,
      /metadata:\n(?: {2}[^\n]*\n)*? {2}internal: true\n/,
      file
    )
  }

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

  assert.match(skill, /Default every Feature to `COMMIT_CURRENT`/)
  assert.match(skill, /explicit approval before.*`ROLLBACK`/)
  assert.match(skill, /dragThreshold/)
  assert.match(skill, /never poll presence per sample/)
  assert.match(skill, /derived inputs.*selection/)

  assert.ok(skill.includes(`(${guide}#${anchor})`))
  assert.ok(
    read(destination, guide).includes('## Measure a multi-selection drag')
  )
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
  fs.symlinkSync(saved, destination, 'dir')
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
  fs.symlinkSync(saved, source)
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
  const result = spawnSync(
    process.execPath,
    ['scripts/developer-agent-bundle.mjs', '--write', '--unknown'],
    { cwd: ROOT, encoding: 'utf8' }
  )

  assert.equal(result.status, 1)
  assert.match(result.stderr, /Usage:/)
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
      fs.symlinkSync(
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
  fs.symlinkSync(path.join(root, 'existing'), path.join(root, 'linked'), 'dir')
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

test(
  'real Skill installers preserve public installs and changed-source updates',
  {
    skip: process.env.RUN_SKILL_INSTALLER_TESTS !== '1'
  },
  () => {
    const root = fs.mkdtempSync(path.join(scratch, 'installers-'))
    const toolsRoot = path.join(ROOT, 'tmp/skill-installers/tools/node_modules')
    const preload = path.join(root, 'installer-home.cjs')

    write(
      root,
      'installer-home.cjs',
      `// Isolate installer-owned home/temp files without changing the user's HOME.
const os = require('node:os')
const { syncBuiltinESMExports } = require('node:module')
const path = require('node:path')
const fs = require('node:fs')
const root = process.env.INSTALLER_TEST_ROOT
if (!root || !path.isAbsolute(root))
  throw new Error('Installer test root required')
for (const name of ['home', 'temp'])
  fs.mkdirSync(path.join(root, name), { recursive: true })
os.homedir = () => path.join(root, 'home')
os.tmpdir = () => path.join(root, 'temp')
syncBuiltinESMExports()
`
    )
    const env = {
      ...process.env,
      INSTALLER_TEST_ROOT: root,
      NODE_OPTIONS: `--require=${JSON.stringify(preload)}`,
      TMPDIR: path.join(root, 'temp'),
      XDG_STATE_HOME: path.join(root, 'state'),
      DISABLE_TELEMETRY: '1',
      DO_NOT_TRACK: '1',
      GIT_TERMINAL_PROMPT: '0',
      GIT_LFS_SKIP_SMUDGE: '1'
    }

    fs.mkdirSync(env.TMPDIR, { recursive: true })

    const run = (command, args, cwd, label) => {
      const result = spawnSync(command, args, {
        cwd,
        env,
        encoding: 'utf8',
        timeout: 150_000,
        maxBuffer: 8 * 1024 * 1024
      })

      write(root, `${label}.log`, (result.stdout || '') + (result.stderr || ''))
      assert.equal(
        result.status,
        0,
        `${label}: ${result.error?.message || result.stderr?.slice(-1000) || result.stdout?.slice(-1000)}; logs: ${root}`
      )

      return result.stdout
    }

    const git = (args, cwd, label) => run('git', args, cwd, label)

    const verify = (directory, expectedDirectory) => {
      const record = JSON.parse(read(expectedDirectory, 'bundle.json'))

      assert.deepEqual(JSON.parse(read(directory, 'bundle.json')), record)
      const prefix = Object.keys(record.files)
        .find((entry) => entry.endsWith('/SKILL.md'))
        .slice(0, -9)

      for (const file of Object.keys(record.files).filter((file) =>
        file.startsWith(`${prefix}/`)
      )) {
        const relative = file.slice(prefix.length + 1)

        assert.deepEqual(
          fs.readFileSync(path.join(directory, relative)),
          fs.readFileSync(path.join(expectedDirectory, relative)),
          relative
        )
      }

      const markdown = fs
        .readdirSync(path.join(directory, 'references'), { recursive: true })
        .filter((file) => file.endsWith('.md'))

      for (const relative of [
        'SKILL.md',
        ...markdown.map((file) => `references/${file}`)
      ]) {
        for (const [, href] of read(directory, relative)
          .replace(/```[\s\S]*?```/g, '')
          .matchAll(/(?<!!)\[[^\]\n]+\]\(([^\s)]+)\)/g)) {
          if (/^(https?:|#)/.test(href)) {
            continue
          }

          const target = path.resolve(
            directory,
            path.dirname(relative),
            href.split('#')[0]
          )

          assert.ok(target.startsWith(directory + path.sep), href)
          assert.ok(fs.existsSync(target), href)
        }
      }

      return {
        version: record.pluginVersion,
        digest: record.contentDigest,
        referenceCount: markdown.length
      }
    }

    const publicRepository = 'karote00/asyra'
    const base = process.env.INSTALLER_BASE_REF

    assert.match(
      base || '',
      /^[a-f0-9]{40}$/,
      'Supply the reviewed baseline commit'
    )
    const baseline = path.join(root, 'public-baseline')

    fs.mkdirSync(baseline)
    const archive = spawnSync('git', ['archive', base, `${PLUGIN}/${SKILL}`], {
      cwd: ROOT,
      maxBuffer: 8 * 1024 * 1024
    })

    assert.equal(archive.status, 0)
    assert.equal(
      spawnSync('tar', ['-x', '-C', baseline], { input: archive.stdout })
        .status,
      0
    )
    const baselineDirectory = path.join(baseline, PLUGIN, SKILL)
    const candidateRecord = checkBundle(ROOT)
    const remote = 'https://github.com/karote00/asyra.git'

    const publicHead = () =>
      git(['ls-remote', remote, 'refs/heads/main'], ROOT, 'public-head')
        .trim()
        .split(/\s+/)[0]

    assert.equal(
      publicHead(),
      base,
      'Public main moved; select a fresh reviewed baseline'
    )
    for (const document of [
      `${PLUGIN}/README.md`,
      'docs/public/start/install-skill.md'
    ]) {
      for (const command of [
        `npx openskills@1.5.0 install ${publicRepository}/${PLUGIN}/${SKILL} --universal --yes`,
        'npx openskills@1.5.0 update asyra-skill'
      ]) {
        assert.ok(
          read(ROOT, document).includes(command),
          `Missing command in ${document}`
        )
      }
    }

    const cases = [
      {
        name: 'openskills',
        version: '1.5.0',
        cli: 'openskills/dist/cli.js',
        directory: '.agent/skills',
        publicSource: `${publicRepository}/${PLUGIN}/${SKILL}`,

        install: (value) => ['install', value, '--universal', '--yes'],

        update: (name) => ['update', name]
      }
    ]
    const report = {
      baseline: base,
      candidate: candidateRecord.pluginVersion,
      tools: []
    }

    const initialize = (source) => {
      git(['init', '-b', 'main'], source, 'source-init')
      git(['config', 'user.name', 'Installer Test'], source, 'source-name')
      git(
        ['config', 'user.email', 'installer-test@example.invalid'],
        source,
        'source-email'
      )
      git(['add', '.'], source, 'source-add')
      git(
        ['commit', '-m', 'Controlled pre-update fixture'],
        source,
        'source-baseline'
      )
    }

    for (const item of cases) {
      const cli = path.join(toolsRoot, item.cli)

      assert.equal(
        JSON.parse(read(toolsRoot, `${item.name}/package.json`)).version,
        item.version
      )

      const invoke = (args, cwd, suffix) =>
        run(process.execPath, [cli, ...args], cwd, `${item.name}-${suffix}`)

      const consumer = path.join(root, `${item.name}-public`)

      fs.mkdirSync(consumer)
      write(
        consumer,
        'AGENTS.md',
        '# Consumer rules\n\nPreserve these instructions.\n'
      )
      invoke(item.install(item.publicSource), consumer, 'public-install')
      const publicInstalled = path.join(consumer, item.directory, 'asyra-skill')
      const before = verify(publicInstalled, baselineDirectory)

      invoke(item.update('asyra-skill'), consumer, 'public-update')
      assert.deepEqual(verify(publicInstalled, baselineDirectory), before)
      assert.equal(
        read(consumer, 'AGENTS.md'),
        '# Consumer rules\n\nPreserve these instructions.\n'
      )

      // A full discovery fixture uses the actual contributor Skills and marketplace.
      // The older version here is synthetic, not a previously released identity.
      const source = fixture()

      changeVersion(source, '0.1.11')
      const reference = 'docs/public/start/extend-with-ai.md'

      write(
        source,
        reference,
        read(source, reference) + '\nControlled pre-update fixture.\n'
      )
      writeBundle(source)
      initialize(source)
      const controlled = path.join(root, `${item.name}-controlled`)

      fs.mkdirSync(controlled)
      write(controlled, 'keep.txt', 'Consumer data\n')
      write(
        controlled,
        'AGENTS.md',
        '# Consumer rules\n\nPreserve these instructions.\n'
      )
      // Exercise the exact GitHub shorthand without publishing an unvalidated PR.
      // Only Git transport is redirected; the CLI/parser/discovery remain unmodified.
      const previousCount = env.GIT_CONFIG_COUNT
      const previousKey = env.GIT_CONFIG_KEY_0
      const previousValue = env.GIT_CONFIG_VALUE_0

      env.GIT_CONFIG_COUNT = '1'
      env.GIT_CONFIG_KEY_0 = `url.file://${source}.insteadOf`
      env.GIT_CONFIG_VALUE_0 = remote.replace(/\.git$/, '')
      const candidateSource = `${publicRepository}/${PLUGIN}/${SKILL}`

      invoke(item.install(candidateSource), controlled, 'candidate-install')
      const installed = path.join(controlled, item.directory, 'asyra-skill')
      const sourceSkill = path.join(source, PLUGIN, SKILL)
      const initial = verify(installed, sourceSkill)

      assert.deepEqual(fs.readdirSync(path.dirname(installed)), ['asyra-skill'])

      fs.rmSync(path.join(source, PLUGIN), { recursive: true })
      fs.cpSync(path.join(ROOT, PLUGIN), path.join(source, PLUGIN), {
        recursive: true
      })
      git(['add', '.'], source, `${item.name}-add-candidate`)
      git(
        ['commit', '-m', 'Reviewed candidate Skill'],
        source,
        `${item.name}-candidate`
      )
      invoke(item.update('asyra-skill'), controlled, 'changed-update')
      const updated = verify(installed, path.join(ROOT, PLUGIN, SKILL))

      assert.notEqual(initial.digest, updated.digest)
      assert.notEqual(initial.version, updated.version)
      const snapshot = path.join(root, `${item.name}-snapshot`)

      fs.cpSync(installed, snapshot, { recursive: true, dereference: true })
      if (fs.existsSync(path.join(snapshot, '.openskills.json'))) {
        fs.unlinkSync(path.join(snapshot, '.openskills.json'))
      }

      inspectSkill(snapshot)
      if (item.name === 'openskills') {
        invoke(['sync', '--yes'], controlled, 'sync')
        const synced = read(controlled, 'AGENTS.md')

        assert.ok(synced.includes('Preserve these instructions.'))
        assert.ok(synced.includes('asyra-skill'))
        invoke(['sync', '--yes'], controlled, 'sync-repeat')
        assert.equal(read(controlled, 'AGENTS.md'), synced)
        invoke(['read', 'asyra-skill'], controlled, 'read')
      }

      assert.equal(read(controlled, 'keep.txt'), 'Consumer data\n')
      for (const [key, value] of Object.entries({
        GIT_CONFIG_COUNT: previousCount,
        GIT_CONFIG_KEY_0: previousKey,
        GIT_CONFIG_VALUE_0: previousValue
      })) {
        if (value === undefined) {
          Reflect.deleteProperty(env, key)
        } else {
          env[key] = value
        }
      }

      report.tools.push({
        name: item.name,
        installerVersion: item.version,
        public: before,
        candidateSource,
        transport: 'project-local Git URL rewrite',
        initial,
        updated,
        consumer,
        controlled
      })
    }

    assert.equal(
      publicHead(),
      base,
      'Public source must remain fixed during trials'
    )
    saveJson(root, 'report.json', report)
    console.log(`Installer evidence: ${root}/report.json`)
  }
)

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
