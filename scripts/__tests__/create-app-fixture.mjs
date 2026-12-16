import fs from 'node:fs'
import path from 'node:path'
const repositoryRoot = path.resolve(import.meta.dirname, '../..')

export const makeTempDirectory = (prefix) => {
  fs.mkdirSync(path.join(repositoryRoot, 'tmp'), { recursive: true })

  return fs.mkdtempSync(path.join(repositoryRoot, 'tmp', prefix))
}

export const createFakePackageManagers = (testDirectory) => {
  const fakeBinDirectory = path.join(testDirectory, 'bin')
  const logPath = path.join(testDirectory, 'package-manager-log.jsonl')

  fs.mkdirSync(fakeBinDirectory)

  for (const name of ['yarn', 'npm']) {
    const executable = path.join(fakeBinDirectory, name)

    fs.writeFileSync(
      executable,
      `#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'

fs.appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({
  name: ${JSON.stringify(name)},
  args: process.argv.slice(2),
  cwd: process.cwd()
}) + '\\n')

if (${JSON.stringify(name)} === 'npm') fs.writeFileSync(path.join(process.cwd(), 'package-lock.json'), '{}\\n')
`,
      { mode: 0o755 }
    )
  }

  return {
    fakeBinDirectory,

    readLog: () =>
      fs
        .readFileSync(logPath, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
  }
}
