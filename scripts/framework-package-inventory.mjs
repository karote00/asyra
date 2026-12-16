import fs from 'node:fs'
import path from 'node:path'
import { FRAMEWORK_RELEASE_PACKAGE_NAMES } from './framework-release-packages.js'

// This shared inventory has no Git or publication prerequisites.
export function frameworkPackageInventory({ repositoryRoot }) {
  const resolvedRoot = path.resolve(repositoryRoot)
  const packagesRoot = path.join(resolvedRoot, 'packages')
  const publicPackages = fs
    .readdirSync(packagesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const manifestPath = path.join(packagesRoot, entry.name, 'package.json')

      if (!fs.existsSync(manifestPath)) {
        return []
      }

      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

      if (manifest.private === true) {
        return []
      }

      return [
        {
          directory: entry.name,
          manifestPath: path.relative(resolvedRoot, manifestPath),
          manifest
        }
      ]
    })

  const packagesByName = new Map(
    publicPackages.map((record) => [record.manifest.name, record])
  )

  if (
    packagesByName.size !== publicPackages.length ||
    new Set(FRAMEWORK_RELEASE_PACKAGE_NAMES).size !==
      FRAMEWORK_RELEASE_PACKAGE_NAMES.length
  ) {
    throw new Error('Duplicate Framework package name in manifest or allowlist')
  }

  const unexpectedNames = [...packagesByName.keys()]
    .filter((name) => !FRAMEWORK_RELEASE_PACKAGE_NAMES.includes(name))
    .sort()
  const missingNames = FRAMEWORK_RELEASE_PACKAGE_NAMES.filter(
    (name) => !packagesByName.has(name)
  )

  if (missingNames.length > 0 || unexpectedNames.length > 0) {
    throw new Error(
      `Framework release package set mismatch: missing=[${missingNames.join(
        ', '
      )}] unexpected=[${unexpectedNames.join(', ')}]`
    )
  }

  return FRAMEWORK_RELEASE_PACKAGE_NAMES.map((name) => {
    const record = packagesByName.get(name)
    const expectedDirectory = name.slice('@asyra/'.length)

    if (record.directory !== expectedDirectory) {
      throw new Error(
        `${name} must be owned by packages/${expectedDirectory}, found packages/${record.directory}`
      )
    }

    const manifest = record.manifest

    return {
      name,
      directory: record.directory,
      manifestPath: record.manifestPath,
      version: manifest.version,
      private: manifest.private === true,
      license: manifest.license,
      main: manifest.main,
      module: manifest.module,
      types: manifest.types,
      exports: manifest.exports,
      files: manifest.files,
      dependencies: manifest.dependencies ?? {},
      peerDependencies: manifest.peerDependencies ?? {}
    }
  })
}
