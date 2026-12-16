/* eslint-disable @typescript-eslint/no-require-imports -- Restores node_modules before package code is available. */
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { digestSelection } = require('./validation-parity.cjs')
const { plannedInstallation, restoreTools } = require('./installed-tools.cjs')
const { runtime } = require('./check-reuse.cjs')

const digest = (value) =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

const positive = (value) =>
  typeof value === 'string' && /^[1-9]\d*$/.test(value)

function profileKey({ inputs, environment, mode, owners }) {
  if (!digest(inputs) || !digest(environment)) {
    return
  }

  if (mode === 'project') {
    return digestSelection([inputs, environment, mode])
  }

  if (
    !['focus', 'tools'].includes(mode) ||
    !Array.isArray(owners) ||
    !owners.length ||
    owners.some(
      (name) => !/^(?:@[a-z0-9-]+\/)?[a-z0-9][a-z0-9-]*$/.test(name)
    ) ||
    new Set(owners).size !== owners.length
  ) {
    return
  }

  // The root is implicit for worker focus and explicit for script tools.
  // Only the latter disables lifecycle scripts.
  return digestSelection([inputs, environment, mode, [...owners].sort()])
}

function validRecord(key, record) {
  if (!digest(key) || !positive(record?.run) || !digest(record.digest)) {
    return false
  }

  return (
    record.name === 'source-tools-' + record.run ||
    (typeof record.name === 'string' &&
      /^installed-[1-9]\d*-/.test(record.name) &&
      record.name.split('-').length === 4 &&
      record.name.endsWith('-' + key + '-' + record.digest))
  )
}

// Only the successful predecessor admitted by target-sync may add origins.
// The workflow stores a clean archive's SHA-256 in its immutable artifact name.
function installationCatalog(
  history,
  identity,
  inputs,
  environment,
  artifacts
) {
  const prior = history.identity
  const entries = {}

  if (
    !prior ||
    !positive(prior.run) ||
    !positive(prior.attempt) ||
    prior.base !== identity.base ||
    prior.repository !== identity.repository ||
    prior.run === identity.run ||
    prior.head === identity.head ||
    !digest(inputs) ||
    !digest(environment)
  ) {
    return entries
  }

  const saved = history.workspaces?.installations

  if (saved?.inputs === inputs && saved.environment === environment) {
    for (const [key, value] of Object.entries(saved.entries)) {
      if (validRecord(key, value) && value.run !== identity.run) {
        entries[key] = value
      }
    }
  }

  const seen = new Set()

  for (const { name, expired } of artifacts) {
    if (
      expired !== false ||
      !name?.startsWith('installed-' + prior.attempt + '-')
    ) {
      continue
    }

    const [, , key, hash] = name.split('-')
    const record = { name, run: prior.run, digest: hash }

    if (!validRecord(key, record)) {
      continue
    }

    if (seen.has(key)) {
      Reflect.deleteProperty(entries, key)
    } else {
      entries[key] = record
    }

    seen.add(key)
  }

  const tools = plannedInstallation(history, identity, environment)

  if (tools && tools.inputs === inputs) {
    const key = profileKey({ ...tools.install, inputs, environment })

    if (key) {
      entries[key] = {
        name: 'source-tools-' + tools.origin.run,
        run: tools.origin.run,
        digest: tools.digest
      }
    }
  }

  return entries
}

function findInstallation(entries, request) {
  const key = profileKey(request)
  const record = entries[key]

  if (validRecord(key, record)) {
    return record
  }
}

function restoreInstallation(record, io) {
  if (!record) {
    return false
  }

  try {
    io.download(record)
  } catch {
    console.log(
      'Installation artifact unavailable. Installing selected dependencies.'
    )

    return false
  }

  // Extraction failure is fatal. Never install over a partially restored tree.
  return restoreTools(record, io.hash, io.extract)
}

const directory = 'tmp/ci-installation'
const archive = directory + '/tools.tar.zst'

const hash = () =>
  execFileSync('sha256sum', [archive], { encoding: 'utf8' }).split(' ')[0]

function packageInstallation(destination, declarations) {
  if (!fs.statSync('node_modules').isDirectory()) {
    throw new Error('Missing installation')
  }

  const outputs = declarations
    ? [
        execFileSync('find', [
          'packages',
          '-maxdepth',
          '2',
          '-name',
          'dist',
          '-type',
          'd',
          '-print0'
        ])
      ]
    : []

  fs.mkdirSync(destination, { recursive: true })
  const files = execFileSync('find', [
    '.',
    '-name',
    '.git',
    '-prune',
    '-o',
    '-name',
    'node_modules',
    '-prune',
    '-print0'
  ])

  execFileSync(
    'tar',
    ['--zstd', '-cf', destination + '/tools.tar.zst', '--null', '-T', '-'],
    {
      input: Buffer.concat([
        Buffer.from('.yarn/install-state.gz\0'),
        files,
        ...outputs
      ]),
      env: { ...process.env, ZSTD_CLEVEL: '1', ZSTD_NBTHREADS: '2' }
    }
  )
}

function main(env) {
  const operation = process.argv[2]

  if (['package', 'declarations'].includes(operation)) {
    return packageInstallation(
      'tmp/source-runtime',
      operation === 'declarations'
    )
  }

  if (!['snapshot', 'restore'].includes(operation)) {
    throw new Error('Unknown installation operation')
  }

  if (env.CI_CADENCE !== 'change' || env.GITHUB_EVENT_NAME !== 'pull_request') {
    return
  }

  const request = {
    inputs: env.CI_INSTALL_INPUTS,
    environment: runtime(env),
    mode: env.INSTALL_MODE,
    owners: env.WORKSPACE_NAMES?.trim().split(/\s+/)
  }
  const key = profileKey(request)

  if (!key) {
    return
  }

  if (
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() !==
    env.GITHUB_SHA
  ) {
    throw new Error('Unexpected installation checkout')
  }

  const output = (line) => fs.appendFileSync(env.GITHUB_OUTPUT, line + '\n')

  if (operation === 'snapshot') {
    packageInstallation(directory, false)
    output(
      'name=installed-' + env.GITHUB_RUN_ATTEMPT + '-' + key + '-' + hash()
    )

    return
  }

  const record = findInstallation(
    JSON.parse(env.CI_INSTALLATIONS || '{}'),
    request
  )
  const restored = restoreInstallation(record, {
    download: ({ run, name }) =>
      execFileSync(
        'gh',
        ['run', 'download', run, '-n', name, '-D', directory],
        { stdio: 'inherit' }
      ),

    hash: () => (fs.existsSync(archive) ? hash() : ''),

    extract: () =>
      execFileSync('tar', ['--zstd', '-xf', archive], { stdio: 'inherit' })
  })

  if (restored) {
    console.log(
      'Reused verified ' + request.mode + ' installation from run ' + record.run
    )
    output('restored=' + record.digest)
  }
}

if (require.main === module) {
  main(process.env)
}

module.exports = {
  profileKey,
  installationCatalog,
  findInstallation,
  restoreInstallation
}
