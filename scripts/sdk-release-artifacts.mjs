import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { packageArtifactIntegrity } from './release-package-artifacts.js'
import { readJson, sdkDirectory, stageSdkPackage } from './sdk-package.mjs'

function sourceIdentity(root) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' })

  const revision = git('rev-parse', 'HEAD').trim()
  const hash = createHash('sha256').update(revision)
  const changed =
    git('diff', '--name-only', '--no-renames', '-z', 'HEAD') +
    git('ls-files', '--others', '--exclude-standard', '-z')

  for (const file of changed.split('\0').filter(Boolean).sort()) {
    const source = path.join(root, file)

    hash.update(JSON.stringify(file))
    hash.update(
      fs.existsSync(source)
        ? createHash('sha256').update(fs.readFileSync(source)).digest('hex')
        : 'deleted'
    )
  }

  return { revision, fingerprint: hash.digest('hex') }
}

function pack(root, scratch, record, versions) {
  const source = sdkDirectory(root, record.name)
  const stage = path.join(scratch, path.basename(source))
  const manifest = stageSdkPackage(source, stage, versions)
  const [packed] = JSON.parse(
    execFileSync(
      'npm',
      [
        'pack',
        stage,
        '--pack-destination',
        scratch,
        '--ignore-scripts',
        '--json'
      ],
      { cwd: scratch, encoding: 'utf8' }
    )
  )

  if (packed.name !== manifest.name || packed.version !== manifest.version) {
    throw new Error('Unexpected packed SDK name or version: ' + packed.id)
  }

  const entries = new Set(packed.files.map((file) => './' + file.path))

  const verifyExport = (value) => {
    if (typeof value === 'string') {
      if (!entries.has(value)) {
        throw new Error('Missing packaged export: ' + value)
      }
    } else {
      Object.values(value).forEach(verifyExport)
    }
  }

  verifyExport(manifest.exports)
  fs.rmSync(stage, { recursive: true })

  return {
    name: manifest.name,
    version: manifest.version,
    filename: packed.filename,
    integrity: packed.integrity
  }
}

export function prepareSdkRelease({ root, group, registry, config, ordered }) {
  const identity = sourceIdentity(root)
  const key = createHash('sha256')
    .update(JSON.stringify([identity, registry, config]))
    .digest('hex')
  const parent = path.join(root, 'tmp/sdk-releases', group)
  const directory = path.join(parent, key)

  if (!fs.existsSync(directory)) {
    fs.mkdirSync(parent, { recursive: true })
    const scratch = fs.mkdtempSync(path.join(parent, 'prepare-'))

    try {
      const tasks = ordered.map(({ name }) => 'build:' + path.basename(name))

      execFileSync(
        'yarn',
        [
          'turbo',
          'run',
          ...tasks,
          '--concurrency=1',
          '--output-logs=errors-only'
        ],
        { cwd: root, stdio: 'inherit' }
      )
      const versions = { ...config.requires, ...config.packages }
      const packages = ordered.map((record) =>
        pack(root, scratch, record, versions)
      )

      fs.writeFileSync(
        path.join(scratch, 'release.json'),
        JSON.stringify({ ...identity, registry, config, packages }, null, 2) +
          '\n'
      )
      try {
        fs.renameSync(scratch, directory)
      } catch (error) {
        if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) {
          throw error
        }
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true })
    }
  }

  const { packages } = readJson(path.join(directory, 'release.json'))

  if (packages.length !== ordered.length) {
    throw new Error('Incomplete SDK release receipt')
  }

  return packages.map((record, index) => {
    const archive = path.join(directory, record.filename)

    if (
      record.name !== ordered[index].name ||
      record.version !== config.packages[record.name] ||
      packageArtifactIntegrity(archive) !== record.integrity
    ) {
      throw new Error('Invalid retained SDK archive: ' + archive)
    }

    return { ...record, archive }
  })
}
