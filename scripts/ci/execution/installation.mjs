import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { lockedPackages } from '../planning/locks.mjs'
import { inventoryTree } from './artifacts.mjs'
import { digest, isDigest } from '../planning/identity.mjs'

import { admit } from './grants.mjs'
import { clock } from './timings.mjs'

// A private worker normally reserves only the stable key. Another store
// sharing its parent must never open, overwrite or remove that directory.
function reserve(parent, key) {
  for (let index = 0; ; index++) {
    const cwd = path.join(parent, index === 0 ? key : key + '-' + index)

    try {
      fs.mkdirSync(cwd)

      return cwd
    } catch (error) {
      if (error.code !== 'EEXIST') {
        throw error
      }
    }
  }
}

function stage(record, source, cwd, locks) {
  const { project, inputs } = record
  const { dependencies, resolutions } = project
  const settings = yaml.load(source.bytes('.yarnrc.yml').toString('utf8'))

  assert.deepEqual(
    settings,
    { enableGlobalCache: false, nodeLinker: 'node-modules' },
    'Unknown Yarn configuration'
  )
  const { packageManager } = JSON.parse(source.bytes('package.json'))

  assert.match(packageManager, /^yarn@\d+\.\d+\.\d+$/)
  const manifest = {
    name: 'validation',
    private: true,
    packageManager,
    dependencies,
    resolutions
  }

  fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify(manifest))
  fs.writeFileSync(path.join(cwd, 'yarn.lock'), locks.focus(project))
  for (const file of inputs.filter((f) => f.startsWith('.yarn/patches/'))) {
    assert.match(file, /^\.yarn\/patches\/[\w.-]+\.patch$/)
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true })
    fs.writeFileSync(path.join(cwd, file), source.bytes(file))
  }
}

function install(cwd, cache, effects, key, downloads) {
  const options = ['install', '--mode=skip-build']

  if (cache) {
    options.push('--immutable-cache')
  }

  const job = spawnSync('yarn', options, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      TMPDIR: cwd,
      COREPACK_ENABLE_NETWORK: '0',
      YARN_RC_FILENAME: '.validation-yarn.yml',
      YARN_IGNORE_PATH: 'true',
      YARN_NODE_LINKER: 'node-modules',
      YARN_ENABLE_TELEMETRY: 'false',
      YARN_ENABLE_GLOBAL_CACHE: 'false',
      YARN_CACHE_FOLDER: cache ?? downloads,
      YARN_GLOBAL_FOLDER: path.join(cwd, 'state'),
      YARN_ENABLE_SCRIPTS: 'false',
      YARN_ENABLE_NETWORK: cache ? 'false' : 'true',
      YARN_ENABLE_IMMUTABLE_INSTALLS: 'false'
    }
  })

  if (job.error) {
    throw job.error
  }

  effects.push({ action: 'install', key, pid: job.pid })
  assert.equal(job.status, 0, (job.stdout + job.stderr).slice(-1200))
}

export function toolStore({ source, parent, cache, restore, authenticate }) {
  const ready = new Map()
  const effects = []
  let locks
  let downloads

  function prepare(record, phases = {}) {
    const { key, kind, project } = record

    assert.ok(
      isDigest(key) && ['installation', 'tools'].includes(kind),
      'Invalid installation'
    )
    const identity = digest(record)

    if (ready.has(key)) {
      const found = ready.get(key)

      assert.equal(found.identity, identity, 'Resource collision')

      return found.resource
    }

    const lookup = clock()
    const prior = restore?.(record, parent)

    phases.lookupMs = clock() - lookup

    if (prior) {
      assert.ok(
        authenticate?.(prior) === true &&
          prior.key === key &&
          prior.identity === identity,
        'Unverified installation'
      )
      const checking = clock()
      const observed = inventoryTree(prior.path)

      phases.verifyMs = clock() - checking

      assert.deepEqual(
        observed,
        { digest: prior.digest, bytes: prior.bytes, members: prior.members },
        'Installation changed'
      )
      effects.push({ action: 'restore', key, ...observed })
      admit(prior, project.dependencies)
      ready.set(key, { identity, resource: prior })

      return prior
    }

    const staging = clock()

    locks ??= lockedPackages(
      source.bytes('yarn.lock').toString('utf8'),
      JSON.parse(source.bytes('package.json')).resolutions ?? {}
    )
    const cwd = reserve(parent, key)

    try {
      stage(record, source, cwd, locks)
      // A hosted worker may share checksum-checked downloads between its
      // private installations. The local offline cache remains immutable.
      if (!cache) {
        downloads ??= fs.mkdtempSync(path.join(parent, 'packages-'))
      }

      const installing = clock()

      phases.stageMs = installing - staging
      install(cwd, cache, effects, key, downloads)
      const checking = clock()

      phases.yarnMs = checking - installing
      const result = lockedPackages(
        fs.readFileSync(path.join(cwd, 'yarn.lock'), 'utf8'),
        project.resolutions
      )

      result.verify(project)
      const folder = path.join(cwd, 'node_modules')

      for (const name of Object.keys(project.dependencies)) {
        assert.ok(
          fs.existsSync(path.join(folder, name, 'package.json')),
          'Missing installed root - ' + name
        )
      }

      const summary = inventoryTree(folder)

      phases.verifyMs = clock() - checking
      Object.assign(effects.at(-1), summary)
      const resource = Object.freeze({
        key,
        identity,
        path: folder,
        ...summary
      })

      admit(resource, project.dependencies)
      ready.set(key, { identity, resource })

      return resource
    } catch (error) {
      fs.rmSync(cwd, { recursive: true, force: true })
      throw error
    }
  }

  return { prepare, effects }
}
