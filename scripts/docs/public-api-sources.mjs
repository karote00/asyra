import { apiIndexSource } from './public-api-index.mjs'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import {
  readApprovedDocumentationInputs,
  packageGuide
} from './public-documentation-inputs.mjs'
import { checkArtifact, serializeJson } from './public-artifacts.mjs'

const readSource = (root, relativePath) =>
  fs.readFileSync(path.join(root, relativePath), 'utf8')

const sourcePathForTypesTarget = ({ directory, repositoryRoot, target }) => {
  if (typeof target !== 'string' || !target.endsWith('.d.ts')) {
    return null
  }

  const relativeSource = target
    .replace(/^\.\/dist\//, 'src/')
    .replace(/\.d\.ts$/, '.ts')
  const sourcePath = path.join(
    repositoryRoot,
    'packages',
    directory,
    relativeSource
  )

  if (fs.existsSync(sourcePath)) {
    return sourcePath
  }

  const tsxPath = sourcePath.replace(/\.ts$/, '.tsx')

  if (fs.existsSync(tsxPath)) {
    return tsxPath
  }

  throw new Error(
    `Cannot resolve public declaration source for packages/${directory}/${target}`
  )
}

// Keep this cache local to a single source program. Re-exports and repeated
// receiver types share the public member scan, never a previous build's types.
function describeExports(checker, root) {
  const packageRoot = path.join(root, 'packages') + path.sep
  const members = new Map()
  const hidden = ts.ModifierFlags.Private | ts.ModifierFlags.Protected

  function visible(symbol) {
    return (
      !symbol.name.startsWith('__') &&
      !symbol.name.startsWith('#') &&
      !symbol.declarations?.some(
        (node) => ts.getCombinedModifierFlags(node) & hidden
      )
    )
  }

  function properties(type) {
    if (!members.has(type)) {
      members.set(type, checker.getPropertiesOfType(type).filter(visible))
    }

    return members.get(type)
  }

  // An intermediate import or re-export can erase a runtime value even when
  // the final export and the original class are both written as values.
  function typeOnlyAlias(symbol) {
    const seen = new Set()

    while (symbol?.flags & ts.SymbolFlags.Alias && !seen.has(symbol)) {
      if (symbol.declarations?.some(ts.isTypeOnlyImportOrExportDeclaration)) {
        return true
      }

      seen.add(symbol)
      symbol = checker.getImmediateAliasedSymbol(symbol)
    }

    return false
  }

  function inspect(symbol, calls, names, typeOnly) {
    const alias = symbol.flags & ts.SymbolFlags.Alias
    const target = alias ? checker.getAliasedSymbol(symbol) : symbol
    const declaration = target.valueDeclaration ?? target.declarations?.[0]
    const only = !(target.flags & ts.SymbolFlags.Value) || typeOnlyAlias(symbol)

    if (only) {
      typeOnly.add(symbol.name)
    }

    if (!declaration) {
      return
    }

    const instance =
      target.flags &
      (ts.SymbolFlags.Class |
        ts.SymbolFlags.Interface |
        ts.SymbolFlags.TypeAlias)
    const declared = instance && checker.getDeclaredTypeOfSymbol(target)
    const value =
      !only && checker.getTypeOfSymbolAtLocation(target, declaration)
    const surface = declared || value

    if (
      surface &&
      surface.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)
    ) {
      for (const member of properties(surface)) {
        names.add(member.name)
      }
    }

    if (!value) {
      return
    }

    // Paths describe receivers. Parentheses indicate a returned value, never
    // a guarantee that the call accepts zero arguments. Follow an exported
    // factory once, then at most three property edges on owned types.
    const parents = new Set()

    function visit(type, route, depth) {
      if (
        parents.has(type) ||
        !(
          type.flags &
          (ts.TypeFlags.Object | ts.TypeFlags.Intersection | ts.TypeFlags.Union)
        )
      ) {
        return
      }

      const signatures = type.getCallSignatures()

      if (signatures.length) {
        calls.add(route)
      }

      if (!depth) {
        return
      }

      parents.add(type)
      for (const member of properties(type)) {
        const node = member.valueDeclaration ?? member.declarations?.[0]

        if (
          !node?.getSourceFile().fileName.startsWith(packageRoot) ||
          !/^[$A-Z_a-z][$\w]*$/.test(member.name)
        ) {
          continue
        }

        visit(
          checker.getTypeOfSymbolAtLocation(member, node),
          route + '.' + member.name,
          depth - 1
        )
      }

      parents.delete(type)
    }

    visit(value, symbol.name, 3)
    if (
      declared &&
      value.getConstructSignatures().length &&
      !declaration.modifiers?.some(
        (m) => m.kind === ts.SyntaxKind.AbstractKeyword
      ) &&
      !declaration.members?.some(
        (m) =>
          ts.isConstructorDeclaration(m) &&
          ts.getCombinedModifierFlags(m) & hidden
      )
    ) {
      visit(declared, 'new ' + symbol.name + '()', 3)
    }

    for (const signature of value.getCallSignatures()) {
      visit(signature.getReturnType(), symbol.name + '()', 3)
    }
  }

  return (symbols) => {
    const names = new Set()
    const calls = new Set()
    const typeOnly = new Set()

    for (const symbol of symbols) {
      inspect(symbol, calls, names, typeOnly)
    }

    return {
      calls: [...calls].sort(),
      members: [...names].sort(),
      symbols: symbols.map((s) => s.name).sort(),
      typeOnly: [...typeOnly].sort()
    }
  }
}

