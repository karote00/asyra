const contracts = {
  typecheck: 'tsc --noEmit',
  build: 'tsc --noEmit && vite build',
  test: 'vitest run',
  lint: 'eslint .'
}

// Frozen consumer manifests are acceptance evidence. Split their exact
// scripts here, refusing script drift instead of skipping a new step.
export function fixtureCommands({ key, manifest, files }) {
  if (!['consumer', 'subsequent', 'cross-version'].includes(key)) {
    throw new Error('Unknown consumer - ' + key)
  }

  const dir = 'fixtures/app-update-text-' + key
  const scripts = manifest.scripts
  const mismatched = Object.entries(contracts).some(
    ([id, cmd]) => scripts[id] !== cmd
  )

  if (
    mismatched ||
    Object.keys(scripts).some((name) =>
      /^(?:pre|post)?install$|^prepare$/.test(name)
    )
  ) {
    throw new Error('Review fixture commands - ' + dir)
  }

  const cases = files
    .filter((f) => f.startsWith(dir + '/src/') && f.endsWith('.test.ts'))
    .map((f) => f.slice(dir.length + 1))
    .sort()

  if (
    !cases.length ||
    cases.some(
      (file) =>
        !/^src\/(?:[\w.-]+\/)*[\w.-]+\.test\.ts$/.test(file) ||
        file.includes('..')
    ) ||
    new Set(cases).size !== cases.length
  ) {
    throw new Error('Invalid fixture selection - ' + dir)
  }

  const cross = key === 'cross-version'
  const provider = cross ? dir : 'fixtures/app-update-text-subsequent'
  const archive =
    provider +
    '/delivery/' +
    (cross
      ? 'input-v1.tar.gz'
      : 'revision-2/text-spacing-r2-independent.tar.gz')
  const dest =
    key === 'consumer' ? 'tmp/text-update-artifacts' : dir + '/artifacts'
  const verify =
    provider + '/tools/' + (cross ? 'test-delivery.py' : 'test-handoff.py')

  const yarn = (name, ...args) => ({
    name,
    command: 'yarn',
    args: ['--cwd', dir, ...args]
  })

  const calls = [
    { name: 'verify-inputs', command: 'python3', args: [verify], source: true },
    {
      name: 'restore',
      command: 'tar',
      args: [
        '-xzf',
        archive,
        '--strip-components=2',
        '-C',
        dest,
        'consumer/artifacts'
      ],
      dest
    },
    yarn('install', 'install', '--immutable'),
    yarn(
      'test',
      'exec',
      'vitest',
      'run',
      '--testTimeout=0',
      '--hookTimeout=0',
      ...cases
    ),
    yarn('typecheck', 'exec', 'tsc', '--noEmit'),
    yarn('lint', 'exec', 'eslint', '.'),
    yarn('build', 'exec', 'vite', 'build')
  ]

  if (key === 'subsequent') {
    calls.push({
      name: 'installed-artifacts',
      command: 'python3',
      args: [dir + '/tools/test-artifacts.py']
    })
  }

  if (cross) {
    calls.push({
      name: 'verify-evidence',
      command: 'python3',
      args: [verify],
      source: true
    })
  }

  return calls
}
