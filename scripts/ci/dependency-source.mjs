import ts from 'typescript'
const INTERNAL_SCOPE = '@asyra/'
const MOCK_MODULE_METHODS = new Set([
  'mock',
  'doMock',
  'importActual',
  'importMock'
])

function sourceFileKind(filePath) {
  if (filePath.endsWith('.tsx')) {
    return ts.ScriptKind.TSX
  }

  if (filePath.endsWith('.jsx')) {
    return ts.ScriptKind.JSX
  }

  if (filePath.endsWith('.js')) {
    return ts.ScriptKind.JS
  }

  return ts.ScriptKind.TS
}

function moduleSpecifierText(node) {
  return node && ts.isStringLiteralLike(node) ? node.text : undefined
}

function importTypeSpecifierText(node) {
  if (!ts.isLiteralTypeNode(node.argument)) {
    return
  }

  return moduleSpecifierText(node.argument.literal)
}

function isMockModuleReference(expression) {
  return (
    ts.isPropertyAccessExpression(expression) &&
    ts.isIdentifier(expression.expression) &&
    (expression.expression.text === 'vi' ||
      expression.expression.text === 'jest') &&
    MOCK_MODULE_METHODS.has(expression.name.text)
  )
}

export function extractInternalImports(source, filePath) {
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    sourceFileKind(filePath)
  )

  return internalImports(sourceFile)
}

export function internalImports(sourceFile) {
  const imports = []

  function addImport(specifier) {
    if (specifier?.startsWith(INTERNAL_SCOPE)) {
      imports.push(specifier)
    }
  }

  function visit(node) {
    for (const jsDoc of node.jsDoc ?? []) {
      for (const tag of jsDoc.tags ?? []) {
        if (tag.typeExpression?.type) {
          visit(tag.typeExpression.type)
        }
      }
    }

    if (ts.isImportTypeNode(node)) {
      addImport(importTypeSpecifierText(node))
    } else if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      addImport(moduleSpecifierText(node.moduleSpecifier))
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      addImport(moduleSpecifierText(node.moduleReference.expression))
    } else if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const isRequire =
        ts.isIdentifier(node.expression) && node.expression.text === 'require'
      const isDynamicImport =
        node.expression.kind === ts.SyntaxKind.ImportKeyword

      if (
        isRequire ||
        isDynamicImport ||
        isMockModuleReference(node.expression)
      ) {
        addImport(moduleSpecifierText(node.arguments[0]))
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)

  return imports
}

export function resolveWorkspaceImport(importedPackage, workspaceNames) {
  let owner

  for (const workspaceName of workspaceNames) {
    const ownsImport =
      importedPackage === workspaceName ||
      importedPackage.startsWith(`${workspaceName}/`)

    if (ownsImport && (!owner || workspaceName.length > owner.length)) {
      owner = workspaceName
    }
  }

  return owner
}

function isTestFile(relativeFile) {
  const normalized = relativeFile.replaceAll('\\', '/')

  return (
    // Dedicated E2E browser entries and helpers are test sources too.
    normalized.startsWith('e2e/') ||
    /(^|\/)__(tests|mocks)__(\/|$)/.test(normalized) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(normalized)
  )
}

export function validateSourceImports({
  workspaceName,
  relativeFile,
  source,
  dependencies,
  devDependencies,
  packedFiles = [],
  workspaceNames
}) {
  const declaredDependencies = new Set(dependencies)

  const privateBuildInput =
    packedFiles.includes('dist') &&
    packedFiles.every((entry) => {
      const file = entry.replace(/^\.\//u, '').replace(/\/$/u, '')

      return (
        file !== '.' &&
        file !== '' &&
        !/[*!?{}[\]]/u.test(file) &&
        file !== 'build.mjs' &&
        file !== 'build-inputs' &&
        !file.startsWith('build-inputs/')
      )
    }) &&
    (relativeFile.startsWith('build-inputs/') || relativeFile === 'build.mjs')

  if (isTestFile(relativeFile) || privateBuildInput) {
    for (const dependency of devDependencies) {
      declaredDependencies.add(dependency)
    }
  }

  const missing = new Set()

  for (const importedPackage of extractInternalImports(source, relativeFile)) {
    const owner = resolveWorkspaceImport(importedPackage, workspaceNames)

    if (owner === workspaceName) {
      continue
    }

    if (!owner || !declaredDependencies.has(owner)) {
      missing.add(owner ?? importedPackage)
    }
  }

  return [...missing]
}
