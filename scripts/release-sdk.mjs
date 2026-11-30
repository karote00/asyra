import { execFileSync } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { URL, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { createFrameworkPublishOrder } from './publish-framework-release.js'
import { prepareSdkRelease } from './sdk-release-artifacts.mjs'
import { readJson, sdkDirectory } from './sdk-package.mjs'

export function readSdkRelease(
  root,
  group,
  directory = path.join(root, 'release-configs/sdk')
) {
  if (!/^[a-z][a-z0-9-]*$/.test(group)) {
    throw new Error('Expected a named SDK release group')
  }

  const config = readJson(path.join(directory, group + '.json'))

  if (!Object.keys(config.packages).length) {
    throw new Error('Empty SDK release group')
  }

  for (const [name, version] of Object.entries({
    ...config.requires,
    ...config.packages
  })) {
    sdkDirectory(root, name)
    if (
      typeof version !== 'string' ||
      !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(
        version
      )
    ) {
      throw new Error('Expected exact release version for ' + name)
    }

    if (
      Object.hasOwn(config.packages, name) &&
      Object.hasOwn(config.requires ?? {}, name)
    ) {
      throw new Error('Package cannot also be a prerequisite: ' + name)
    }
  }

  const packages = Object.keys(config.packages).map((name) => {
    const manifest = readJson(
      path.join(sdkDirectory(root, name), 'package.json')
    )

    if (manifest.private || manifest.name !== name) {
      throw new Error('Unexpected SDK manifest for ' + name)
    }

    return {
      ...manifest,
      dependencies: {
        ...manifest.dependencies,
        ...manifest.optionalDependencies
      }
    }
  })

  return { config, ordered: createFrameworkPublishOrder({ packages }) }
}

function registryIntegrity(spec, registryArgs, root) {
  let output

  try {
    output = execFileSync(
      'npm',
      [
        'view',
        spec,
        'dist.integrity',
        '--json',
        '--prefer-online',
        ...registryArgs
      ],
      { cwd: root, encoding: 'utf8', stdio: 'pipe' }
    )
  } catch (error) {
    if (/\bE404\b/.test(error.stderr ?? '')) {
      return null
    }

    throw error
  }

  const integrity = JSON.parse(output)

  if (typeof integrity !== 'string' || !integrity.startsWith('sha512-')) {
    throw new Error('Missing registry SHA-512 integrity for ' + spec)
  }

  return integrity
}

export function releaseSdk(root, argv, groupDirectory) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      plan: { type: 'boolean' },
      publish: { type: 'boolean' },
      registry: { type: 'string', default: 'https://registry.npmjs.org/' }
    }
  })

  if (
    positionals.length !== 1 ||
    Boolean(values.plan) === Boolean(values.publish)
  ) {
    throw new Error(
      'Usage: yarn release:sdk <group> (--plan | --publish) [--registry <url>]'
    )
  }

  const [group] = positionals
  const registry = new URL(values.registry)

  if (
    !['https:', 'http:'].includes(registry.protocol) ||
    registry.username ||
    registry.password ||
    registry.search ||
    registry.hash
  ) {
    throw new Error(
      'Expected an HTTP(S) registry URL without credentials, query or fragment'
    )
  }

  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(
    registry.hostname
  )

  if (
    values.publish &&
    !loopback &&
    execFileSync('git', ['status', '--porcelain'], {
      cwd: root,
      encoding: 'utf8'
    }).trim()
  ) {
    throw new Error('Remote SDK publication requires a clean source commit')
  }

  const registryArgs = [
    '--registry=' + registry.href,
    '--@asyra:registry=' + registry.href
  ]
  const { config, ordered } = readSdkRelease(root, group, groupDirectory)

  for (const [name, version] of Object.entries(config.requires ?? {})) {
    const spec = name + '@' + version

    if (!registryIntegrity(spec, registryArgs, root)) {
      throw new Error('Missing registry prerequisite: ' + spec)
    }
  }

  const packages = prepareSdkRelease({
    root,
    group,
    registry: registry.href,
    config,
    ordered
  })
  const pending = []

  for (const record of packages) {
    const spec = record.name + '@' + record.version
    const existing = registryIntegrity(spec, registryArgs, root)

    if (existing && existing !== record.integrity) {
      throw new Error(
        'Published bytes differ for ' + spec + '. Choose a new release version.'
      )
    }

    if (!existing) {
      pending.push(record)
    }

    console.log(existing ? 'Verified' : 'Pending', spec, record.integrity)
  }

  console.log('Registry', registry.href)
  console.log('Artifacts', path.dirname(packages[0].archive))
  if (values.publish) {
    for (const record of pending) {
      const spec = record.name + '@' + record.version

      execFileSync(
        'npm',
        [
          'publish',
          record.archive,
          '--ignore-scripts',
          '--access=public',
          record.version.includes('-') ? '--tag=next' : '--tag=latest',
          ...registryArgs
        ],
        { cwd: root, stdio: 'inherit' }
      )
      if (registryIntegrity(spec, registryArgs, root) !== record.integrity) {
        throw new Error('Registry integrity verification failed for ' + spec)
      }

      console.log('Published and verified', spec)
    }
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    releaseSdk(path.resolve(import.meta.dirname, '..'), process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
