#!/usr/bin/env node
/**
 * Validate internal monorepo dependencies from actual source imports.
 *
 * Usage:
 *   yarn deps:validate
 *   yarn deps:validate --verbose
 */

import fs from 'fs'
import path from 'path'
import process from 'process'
import { fileURLToPath, URL } from 'url'
import { browserSource } from './ci/source-test-policy.cjs'
import { glob } from 'glob'
import ts from 'typescript'

const INTERNAL_SCOPE = '@asyra/'
const SOURCE_GLOB = '**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}'
const MOCK_MODULE_METHODS = new Set([
  'mock',
  'doMock',
  'importActual',
  'importMock'
])

function readJSON(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'))
}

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

function addMissingDependency(
  missingDependencies,
  workspaceName,
  dependency,
  file
) {
  if (!missingDependencies.has(workspaceName)) {
    missingDependencies.set(workspaceName, new Map())
  }

  const dependencies = missingDependencies.get(workspaceName)

  if (!dependencies.has(dependency)) {
    dependencies.set(dependency, new Set())
  }

  dependencies.get(dependency).add(file)
}

export async function discoverDependencies(rootDir) {
  const rootManifestPath = path.join(rootDir, 'package.json')

  if (!fs.existsSync(rootManifestPath)) {
    return {
      workspaces: [],
      selfDependencies: [],
      missingDependencies: new Map(),
      setupError: 'root package.json not found'
    }
  }

  const rootManifest = readJSON(rootManifestPath)
  const workspacePatterns = Array.isArray(rootManifest.workspaces)
    ? rootManifest.workspaces
    : rootManifest.workspaces?.packages

  if (!Array.isArray(workspacePatterns) || workspacePatterns.length === 0) {
    return {
      workspaces: [],
      selfDependencies: [],
      missingDependencies: new Map(),
      setupError: 'root package.json does not declare workspaces'
    }
  }

  const workspaceManifestPatterns = workspacePatterns.map(
    (pattern) => `${pattern.replace(/\/$/, '')}/package.json`
  )
  const workspaceManifestPaths = await glob(workspaceManifestPatterns, {
    cwd: rootDir,
    absolute: true,
    nodir: true,
    ignore: ['**/node_modules/**']
  })
  const workspaceDirs = [
    ...new Set(workspaceManifestPaths.map((manifest) => path.dirname(manifest)))
  ].sort()
  const workspaces = workspaceDirs.map((directory) => {
    const manifest = readJSON(path.join(directory, 'package.json'))

    return {
      name: manifest.name,
      directory,
      dependencies: Object.keys({
        ...manifest.dependencies,
        ...manifest.peerDependencies
      }),
      packedFiles: manifest.files ?? [],
      devDependencies: Object.keys(manifest.devDependencies || {})
    }
  })

  return { workspaces }
}

