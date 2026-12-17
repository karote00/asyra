import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const repositoryRoot = path.dirname(
  execFileSync(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { cwd: import.meta.dirname, encoding: 'utf8' }
  ).trim()
)

export function fixture(t) {
  const parent = path.join(repositoryRoot, 'tmp/local-validation-fixtures')

  fs.mkdirSync(parent, { recursive: true })
  const root = fs.mkdtempSync(path.join(parent, 'git-'))

  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim()

  const write = (name, content) =>
    fs.writeFileSync(path.join(root, name), content)

  git('init', '-q')
  git('config', 'user.name', 'Local validation fixture')
  git('config', 'user.email', 'fixture@example.invalid')
  write('.gitignore', '.env\n')
  for (const name of [
    'committed.txt',
    'staged.txt',
    'unstaged.txt',
    'cancelled.txt',
    'removed.txt',
    'old name.txt'
  ]) {
    write(name, 'original')
  }

  git('add', '.')
  git('commit', '-qm', 'initial')
  const base = git('rev-parse', 'HEAD')

  git('update-ref', 'refs/remotes/origin/main', base)

  return { root, git, write, base }
}

export function workspaceFixture(t, { withDesign = false } = {}) {
  const repo = fixture(t)

  repo.write(
    'package.json',
    JSON.stringify({
      name: 'root',
      workspaces: ['apps/*', 'packages/*', 'tools/*']
    })
  )

  const addWorkspace = (directory, name, dependencies = {}) => {
    fs.mkdirSync(path.join(repo.root, directory, 'src'), { recursive: true })
    repo.write(
      `${directory}/package.json`,
      JSON.stringify({
        name,
        scripts: { build: 'tsc', 'test:ci': 'vitest run', lint: 'eslint .' },
        dependencies
      })
    )
    repo.write(`${directory}/src/index.ts`, 'export const initial = 1')
  }

  if (withDesign) {
    const directory = 'apps/asyra-design'

    addWorkspace(directory, '@fixture/design')
    const testFile = directory + '/e2e/app.spec.ts'

    fs.mkdirSync(path.join(repo.root, directory, 'e2e'))
    repo.write(testFile, 'export {}')
    fs.mkdirSync(path.join(repo.root, 'scripts/ci'), { recursive: true })
    repo.write(
      'scripts/ci/design-journeys.json',
      JSON.stringify({
        [testFile]: [
          {
            id: 'app',
            testName: 'app',
            projectName: 'chromium',
            implementationPaths: [directory + '/src/index.ts']
          }
        ]
      })
    )
  }

  addWorkspace('packages/example', '@fixture/example')
  addWorkspace('packages/consumer', '@fixture/consumer', {
    '@fixture/example': 'workspace:*'
  })
  addWorkspace('apps/client', '@fixture/client', {
    '@fixture/consumer': 'workspace:*'
  })
  addWorkspace('tools/helper', '@fixture/helper', {
    '@fixture/example': 'workspace:*'
  })
  repo.git('add', '.')
  repo.git('commit', '-qm', 'workspaces')

  return { ...repo, base: repo.git('rev-parse', 'HEAD'), addWorkspace }
}
