// Both manifest snapshots are needed to distinguish a source edit from a
// change in the set of package names usable in imports.
export function sharedGuards({
  productPaths,
  graphInputs,
  uniquePaths,
  complete,
  rootImpact,
  relationshipPolicy,
  afterOwner,
  beforeOwner,
  isSource
}) {
  const inputs = new Set(uniquePaths)
  const layoutChanged = rootImpact.reasons.includes('package.json:workspaces')
  const fullLint =
    complete ||
    rootImpact.changedScripts?.includes('lint') ||
    relationshipPolicy.lintFullInputPaths.some((file) => inputs.has(file)) ||
    rootImpact.rootDependencies.some((name) => /eslint|prettier/.test(name))
  const lintInputs = uniquePaths.filter(isSource)
  const fullNaming =
    complete ||
    rootImpact.changedScripts?.includes('lint:naming') ||
    layoutChanged ||
    [
      ...relationshipPolicy.namingTests,
      'scripts/ci/authored-files.mjs',
      'scripts/__tests__/fixtures/retained-app-update-evidence.json'
    ].some((file) => inputs.has(file))
  const securityInputs = uniquePaths.filter(
    (file) =>
      file === 'yarn.lock' ||
      file === '.yarnrc.yml' ||
      file.startsWith('.yarn/patches/')
  )
  const graphOwner = relationshipPolicy.repositoryScriptGroups.workspaceGraph
  const turboInputs = new Set(graphInputs)

  for (const file of graphOwner.tests) {
    if (inputs.has(file)) {
      turboInputs.add(file)
    }
  }

  if (
    graphOwner.dependencies.some((name) =>
      rootImpact.rootDependencies.includes(name)
    )
  ) {
    for (const file of securityInputs) {
      if (file === 'yarn.lock' || file.startsWith('.yarn/patches/')) {
        turboInputs.add(file)
      }
    }
  }

  if (rootImpact.rootDependencies.length && inputs.has('package.json')) {
    securityInputs.push('package.json')
  }

  const dependencyInputs = []
  const directories = new Set()
  let fullDependencies = complete || layoutChanged

  for (const file of new Set(productPaths)) {
    if (file === 'scripts/deps-validate.js') {
      fullDependencies = true
      dependencyInputs.push(file)
      continue
    }

    if (!isSource(file) && !file.endsWith('/package.json')) {
      continue
    }

    const before = beforeOwner(file)
    const after = afterOwner(file)
    const owner = after ?? before

    if (!owner) {
      continue
    }

    if (file === owner.directory + '/package.json') {
      turboInputs.add(file)
      if (
        JSON.stringify(before?.dependencySpecs) !==
        JSON.stringify(after?.dependencySpecs)
      ) {
        securityInputs.push(file)
      }
    }

    dependencyInputs.push(file)
    if (!after || after.name !== before?.name) {
      fullDependencies = true
    } else {
      directories.add(after.directory)
    }
  }

  const guard = (files) => ({
    mode: complete || files.length ? 'full' : 'not-selected',
    inputs: files.sort()
  })

  const dependencyValidation = guard(dependencyInputs)

  if (!fullDependencies && directories.size) {
    dependencyValidation.mode = 'workspaces'
    dependencyValidation.directories = [...directories].sort()
  }

  if (fullDependencies) {
    dependencyValidation.mode = 'full'
  }

  const fileCheck = (full, files, rule, reason) => {
    if (full) {
      return { mode: 'full', inputs: [], reason: rule }
    }

    return {
      mode: files.length ? 'files' : 'not-selected',
      inputs: files,
      reason
    }
  }

  return {
    securityAudit: guard(securityInputs),
    dependencyValidation,
    turboValidation: guard([...turboInputs]),
    lint: fileCheck(
      fullLint,
      lintInputs,
      'lint-policy-or-scheduled',
      'changed-files'
    ),
    naming: {
      ...fileCheck(
        fullNaming,
        uniquePaths.filter((file) => !/(?:^|\/)\.gitignore$/.test(file)),
        'naming-policy-or-scheduled',
        'changed-authored-files'
      ),
      command: 'lint:naming'
    }
  }
}
