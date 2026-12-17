import { workspaceCatalog } from './workspace-catalog.mjs'
import { fileURLToPath } from 'url'
import fs from 'fs'
import path from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const workspaceRoot = path.resolve(__dirname, '..')
const turboJsonPath = path.join(workspaceRoot, 'turbo.json')
const baseConfigPath = path.join(workspaceRoot, 'turbo.base.json')

// Generate build task config for each package based on its dependencies
function generateTurboJson(packages) {
  const tasks = {}
  const packagesByName = new Map(packages.map((pkg) => [pkg.name, pkg]))

  for (const pkg of packages) {
    const buildCmd = pkg.buildTask

    if (!buildCmd) {
      continue
    }

    tasks[`${pkg.name}#${buildCmd}`] = {
      cache: false,
      outputs: pkg.sourceExports.length ? [] : ['dist/**'],
      dependsOn: pkg.dependencies.flatMap((dep) => {
        const dependency = packagesByName.get(dep)

        if (!dependency) {
          throw new Error(`${pkg.name} references unknown workspace ${dep}`)
        }

        const dependencyBuild = dependency.buildTask

        return dependencyBuild ? [`${dep}#${dependencyBuild}`] : []
      })
    }
  }

  // Merge base config with generated tasks
  const baseTurboConfig = fs.existsSync(baseConfigPath)
    ? JSON.parse(fs.readFileSync(baseConfigPath, 'utf-8'))
    : {}

  const turboConfig = {
    ...baseTurboConfig,
    tasks: {
      ...baseTurboConfig.tasks,
      ...tasks
    }
  }

  return turboConfig
}

const args = process.argv.slice(2)

if (args.length !== 1 || !['--write', '--check'].includes(args[0])) {
  console.error('Usage: node scripts/gen-turbo.js --write|--check')
  process.exit(1)
}

const packages = workspaceCatalog(workspaceRoot)
const generated = `${JSON.stringify(generateTurboJson(packages), null, 2)}\n`

if (args[0] === '--write') {
  fs.writeFileSync(turboJsonPath, generated)
  console.log('turbo.json generated')
} else {
  const current = fs.existsSync(turboJsonPath)
    ? fs.readFileSync(turboJsonPath, 'utf8')
    : ''

  if (current !== generated) {
    console.error('turbo.json is stale; run yarn gen:turbo and commit it')
    process.exit(1)
  }

  console.log('turbo.json is synchronized')
}
