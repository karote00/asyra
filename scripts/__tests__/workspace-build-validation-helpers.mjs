import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

export const runOwnedBuildCommand = (
  command,
  args,
  {
    githubActions,
    timeoutMs,
    start = (...params) => spawn(...params),
    terminate = process.kill
  }
) =>
  new Promise((resolve, reject) => {
    const env = { ...process.env, CI: 'true', FORCE_COLOR: '0' }

    if (githubActions) {
      env.GITHUB_ACTIONS = 'true'
    } else {
      delete env.GITHUB_ACTIONS
    }

    const child = start(command, args, {
      cwd: repositoryRoot,
      env,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let output = ''
    let timedOut = false
    let oversized = false

    const killGroup = () => {
      if (!child.pid) {
        return
      }

      try {
        terminate(-child.pid, 'SIGKILL')
      } catch (error) {
        if (error.code !== 'ESRCH') {
          throw error
        }
      }
    }

    const timer = setTimeout(() => {
      timedOut = true
      killGroup()
    }, timeoutMs)

    const append = (data) => {
      output += data.toString()
      if (output.length > 8 * 1024 * 1024) {
        oversized = true
        killGroup()
      }
    }

    child.stdout.on('data', append)
    child.stderr.on('data', append)
    child.once('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      if (timedOut || oversized) {
        const error = new Error(
          timedOut ? `${command} timed out` : `${command} output exceeded limit`
        )

        error.output = output
        reject(error)
      } else {
        resolve({ code, output })
      }
    })
  })

export const countUtilsBuildExecutions = (output) =>
  output
    .split(/\r?\n/u)
    .filter((line) =>
      /@asyra\/utils:build:utils: cache bypass, force executing|::group::@asyra\/utils:build:utils/u.test(
        line
      )
    ).length
