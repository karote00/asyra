import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { URL, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { artifactIntegrity, writeGuidance } from './release-guidance.mjs'

const packageName = '@asyra/domain-knowledge'

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

function verifyInstall({
  directory,
  source,
  spec,
  npm,
  integrity,
  registryInstall
}) {
  const consumer = fs.mkdtempSync(path.join(directory, 'consumer-'))

  try {
    fs.writeFileSync(
      path.join(consumer, 'package.json'),
      '{"name":"knowledge-consumer","private":true}'
    )
    npm(
      [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--save-exact',
        '--cache=' + path.join(consumer, 'npm-cache'),
        spec
      ],
      consumer
    )
    const installed = readJson(path.join(consumer, 'package-lock.json'))
      .packages['node_modules/' + packageName]

    assert.equal(installed.integrity, integrity)
    if (registryInstall) {
      assert.match(installed.resolved, /^https?:\/\//)
    }

    const resolve = createRequire(path.join(consumer, 'package.json')).resolve

    for (const name of fs.readdirSync(source)) {
      assert.deepEqual(
        fs.readFileSync(resolve(packageName + '/' + name)),
        fs.readFileSync(path.join(source, name)),
        name
      )
    }
  } finally {
    fs.rmSync(consumer, { recursive: true, force: true })
  }
}

export async function releaseKnowledge(root, argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      plan: { type: 'boolean' },
      publish: { type: 'boolean' },
      verify: { type: 'boolean' },
      registry: { type: 'string', default: 'https://registry.npmjs.org/' }
    }
  })

  assert.equal(
    [values.plan, values.publish, values.verify].filter(Boolean).length,
    1,
    'Choose exactly one of --plan, --publish or --verify'
  )
  const registry = new URL(values.registry)

  assert.ok(
    (registry.protocol === 'https:' ||
      (registry.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(registry.hostname))) &&
      !registry.username &&
      !registry.password &&
      !registry.search &&
      !registry.hash,
    'Use an HTTPS registry or a local test registry'
  )

  const git = (args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()

  assert.equal(
    git(['status', '--porcelain']),
    '',
    'Knowledge release requires a clean source commit'
  )
  const sourceSha = git(['rev-parse', 'HEAD'])
  const source = path.join(root, 'domain-knowledge')
  const manifest = readJson(path.join(source, 'package.json'))

  assert.equal(manifest.name, packageName)
  assert.match(manifest.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
  assert.equal(manifest.contentOnly, true)
  const spec = packageName + '@' + manifest.version
  const registryId = createHash('sha256')
    .update(registry.href)
    .digest('hex')
    .slice(0, 16)
  const directory = path.join(
    root,
    'tmp',
    'knowledge-releases',
    sourceSha,
    registryId
  )

  fs.mkdirSync(directory, { recursive: true })
  const argsForRegistry = [
    '--registry=' + registry.href,
    '--@asyra:registry=' + registry.href,
    '--cache=' + path.join(directory, 'npm-cache')
  ]

  const npm = (args, cwd = root, stdio = 'pipe') =>
    execFileSync('npm', [...argsForRegistry, ...args], {
      cwd,
      stdio,
      encoding: 'utf8'
    })

  const archive = path.join(
    directory,
    packageName.slice(1).replace('/', '-') + '-' + manifest.version + '.tgz'
  )
  const record = path.join(directory, 'plan.json')
  const identity = {
    name: packageName,
    version: manifest.version,
    sourceSha,
    registry: registry.href
  }

  if (values.plan) {
    execFileSync(
      process.execPath,
      ['--test', 'scripts/__tests__/domain-knowledge.test.mjs'],
      { cwd: root, stdio: 'inherit' }
    )
    const [packed] = JSON.parse(
      npm([
        'pack',
        source,
        '--ignore-scripts',
        '--pack-destination',
        directory,
        '--json'
      ])
    )

    assert.equal(packed.filename, path.basename(archive))
    assert.deepEqual(
      packed.files.map((item) => item.path).sort(),
      fs.readdirSync(source).sort()
    )
    const integrity = artifactIntegrity(archive)

    assert.equal(integrity, packed.integrity)
    verifyInstall({ directory, source, spec: archive, npm, integrity })
    writeGuidance(record, { ...identity, integrity })
    console.log('Ready', spec, integrity, archive)

    return
  }

  const { integrity, ...candidate } = readJson(record)

  assert.deepEqual(
    candidate,
    identity,
    'Release plan belongs to different source or registry'
  )
  assert.equal(
    artifactIntegrity(archive),
    integrity,
    'Packed Knowledge artifact changed'
  )
  // Compare the retained candidate with the checked-out sources before writing to npm.
  verifyInstall({ directory, source, spec: archive, npm, integrity })

  function registryHasCandidate() {
    let bytes

    try {
      bytes = JSON.parse(
        npm(['view', spec, 'dist.integrity', '--json', '--prefer-online'])
      )
    } catch (error) {
      if (/\bE404\b/.test(error.stderr ?? '')) {
        return false
      }

      throw error
    }

    assert.equal(
      bytes,
      integrity,
      'Published Knowledge version has different bytes'
    )

    return true
  }

  const receipt = path.join(directory, 'accepted.json')

  if (!registryHasCandidate()) {
    if (values.publish && !fs.existsSync(receipt)) {
      npm(
        [
          'publish',
          archive,
          '--ignore-scripts',
          '--access=public',
          '--tag=latest'
        ],
        root,
        'inherit'
      )
      writeGuidance(receipt, { ...identity, integrity })
    } else if (!fs.existsSync(receipt)) {
      throw new Error(
        'Knowledge version is not visible in the selected registry'
      )
    }

    // npm can accept an upload before the version is publicly installable.
    const deadline = Date.now() + 10 * 60_000

    while (!registryHasCandidate()) {
      assert.ok(
        Date.now() < deadline,
        'Registry processing still pending. Retry with --verify.'
      )
      await wait(5000)
    }
  }

  verifyInstall({
    directory,
    source,
    spec,
    npm,
    integrity,
    registryInstall: true
  })
  writeGuidance(path.join(directory, 'verified.json'), {
    ...identity,
    integrity
  })
  console.log('Verified', spec, integrity)
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await releaseKnowledge(
    path.resolve(import.meta.dirname, '..'),
    process.argv.slice(2)
  )
}
