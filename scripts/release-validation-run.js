import { execSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createReleaseValidationWorkspace,
  removeReleaseValidationWorkspace
} from './release-validation-workspace.js'
import {
  createReleaseValidationBaseEnvironment,
  createReleaseValidationEnvironment
} from './release-validation-environment.js'
import { FRAMEWORK_VALIDATION_POINTER } from './framework-release-artifacts.js'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const validationParent = path.join(repositoryRoot, 'tmp')

const findAvailablePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer()

    server.unref()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()

      if (!address || typeof address === 'string') {
        server.close()
        reject(new Error('Unable to allocate release validation port'))

        return
      }

      const { port } = address

      server.close((error) => {
        if (error) {
          reject(error)
        } else {
          resolve(port)
        }
      })
    })
  })

export async function runValidation({
  commands,
  collaborationValidationCommand,
  preserveWorkspace
}) {
  let validationRoot
  let keepValidationWorkspace = false

  const cleanup = () => {
    if (!validationRoot || keepValidationWorkspace) {
      return
    }

    removeReleaseValidationWorkspace(validationRoot, validationParent)
    validationRoot = undefined
  }

  process.once('exit', cleanup)
  for (const [signal, exitCode] of [
    ['SIGINT', 130],
    ['SIGTERM', 143]
  ]) {
    process.once(signal, () => {
      cleanup()
      process.exit(exitCode)
    })
  }

  try {
    const validationPointerPath = path.join(
      repositoryRoot,
      FRAMEWORK_VALIDATION_POINTER
    )
    let sourceCommitSha

    if (preserveWorkspace) {
      const sourceChanges = execSync(
        'git status --porcelain --untracked-files=all',
        {
          cwd: repositoryRoot,
          encoding: 'utf8'
        }
      ).trim()

      if (sourceChanges) {
        throw new Error(
          'Preserved Framework validation requires a clean source checkout'
        )
      }

      if (fs.existsSync(validationPointerPath)) {
        throw new Error(
          `Framework validation handoff already exists: ${FRAMEWORK_VALIDATION_POINTER}`
        )
      }

      sourceCommitSha = execSync('git rev-parse HEAD', {
        cwd: repositoryRoot,
        encoding: 'utf8'
      }).trim()
    }

    validationRoot = createReleaseValidationWorkspace({
      sourceRoot: repositoryRoot,
      validationParent
    })
    const appPort = await findAvailablePort()
    const collaborationPort = await findAvailablePort()
    const validationEnvironment = createReleaseValidationEnvironment({
      appPort,
      collaborationPort
    })
    const baseValidationEnvironment = createReleaseValidationBaseEnvironment()

    console.log(`Release validation workspace: ${validationRoot}`)
    for (const command of commands) {
      console.log(`\n> ${command}`)
      execSync(command, {
        cwd: validationRoot,
        env:
          command === collaborationValidationCommand
            ? validationEnvironment
            : baseValidationEnvironment,
        stdio: 'inherit'
      })
    }

    if (preserveWorkspace) {
      fs.writeFileSync(
        validationPointerPath,
        `${JSON.stringify(
          { validationRoot, sourceCommitSha, status: 'PASS' },
          null,
          2
        )}\n`
      )
      keepValidationWorkspace = true
      console.log(`Preserved Framework validation workspace: ${validationRoot}`)
    }

    console.log('\nRelease validation passed')
  } finally {
    cleanup()
  }
}
