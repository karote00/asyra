import { prepareLocalBuilds } from './ci/local-workspace-builds.mjs'
import {
  buildArguments,
  prepareBuilds,
  runtimeIdentity
} from './ci/workspace-builds.mjs'
import { verifySuites } from './ci/workspace-suites.mjs'
import { runSuites } from './ci/run-suites.mjs'
import { runDirectTests } from './ci/direct-tests.mjs'
import { executionCadence } from './ci-cadence.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { ESLint } from 'eslint'
import { physicalWorkspace } from './ci/revision-groups.cjs'
import { workspaceDispatch } from './ci/workspace-reuse.cjs'
import { runtime, checkHistoryDigest } from './ci/check-reuse.cjs'
import {
  resolveWorkspaceEvidence,
  resolveWorkspaceGroup,
  resolveWorkspaceResultDirectory,
  executeWorkspaceChecks
} from './ci/workspace-entry.mjs'

function writeWorkspaceResult(record, artifactId, repositoryRoot) {
  const directory = resolveWorkspaceResultDirectory(
    repositoryRoot,
    process.env.WORKSPACE_CHECK_RESULTS_DIRECTORY
  )

  fs.mkdirSync(directory, { recursive: true })
  const destination = path.join(directory, `${artifactId}.json`)

  fs.writeFileSync(destination, JSON.stringify(record) + '\n')

  return destination
}

export async function runWorkspace(browserRunner) {
  const relationshipMapDigest = process.env.CI_RELATIONSHIP_MAP_DIGEST ?? ''

  if (!/^[a-f0-9]{64}$/.test(relationshipMapDigest)) {
    throw new Error('Workspace relationship map digest is unavailable')
  }

  const identity = runtimeIdentity(process.env)

  if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    process.env.HIERARCHY_PROBE_BROWSER = '0'
    if (identity.repository === 'local') {
      throw new Error('Pull requests cannot execute local workspaces')
    }
  }

  if (
    Object.values(identity).some((value) => !value) ||
    !['base', 'head', 'integration'].every((key) =>
      /^[a-f0-9]{40}$/.test(identity[key])
    )
  ) {
    throw new Error('Workspace validation identity is incomplete')
  }

  const repositoryRoot = process.cwd()
  const evidence = JSON.parse(
    fs.readFileSync(process.env.CI_SCOPE_EVIDENCE_FILE, 'utf8')
  )

  if (
    evidence.relationshipMap?.executionPlan?.cadence !==
    executionCadence(process.env)
  ) {
    throw new Error('Workspace cadence does not match this workflow')
  }

  const selected = JSON.parse(process.env.CI_WORKSPACE_MATRIX_ITEM ?? '')
  const local = identity.repository === 'local'

  if (!local) {
    checkHistoryDigest(evidence, process.env.CI_CHECK_HISTORY)
    delete process.env.CI_CHECK_HISTORY
  }

  if (
    !local &&
    (process.env.VALIDATION_WORKSPACE !== selected.name ||
      process.env.CI_LOCAL_BUILD_OWNERS)
  ) {
    throw new Error('Workspace command does not match the hosted job')
  }

  const entries = local
    ? [
        resolveWorkspaceEvidence(
          selected,
          evidence,
          identity,
          relationshipMapDigest
        )
      ]
    : resolveWorkspaceGroup(selected, evidence, identity, relationshipMapDigest)
  const [workspace] = entries

  let builds = prepareBuilds(
    evidence,
    process.env.CI_BUILD_DIGEST,
    repositoryRoot,
    workspace,
    selected.combined === true
  )

  if (process.env.CI_LOCAL_BUILD_OWNERS) {
    builds = prepareLocalBuilds(
      evidence,
      workspace,
      JSON.parse(process.env.CI_LOCAL_BUILD_OWNERS),
      repositoryRoot,
      path.dirname(process.env.CI_SCOPE_EVIDENCE_FILE)
    )
  }

  const { unitOnly, groups } = workspaceDispatch(evidence)

  for (const entry of entries) {
    const group = groups[entry.name]

    if (
      (group || unitOnly.includes(entry.name)) &&
      runtime() !== evidence.checkHistory.environment
    ) {
      throw new Error('Workspace reuse environment changed')
    }

    const record = await runEntry(physicalWorkspace(entry, group), {
      typeProof: unitOnly.includes(entry.name)
        ? evidence.checkHistory.identity
        : undefined,
      browserRunner,
      identity,
      relationshipMapDigest,
      repositoryRoot,
      builds
    })

    if (group) {
      record.groupReuse = group
    }

    record.environment = runtime()
    writeWorkspaceResult(record, entry.artifactId, repositoryRoot)
    console.log(JSON.stringify(record))
    if (record.status !== 'success') {
      process.exitCode = 1
      break
    }
  }
}

