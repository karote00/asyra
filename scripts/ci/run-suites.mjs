import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { testCadence } from '../ci-cadence.mjs'
import { validFileSelection } from './direct-tests.cjs'
import { runDirectTests } from './direct-tests.mjs'
import { suiteFiles, verifySuites } from './workspace-suites.mjs'

export function runSuites(root, workspace, selection, execute = execFileSync) {
  const counts = []
  const { directory, name } = workspace
  const { scripts } = JSON.parse(
    fs.readFileSync(path.join(root, directory, 'package.json'), 'utf8')
  )
  const { graph } = testCadence.workspaces.suites[directory]

  verifySuites(directory, scripts, root)
  if (
    selection.runner.command !== 'suites' ||
    !validFileSelection(directory, selection)
  ) {
    throw new Error('Invalid workspace suite selection')
  }

  for (const task of selection.inputs) {
    if (task === graph && selection.runner.files) {
      const declared = new Set(suiteFiles(scripts, [task]))

      if (selection.runner.files.some((file) => !declared.has(file))) {
        throw new Error('Unregistered graph test')
      }

      counts.push(
        ...runDirectTests(
          root,
          directory,
          selection.runner.files,
          execute,
          declared
        )
      )
    } else {
      execute('yarn', ['workspace', name, task], {
        cwd: root,
        stdio: 'inherit'
      })
    }
  }

  return counts
}
