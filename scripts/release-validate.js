#!/usr/bin/env node

import { FRAMEWORK_RELEASE_PACKAGE_NAMES } from './framework-release-packages.js'

const args = process.argv.slice(2)
let appName
let frameworkOnly = false
let printPlan = false
let preserveWorkspace = false

for (const arg of args) {
  if (arg.startsWith('--prod=')) {
    appName = arg.split('=')[1]
  } else if (arg === '--framework') {
    frameworkOnly = true
  } else if (arg === '--preserve') {
    preserveWorkspace = true
  } else if (arg === '--plan') {
    printPlan = true
  } else {
    console.error(`Unknown argument: ${arg}`)
    process.exit(1)
  }
}

if (Boolean(appName) === frameworkOnly) {
  console.error('Specify exactly one of --framework or --prod=<app-name>')
  process.exit(1)
}

if (preserveWorkspace && !frameworkOnly) {
  console.error('--preserve is available only with --framework')
  process.exit(1)
}

if (appName && !/^[a-z0-9][a-z0-9-]*$/.test(appName)) {
  console.error(`Invalid app name: ${appName}`)
  process.exit(1)
}

const frameworkDirectories = FRAMEWORK_RELEASE_PACKAGE_NAMES.map(
  (name) => 'packages/' + name.split('/')[1]
)

const frameworkTasks = (task) => {
  const targets = FRAMEWORK_RELEASE_PACKAGE_NAMES.map((name) => {
    const script = task === 'build' ? 'build:' + name.split('/')[1] : task

    return name + '#' + script
  })

  return 'yarn turbo run ' + targets.join(' ') + ' --concurrency=2'
}

const commands = [
  'yarn install --immutable',
  'yarn security:audit',
  'yarn gen:turbo:check',
  ...(frameworkOnly
    ? [
        frameworkTasks('clean'),
        frameworkTasks('build'),
        'yarn eslint ' + frameworkDirectories.join(' '),
        frameworkTasks('test:ci'),
        'yarn release:records',
        'node --test scripts/__tests__/framework-release-packages.test.mjs scripts/__tests__/framework-release-artifacts.test.mjs scripts/__tests__/framework-release-publisher.test.mjs scripts/__tests__/release-guidance.test.mjs scripts/__tests__/release-guidance-squash.test.mjs'
      ]
    : [
        'yarn clean',
        'yarn react:build',
        'yarn lint',
        'node --test scripts/__tests__/app-delivery.test.mjs',
        `yarn turbo run test:ci --filter=@asyra/${appName}... --concurrency=1`
      ]),
  'yarn deps:validate',
  ...(!frameworkOnly
    ? [
        'yarn workspace @asyra/asyra-design test:e2e:collaboration',
        `yarn release:app:check --prod=${appName}`,
        ...(appName === 'asyra-design' ? ['yarn test:release-artifacts'] : []),
        `yarn release:app:build --prod=${appName} --prebuilt`
      ]
    : [])
]
const collaborationValidationCommand =
  'yarn workspace @asyra/asyra-design test:e2e:collaboration'

if (printPlan) {
  process.stdout.write(`${JSON.stringify(commands, null, 2)}\n`)
  process.exit(0)
}

const { runValidation } = await import('./release-validation-run.js')

await runValidation({
  commands,
  collaborationValidationCommand,
  preserveWorkspace
})
