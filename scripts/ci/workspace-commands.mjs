import { isDeepStrictEqual } from 'node:util'
import { reporterOptions } from './node-test-reporter.mjs'
import { testCadence } from '../ci-cadence.mjs'

// Compare the actual runner and selectors across the two snapshots. Only a
// stronger reporter or the removal of a redundant file probe is metadata.
function sameTestInvocation(before, after) {
  const command = before?.['test:ci']
  const next = after['test:ci']

  const previous = { ...before }
  const reporter = reporterOptions('../..').join(' ')

  if (
    command.startsWith('node --test ') &&
    !command.includes('--test-reporter')
  ) {
    previous['test:ci'] = command.replace(
      'node --test ',
      'node --test ' + reporter + ' '
    )
  } else if (next.includes('vitest run')) {
    for (const [name, probe] of Object.entries(before)) {
      if (
        !/^[\w:-]+$/u.test(name) ||
        Object.hasOwn(after, name) ||
        !/^find \. -type f [()\\\w\s"*.-]+ \| grep -q \.$/u.test(probe)
      ) {
        continue
      }

      const invocation = 'yarn ' + name + ' && '

      if (
        !command.includes(invocation) ||
        !probe.includes('-name ') ||
        !probe.includes('.test.') ||
        Object.values(after).some((s) => s.includes(name))
      ) {
        continue
      }

      previous['test:ci'] = command.replace(invocation, '')
      Reflect.deleteProperty(previous, name)
    }
  }

  return isDeepStrictEqual(previous, after)
}

// Changed test commands run on their owner. Build and dependency edits keep
// product propagation and the graph checks.
export function workspaceCommandInputs(paths, base, head) {
  const inputs = new Map()
  const changedTestTasks = new Set()

  for (const { name, directory, manifest } of head.values()) {
    const file = directory + '/package.json'
    const previous = base.get(name)?.manifest

    if (!paths.includes(file) || !previous || !manifest?.scripts) {
      continue
    }

    const current = manifest.scripts

    if (
      !previous.scripts ||
      ['exports', 'imports', 'typesVersions'].some(
        (key) => JSON.stringify(previous[key]) !== JSON.stringify(manifest[key])
      ) ||
      !isDeepStrictEqual({ ...previous, scripts: current }, manifest)
    ) {
      continue
    }

    const normalized = { ...previous.scripts }
    const groups = new Set()

    for (const key of Object.keys(normalized)) {
      if (
        (key.startsWith('verify:') || key === 'test:contracts') &&
        !Object.hasOwn(current, key) &&
        !Object.values(current).some((value) => value.includes(key))
      ) {
        Reflect.deleteProperty(normalized, key)
        groups.add('ownerVerification')
      }
    }

    const { test, ...other } = current

    if (
      normalized.test &&
      normalized.test !== test &&
      /^vitest(?: run)?$/u.test(test) &&
      !Object.values(other).some((command) =>
        /\b(?:yarn|npm|pnpm)\s+(?:run\s+)?test(?:\s|$)/u.test(command)
      )
    ) {
      normalized.test = test
      groups.add('workspaceAutomation')
    }

    const browser = current['test:e2e:ci']

    if (
      browser &&
      browser !== normalized['test:e2e:ci'] &&
      testCadence.browser[directory]?.runner === 'workspace'
    ) {
      normalized['test:e2e:ci'] = browser
      groups.add('cadenceInventory')
    }

    const ci = current['test:ci']
    let changed = false

    // Source-only delegates still execute through the real CI entry. A
    // production or browser caller makes the change a product input.
    if (
      ci === 'npm run test:local' &&
      normalized['test:ci'] === ci &&
      current['test:local'] &&
      normalized['test:local'] !== current['test:local'] &&
      !Object.entries(current).some(
        ([key, value]) =>
          !['test', 'test:ci', 'test:local'].includes(key) &&
          /\btest:(?:ci|local)\b/.test(value)
      )
    ) {
      normalized['test:local'] = current['test:local']
      groups.add('workspaceAutomation')
      changed = true
    }

    if (ci && normalized['test:ci'] && ci !== normalized['test:ci']) {
      groups.add('workspaceAutomation')
      if (sameTestInvocation(normalized, current)) {
        inputs.set(file, groups)
        continue
      }

      normalized['test:ci'] = ci
      changed = true
    }

    // Consume the manifest only when every changed field has a proven owner.
    if (groups.size && isDeepStrictEqual(normalized, current)) {
      inputs.set(file, groups)
      if (changed) {
        changedTestTasks.add(file)
      }
    }
  }

  return { commandInputs: inputs, changedTestTasks }
}
