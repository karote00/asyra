import child from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import path from 'node:path'
import fs from 'node:fs'

const allowed = new Map([
  [
    'apps/asyra-design/__tests__/app-environment.test.mjs',
    'backend-environment'
  ],
  [
    'apps/asyra-design/scripts/__tests__/native-client-admission.test.mjs',
    'node-version'
  ],
  ['scripts/__tests__/node-runtime-contract.test.mjs', 'yarn-version']
])

export const probeFor = (entry) => allowed.get(entry)

export function guardProbe(probe, emit) {
  const run = child.spawnSync
  const root = process.cwd()
  const node = process.execPath
  const base = { TZ: 'UTC', LANG: 'C', CI: 'true' }
  const yarn = process.env.VERSION_RESULT

  delete process.env.VERSION_RESULT
  let started = false

  function deny() {
    emit('launch', { method: 'unplanned probe' })
    throw new Error('Unplanned process')
  }

  function requireMatch(ok) {
    if (!ok) {
      deny()
    }
  }

  for (const method of [
    'exec',
    'execFile',
    'spawn',
    'fork',
    'spawnSync',
    'execSync'
  ]) {
    child[method] = deny
  }

  child.ChildProcess.prototype.spawn = deny
  child.execFileSync = (file, args, options) => {
    requireMatch(!started && options?.encoding === 'utf8' && !options.shell)
    started = true
    let cwd = root
    const env = base

    if (probe === 'backend-environment') {
      requireMatch(
        file === node &&
          isDeepStrictEqual(args, [
            '--env-file-if-exists=.env',
            '-p',
            'process.env.DOCUMENT_BACKEND_PORT'
          ])
      )
      cwd = fs.realpathSync(options.cwd)
      requireMatch(
        /^tmp\/backend-startup\/run-[\w-]+$/.test(path.relative(root, cwd))
      )
      requireMatch(
        fs.readFileSync(path.join(cwd, '.env'), 'utf8') ===
          'DOCUMENT_BACKEND_PORT=43219\n'
      )
    } else {
      requireMatch(isDeepStrictEqual(args, ['--version']))
      if (probe === 'yarn-version') {
        requireMatch(file === 'yarn' && options.cwd === root)
        const { stdout, status, pid } = JSON.parse(yarn)

        requireMatch(status === 0 && stdout.trim() === '4.3.1')
        emit('probe', { probe, pid, status, version: stdout.trim() })

        return stdout
      } else {
        requireMatch(file === node && probe === 'node-version')
      }
    }

    const result = run(file, args, {
      cwd,
      env,
      encoding: 'utf8',
      timeout: options.timeout,
      maxBuffer: 65536
    })

    emit('probe', { probe, pid: result.pid, status: result.status })
    if (result.error) {
      throw result.error
    }

    if (result.status !== 0) {
      throw new Error((result.stderr + result.stdout).slice(-550))
    }

    return result.stdout
  }
}

export function yarnProbe(cwd) {
  const result = child.spawnSync('yarn', ['--version'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 65536,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      CI: 'true',
      YARN_IGNORE_PATH: 'true',
      YARN_RC_FILENAME: '.validation-yarn.yml',
      YARN_ENABLE_TELEMETRY: 'false',
      YARN_ENABLE_NETWORK: 'false',
      COREPACK_ENABLE_NETWORK: '0',
      COREPACK_ENABLE_AUTO_PIN: '0'
    }
  })

  if (result.error) {
    throw result.error
  }

  const { status, pid, stdout } = result

  if (status !== 0) {
    throw new Error('Failed runtime probe - ' + result.stderr.slice(-500))
  }

  return JSON.stringify({ pid, status, stdout })
}
