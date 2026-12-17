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

  const membersForExport = (exportSymbol) => {
    const target =
      exportSymbol.flags & ts.SymbolFlags.Alias
        ? checker.getAliasedSymbol(exportSymbol)
        : exportSymbol
    const declaration = target.valueDeclaration ?? target.declarations?.[0]

    if (!declaration) {
      return []
    }

    const types = []

    if (
      target.flags &
      (ts.SymbolFlags.Class |
        ts.SymbolFlags.Interface |
        ts.SymbolFlags.TypeAlias)
    ) {
      types.push(checker.getDeclaredTypeOfSymbol(target))
    }

    if (
      target.flags &
      (ts.SymbolFlags.Variable | ts.SymbolFlags.Property | ts.SymbolFlags.Alias)
    ) {
      types.push(checker.getTypeOfSymbolAtLocation(target, declaration))
    }

    return [
      ...new Set(
        types.flatMap((type) =>
          checker
            .getPropertiesOfType(type)
            .map(({ name }) => name)
            .filter((name) => !name.startsWith('__'))
        )
      )
    ].sort()
  }

  return new Map(
    packageReference.packages.map((packageRecord) => [
      packageRecord.name,
      records
        .filter(({ name }) => name === packageRecord.name)
        .map(({ entryPath, sourcePath }) => {
          if (!sourcePath) {
            return { members: [], path: entryPath, symbols: [] }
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

          return {
            members: [
              ...new Set(exportedSymbols.flatMap(membersForExport))
            ].sort(),
            path: entryPath,
            symbols: exportedSymbols.map(({ name }) => name).sort()
          }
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