export const publicApiEntries = ({ packageReference, repositoryRoot }) => {
  const records = packageReference.packages.flatMap((packageRecord) => {
    const manifest = JSON.parse(
      readSource(repositoryRoot, packageRecord.manifestPath)
    )

    return packageRecord.publicEntries.map((entryPath) => {
      const exportValue =
        typeof manifest.exports === 'string'
          ? manifest.exports
          : manifest.exports?.[entryPath]
      let typesTarget = null

      if (exportValue && typeof exportValue === 'object') {
        typesTarget = exportValue.types
      } else if (entryPath === '.') {
        typesTarget = manifest.types
      }

      return {
        entryPath,
        name: packageRecord.name,
        sourcePath: sourcePathForTypesTarget({
          directory: packageRecord.directory,
          repositoryRoot,
          target: typesTarget
        })
      }
    })
  })
  const rootNames = records.map(({ sourcePath }) => sourcePath).filter(Boolean)
  // Resolve workspace imports through the same public source entries as roots.
  // Installed declarations may be absent or stale before a workspace build.
  const paths = Object.fromEntries(
    records
      .filter(({ sourcePath }) => sourcePath)
      .map(({ entryPath, name, sourcePath }) => [
        entryPath === '.' ? name : `${name}${entryPath.slice(1)}`,
        [sourcePath]
      ])
  )
  const program = ts.createProgram(rootNames, {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    paths,
    types: [],
    skipLibCheck: true,
    target: ts.ScriptTarget.ESNext
  })
  const checker = program.getTypeChecker()

  const describe = describeExports(checker, repositoryRoot)

  return new Map(
    packageReference.packages.map((packageRecord) => [
      packageRecord.name,
      records
        .filter(({ name }) => name === packageRecord.name)
        .map(({ entryPath, sourcePath }) => {
          if (!sourcePath) {
            return { ...describe([]), path: entryPath }
          }

          const sourceFile = program.getSourceFile(sourcePath)
          const moduleSymbol =
            sourceFile && checker.getSymbolAtLocation(sourceFile)

          if (!moduleSymbol) {
            throw new Error(
              `Cannot resolve public module symbols for ${packageRecord.name}${entryPath === '.' ? '' : entryPath.slice(1)}`
            )
          }

          const exportedSymbols = checker.getExportsOfModule(moduleSymbol)

          return { ...describe(exportedSymbols), path: entryPath }
        })
    ])
  )
}

export function publicApiIndex(root, packageReference) {
  const apiEntriesByPackage = publicApiEntries({
    packageReference,
    repositoryRoot: root
  })

  return {
    packages: packageReference.packages.map((packageRecord) => ({
      entries: apiEntriesByPackage.get(packageRecord.name),
      frameworkDependencies: packageRecord.frameworkDependencies,
      ...packageGuide(packageRecord.directory),
      name: packageRecord.name,
      publicEntries: packageRecord.publicEntries,
      version: packageRecord.version
    })),
    schemaVersion: 1
  }
}

export async function checkApiIndex({ repositoryRoot }) {
  const packages = await readApprovedDocumentationInputs({ repositoryRoot })
  const index = publicApiIndex(repositoryRoot, packages)

  checkArtifact(
    'docs/public/generated/api-index.json',
    apiIndexSource(repositoryRoot),
    serializeJson(index)
  )

  return index
}
