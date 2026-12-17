import fs from 'node:fs'
import path from 'node:path'

export const apiIndexSource = (repositoryRoot) =>
  fs.readFileSync(
    path.join(repositoryRoot, 'docs/public/generated/api-index.json'),
    'utf8'
  )

// The generator owns the comparison to live exports. Page and README
// validators consume the tracked index and never invoke that generator.
export function readApiIndex(repositoryRoot) {
  const index = JSON.parse(apiIndexSource(repositoryRoot))

  if (
    index.schemaVersion !== 1 ||
    !Array.isArray(index.packages) ||
    !index.packages.length ||
    new Set(index.packages.map((item) => item.name)).size !==
      index.packages.length ||
    index.packages.some(
      (item) =>
        !item.name ||
        !Array.isArray(item.publicEntries) ||
        !Array.isArray(item.entries)
    )
  ) {
    throw new Error('Invalid public API index')
  }

  return index
}

export const validatePublicImportMentions = ({ apiIndex, pageId, source }) => {
  const packagesByName = new Map(
    apiIndex.packages.map((packageRecord) => [
      packageRecord.name,
      packageRecord
    ])
  )

  for (const match of source.matchAll(
    /@asyra\/(?:[a-z0-9-]+|\*)(?:\/[a-z0-9._/-]+)?/gi
  )) {
    const mention = match[0]

    if (mention === '@asyra/*') {
      continue
    }

    const [, packageDirectory, ...subpathParts] = mention.split('/')
    const packageName = `@asyra/${packageDirectory}`
    const packageRecord = packagesByName.get(packageName)

    if (!packageRecord) {
      throw new Error(`${pageId} names an unsupported package: ${mention}`)
    }

    if (
      subpathParts.some((segment) =>
        ['dist', 'internal', 'src'].includes(segment)
      )
    ) {
      throw new Error(`${pageId} names a private package path: ${mention}`)
    }

    const entryPath =
      subpathParts.length === 0 ? '.' : `./${subpathParts.join('/')}`

    if (!packageRecord.publicEntries.includes(entryPath)) {
      throw new Error(
        `${pageId} names an unsupported public subpath: ${mention}`
      )
    }
  }
}