export async function validateDependencies({
  rootDir = process.cwd(),
  verbose = false,
  files: selected,
  fullDirectories = [],
  directories
} = {}) {
  const root = fs.realpathSync(rootDir)

  if (
    (process.env.NODE_TEST_CONTEXT || process.env.CI_SOURCE_CHECK_EVIDENCE) &&
    root === fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)))
  ) {
    throw new Error(
      'Repository scans belong to the standalone dependency check'
    )
  }

  const inventory = await discoverDependencies(root)

  if (inventory.setupError) {
    return inventory
  }

  const workspaceNames = new Set(inventory.workspaces.map(({ name }) => name))
  const workspaces =
    directories === undefined
      ? inventory.workspaces
      : inventory.workspaces.filter((w) =>
          directories.includes(path.relative(root, w.directory))
        )

  if (
    directories !== undefined &&
    (!Array.isArray(directories) ||
      !directories.length ||
      directories.length !== workspaces.length)
  ) {
    throw new Error('Invalid dependency workspace selection')
  }

  if (
    !Array.isArray(fullDirectories) ||
    new Set(fullDirectories).size !== fullDirectories.length ||
    fullDirectories.some((dir) => !selected || !directories?.includes(dir))
  ) {
    throw new Error('Invalid full dependency workspace selection')
  }

  const scanned = []

  if (
    selected !== undefined &&
    (!directories ||
      !Array.isArray(selected) ||
      !selected.length ||
      new Set(selected).size !== selected.length ||
      selected.some(
        (file) =>
          typeof file !== 'string' ||
          !file
            .split('/')
            .every(
              (part) =>
                part &&
                !part.startsWith('.') &&
                part !== 'node_modules' &&
                part !== 'dist'
            ) ||
          !path.matchesGlob(file, SOURCE_GLOB) ||
          browserSource(file)
      ))
  ) {
    throw new Error('Invalid dependency file selection')
  }

  const selfDependencies = workspaces
    .filter(
      ({ name, dependencies, devDependencies }) =>
        dependencies.includes(name) || devDependencies.includes(name)
    )
    .map(({ name }) => name)
  const missingDependencies = new Map()

  if (verbose) {
    console.log(`Found ${workspaces.length} workspaces`)
  }

  for (const workspace of workspaces) {
    if (verbose) {
      console.log(`\nScanning ${workspace.name}`)
    }

    let files

    const exact =
      selected &&
      !fullDirectories.includes(path.relative(root, workspace.directory))

    if (exact) {
      const prefix = path.relative(root, workspace.directory) + '/'

      files = selected
        .filter((file) => file.startsWith(prefix))
        .map((file) => {
          const absolute = path.join(root, file)

          if (
            !fs.lstatSync(absolute, { throwIfNoEntry: false })?.isFile() ||
            fs.realpathSync(absolute) !== absolute
          ) {
            throw new Error('Missing dependency file - ' + file)
          }

          for (
            let dir = path.dirname(absolute);
            dir !== workspace.directory;
            dir = path.dirname(dir)
          ) {
            if (fs.existsSync(path.join(dir, 'package.json'))) {
              throw new Error('Nested dependency file - ' + file)
            }
          }

          return absolute
        })
      if (!files.length) {
        throw new Error('Missing dependency file for ' + prefix)
      }
    } else {
      const nestedManifests = await glob('**/package.json', {
        cwd: workspace.directory,
        nodir: true,
        ignore: ['**/node_modules/**', '**/dist/**']
      })
      const nestedPackageIgnores = nestedManifests
        .filter((manifest) => manifest !== 'package.json')
        .map((manifest) => `${path.posix.dirname(manifest)}/**`)

      files = await glob(SOURCE_GLOB, {
        cwd: workspace.directory,
        absolute: true,
        ignore: ['**/node_modules/**', '**/dist/**', ...nestedPackageIgnores]
      })
    }

    for (const file of files.sort()) {
      if (browserSource(path.relative(root, file))) {
        continue
      }

      if (exact) {
        scanned.push(path.relative(root, file))
      }

      const relativeFile = path.relative(workspace.directory, file)
      const source = fs.readFileSync(file, 'utf-8')
      const missing = validateSourceImports({
        workspaceName: workspace.name,
        relativeFile,
        source,
        dependencies: workspace.dependencies,
        devDependencies: workspace.devDependencies,
        packedFiles: workspace.packedFiles,
        workspaceNames
      })

      for (const dependency of missing) {
        addMissingDependency(
          missingDependencies,
          workspace.name,
          dependency,
          relativeFile
        )
      }
    }
  }

  if (selected && scanned.length !== selected.length) {
    throw new Error('Incomplete dependency file selection')
  }

  return {
    ...(selected && { scanned: scanned.sort() }),
    workspaces,
    selfDependencies,
    missingDependencies,
    setupError: undefined
  }
}

function reportValidation(result) {
  if (result.setupError) {
    console.error(`✖ ${result.setupError}`)

    return false
  }

  if (result.selfDependencies.length > 0) {
    console.error('\n✖ Invalid dependency configuration\n')
    for (const name of result.selfDependencies) {
      console.error(`- ${name} depends on itself`)
    }

    console.error('\nThis is always invalid in a monorepo.')

    return false
  }

  if (result.missingDependencies.size === 0) {
    console.log('✔ Dependency validation passed\n')
    console.log(`Workspaces scanned: ${result.workspaces.length}`)
    console.log('No missing internal dependencies found.')

    return true
  }

  console.error('\n✖ Dependency validation failed\n')
  console.error('Missing internal dependencies detected:\n')

  for (const [workspaceName, dependencies] of result.missingDependencies) {
    console.error(`- ${workspaceName}`)
    for (const [dependency, files] of dependencies) {
      console.error(`  → missing dependency: ${dependency}`)
      for (const file of files) {
        console.error(`    - ${file}`)
      }
    }

    console.error('')
  }

  return false
}

export async function main(args = process.argv.slice(2)) {
  const directories = []
  const fullDirectories = []
  const files = []

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--verbose') {
      continue
    }

    if (args[i] === '--file' && args[i + 1]) {
      files.push(args[++i])
      continue
    }

    if (args[i] === '--full-workspace' && args[i + 1]) {
      fullDirectories.push(args[i + 1])
      directories.push(args[++i])
      continue
    }

    if (args[i] !== '--workspace' || !args[i + 1]) {
      throw new Error('Invalid workspace arguments')
    }

    directories.push(args[++i])
  }

  const result = await validateDependencies({
    files: files.length ? files : undefined,
    fullDirectories,
    directories: directories.length ? directories : undefined,
    verbose: args.includes('--verbose')
  })

  if (result.scanned) {
    console.log('Dependency files checked', JSON.stringify(result.scanned))
  }

  if (!result.setupError) {
    console.log(
      'Dependency validation owners',
      JSON.stringify(result.workspaces.map((w) => w.name))
    )
  }

  return reportValidation(result) ? 0 : 1
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : undefined

if (invokedPath === fileURLToPath(import.meta.url)) {
  process.exitCode = await main()
}
