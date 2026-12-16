import assert from 'node:assert/strict'
import { URL } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import {
  checkBundle,
  inspectSkill,
  writeBundle
} from '../developer-agent-bundle.mjs'
import {
  ROOT,
  PLUGIN,
  SKILL,
  scratch,
  read,
  write,
  saveJson,
  fixture,
  changeVersion
} from './developer-agent-fixture.mjs'

test('real Skill installers preserve public installs and changed-source updates', () => {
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

  const remote = 'https://github.com/karote00/asyra.git'
  const publicRepository = new URL(remote).pathname.slice(1, -4)
  const skillName = path.basename(SKILL)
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
    spawnSync('tar', ['-x', '-C', baseline], { input: archive.stdout }).status,
    0
  )
  const baselineDirectory = path.join(baseline, PLUGIN, SKILL)
  const candidateRecord = checkBundle(ROOT)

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
      'npx openskills@1.5.0 update ' + skillName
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
    const publicInstalled = path.join(consumer, item.directory, skillName)
    const before = verify(publicInstalled, baselineDirectory)

    invoke(item.update(skillName), consumer, 'public-update')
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
    const installed = path.join(controlled, item.directory, skillName)
    const sourceSkill = path.join(source, PLUGIN, SKILL)
    const initial = verify(installed, sourceSkill)

    assert.deepEqual(fs.readdirSync(path.dirname(installed)), [skillName])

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
    invoke(item.update(skillName), controlled, 'changed-update')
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
      assert.ok(synced.includes(skillName))
      invoke(['sync', '--yes'], controlled, 'sync-repeat')
      assert.equal(read(controlled, 'AGENTS.md'), synced)
      invoke(['read', skillName], controlled, 'read')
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
})
