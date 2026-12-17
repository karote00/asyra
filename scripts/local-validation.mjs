import { collectLocalInputs, readGit } from './local-validation-inputs.mjs'
import { checkTarget, localSource } from './ci/local-source.mjs'

export async function localValidation(args) {
  const options = {
    e2e: false,
    run: false,
    full: false,
    json: false,
    base: undefined
  }

  for (let index = 0; index < args.length; index++) {
    const argument = args[index]

    if (argument === '--help') {
      console.log(
        'yarn validate:local [--base <ref>] [--full | --e2e [--reuse <run-id>] | --verify-e2e <run-id> | --check-target] [--target <ref>] [--json] [--run]\nPreview local affected checks; --run executes them and records evidence under tmp/local-validation/.'
      )

      return
    }

    if (argument === '--verify-e2e' || argument === '--reuse') {
      const id = args[++index]

      if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) {
        throw new Error('Expected a local E2E run ID')
      }

      if (argument === '--reuse') {
        options.reuse = id
      } else {
        options.verify = id
        options.e2e = true
      }
    } else if (argument === '--check-target') {
      options.checkTarget = true
    } else if (
      argument === '--target' &&
      args[index + 1] &&
      !args[index + 1].startsWith('--')
    ) {
      options.target = args[++index]
    } else if (['--run', '--full', '--json', '--e2e'].includes(argument)) {
      options[argument.slice(2)] = true
    } else if (
      argument === '--base' &&
      args[index + 1] &&
      !args[index + 1].startsWith('--')
    ) {
      options.base = args[++index]
    } else {
      throw new Error(`Unknown or incomplete argument: ${argument}`)
    }
  }

  const repositoryRoot = process.cwd()

  if (options.reuse && (!options.e2e || !options.run || options.verify)) {
    throw new Error('--reuse requires --e2e --run')
  }

  if (options.target && options.base) {
    throw new Error('Choose --target or --base')
  }

  if (options.target && (options.verify || options.checkTarget)) {
    const ref = readGit(repositoryRoot, [
      'rev-parse',
      '--symbolic-full-name',
      '--verify',
      '--end-of-options',
      options.target
    ]).trim()

    if (!ref.startsWith('refs/remotes/')) {
      throw new Error('Use a fetched remote target branch')
    }
  }

  const base = options.target
    ? readGit(repositoryRoot, [
        'merge-base',
        'HEAD',
        readGit(repositoryRoot, [
          'rev-parse',
          '--verify',
          '--end-of-options',
          options.target + '^{commit}'
        ]).trim()
      ]).trim()
    : options.base
  const inputs = collectLocalInputs({ repositoryRoot, base })

  if (options.verify || options.checkTarget) {
    if (!inputs.clean) {
      throw new Error(
        'Dirty candidate has stale E2E evidence. Commit and recheck it.'
      )
    }

    if (options.verify && options.run) {
      throw new Error('Cannot run while verifying E2E evidence')
    }

    if (
      options.checkTarget &&
      (options.run || options.e2e || options.full || options.base)
    ) {
      throw new Error('Use --check-target with only an optional --target')
    }

    if (
      options.base &&
      inputs.baseRevision !==
        readGit(repositoryRoot, [
          'merge-base',
          inputs.headRevision,
          'refs/remotes/origin/main'
        ]).trim()
    ) {
      throw new Error(
        'Verification requires the fetched target merge base. Use --target for a different branch.'
      )
    }

    await checkTarget(inputs, options.target)
    if (options.checkTarget) {
      console.log('No overlapping target changes - ' + inputs.headRevision)

      return
    }
  }

  if (options.e2e) {
    const { localBrowser } = await import('./local-browser-validation.mjs')

    return localBrowser(options, inputs, repositoryRoot)
  }

  return localSource(options, inputs)
}

if (import.meta.main) {
  localValidation(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