async function runEntry(
  workspace,
  {
    browserRunner,
    identity,
    relationshipMapDigest,
    repositoryRoot,
    builds,
    typeProof
  }
) {
  const expectsBrowser =
    workspace.e2eSelection.mode !== 'not-selected' ||
    (workspace.testTask === 'test:e2e:consumer' &&
      workspace.testSelection.mode !== 'not-selected')

  if (Boolean(browserRunner) !== expectsBrowser) {
    throw new Error('Incorrect workspace command for the admitted selection')
  }

  const directCounts = []
  const record = await executeWorkspaceChecks(workspace, {
    identity,
    relationshipMapDigest,

    runTask: async (name, task, selection, e2eContext) => {
      if (task === 'eslint') {
        const eslint = new ESLint({ cwd: repositoryRoot })
        const results = await eslint.lintFiles(workspace.directory)
        const output = (await eslint.loadFormatter('stylish')).format(results)

        if (output) {
          process.stdout.write(output)
        }

        if (results.some(({ errorCount }) => errorCount > 0)) {
          throw new Error('Workspace lint failed')
        }

        return {
          mode: 'full',
          executedFiles: results.map(({ filePath }) =>
            path.relative(repositoryRoot, filePath).split(path.sep).join('/')
          )
        }
      }

      if (task === 'lint') {
        execFileSync('yarn', ['workspace', name, 'lint'], {
          cwd: repositoryRoot,
          stdio: 'inherit'
        })

        return { mode: 'full' }
      }

      const additional = task === 'test:ci' && selection.additional

      const receipt = () => ({
        mode: selection.mode,
        inputs: selection.inputs,
        ...(additional ? { additional } : {}),
        ...(selection.runner?.files ? { files: selection.runner.files } : {}),
        ...(selection.runner?.types ? { types: true } : {})
      })

      if (additional) {
        directCounts.push(
          ...runDirectTests(repositoryRoot, workspace.directory, additional)
        )
      }

      if (task === 'test:ci' && typeProof) {
        const { scripts } = JSON.parse(
          fs.readFileSync(
            path.join(repositoryRoot, workspace.directory, 'package.json'),
            'utf8'
          )
        )

        verifySuites(workspace.directory, scripts, repositoryRoot)
        execFileSync('yarn', ['workspace', name, 'test:unit'], {
          cwd: repositoryRoot,
          stdio: 'inherit'
        })

        return receipt()
      }

      if (task === 'test:ci' && selection.mode === 'files') {
        if (selection.runner.command === 'suites') {
          directCounts.push(...runSuites(repositoryRoot, workspace, selection))

          return receipt()
        }

        if (selection.runner.command === 'direct') {
          directCounts.push(
            ...runDirectTests(
              repositoryRoot,
              workspace.directory,
              selection.inputs
            )
          )

          return receipt()
        }

        execFileSync(
          'yarn',
          [
            'workspace',
            name,
            selection.runner.command,
            ...(selection.runner.argumentStyle === 'positional'
              ? selection.inputs
              : selection.inputs.flatMap((file) => ['--file', file]))
          ],
          { cwd: repositoryRoot, stdio: 'inherit' }
        )

        return receipt()
      }

      if (task === 'test:ci' && selection.mode === 'related') {
        if (selection.runner.types) {
          execFileSync('yarn', ['workspace', name, 'test:types'], {
            cwd: repositoryRoot,
            stdio: 'inherit'
          })
        }

        const files = selection.inputs.map((file) =>
          path.resolve(repositoryRoot, file)
        )

        execFileSync(
          'yarn',
          [
            'workspace',
            name,
            'vitest',
            'related',
            '--run',
            ...selection.runner.args,
            '--passWithNoTests=false',
            ...files
          ],
          { cwd: repositoryRoot, stdio: 'inherit' }
        )

        return receipt()
      }

      if (task === workspace.e2eTask || task === 'test:e2e:consumer') {
        if (!browserRunner) {
          throw new Error('Explicit browser entry required')
        }

        return browserRunner(workspace, task, selection, e2eContext)
      }

      const args =
        task === workspace.buildTask
          ? buildArguments(builds, workspace)
          : ['turbo', 'run', task, `--filter=${name}`, '--concurrency=2']

      if (args.length) {
        execFileSync('yarn', args, { cwd: repositoryRoot, stdio: 'inherit' })
      }

      return task === 'test:ci' ? receipt() : { mode: 'full' }
    }
  })

  if (typeProof) {
    record.typeReuse = { from: typeProof, executed: 'test:unit' }
  }

  if (directCounts.length) {
    record.directCounts = directCounts
  }

  if (builds && !builds.combined) {
    record.buildDigest = process.env.CI_BUILD_DIGEST
  }

  return record
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  runWorkspace().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
