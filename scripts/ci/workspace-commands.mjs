import { isDeepStrictEqual } from 'node:util'
import { reporterOptions } from './node-test-reporter.mjs'
import { testCadence } from '../ci-cadence.mjs'

// Compare the actual runner and selectors across the two snapshots. Only a
// stronger reporter or the removal of a redundant file probe is metadata.
function sameTestInvocation(before, after, task) {
  const command = before?.[task]
  const next = after[task]

  const previous = { ...before }
  const reporter = reporterOptions('../..').join(' ')

  if (
    command.startsWith('node --test ') &&
    !command.includes('--test-reporter')
  ) {
    previous[task] = command.replace(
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

      previous[task] = command.replace(invocation, '')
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

  for (const { name, directory, manifest, testTask } of head.values()) {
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

    const task = testTask ?? 'test:ci'
    const ci = current[task]
    let changed = false

    for (const [key, prior] of Object.entries(normalized)) {
      if (
        !key.startsWith('test:') ||
        key === task ||
        Object.entries(current).some(
          ([name, command]) => name !== key && command.includes(key)
        )
      ) {
        continue
      }

      // Renaming a registered consumer keeps its execution local. A changed
      // command or an additional field still needs independent classification.
      if (
        task === 'test:e2e:consumer' &&
        ci &&
        !normalized[task] &&
        !Object.hasOwn(current, key) &&
        prior === ci
      ) {
        Reflect.deleteProperty(normalized, key)
        normalized[task] = ci
        changed = true
        groups.add('workspaceAutomation')
        continue
      }

      if (
        current[key] &&
        current[key] !== prior &&
        prior.startsWith('node --test ')
      ) {
        const ordinary = prior
          .split(' ')
          .filter(
            (file) =>
              !testCadence.browserChecks.localTests.includes(
                directory + '/' + file
              )
          )
          .join(' ')

        if (ordinary === current[key] && ordinary.startsWith('node --test ')) {
          normalized[key] = ordinary
          groups.add('workspaceAutomation')
        }
      }
    }

    const suite = testCadence.workspaces.suites[directory]
    const contracts = testCadence.repository.commandGroups[directory] ?? {}
    const supervisor = contracts['test:supervisor']
    const leaves = new Set([
      ...(suite?.tasks ?? []),
      ...(supervisor ? ['test:affected'] : []),
      ...(supervisor || suite || testCadence.workspaces.direct[directory]
        ? ['test:local']
        : []),
      ...Object.keys(contracts)
    ])
    const ordinary = new Set([...leaves, task, 'test'])

    for (const key of leaves) {
      if (
        !current[key] ||
        current[key] === normalized[key] ||
        [current, previous.scripts].some((scripts) =>
          Object.entries(scripts).some(
            ([name, value]) => !ordinary.has(name) && value.includes(key)
          )
        )
      ) {
        continue
      }

      normalized[key] = current[key]
      groups.add('workspaceAutomation')
      const contract = contracts[key]

      if (contract) {
        groups.add(contract)
      } else {
        changed = true
      }
    }

    if (ci && normalized[task] && ci !== normalized[task]) {
      groups.add('workspaceAutomation')
      if (!changed && sameTestInvocation(normalized, current, task)) {
        inputs.set(file, groups)
        continue
      }

      normalized[task] = ci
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
