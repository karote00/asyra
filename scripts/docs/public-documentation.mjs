#!/usr/bin/env node

import { publicSourceDigest } from './public-source-digest.mjs'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

import { readReleaseHistory, renderReleaseHistory } from './release-history.mjs'
import { readPublicContentContract } from './public-content-contract.mjs'
import {
  checkPublicPackageReference,
  createPublicPackageReference,
  writePublicPackageReference
} from './public-package-reference.mjs'

export const WEBSITE_LLM_DISCOVERY_PATH =
  'apps/asyra-framework-site/public/llms.txt'

export const PUBLIC_DOCUMENTATION_PATHS = Object.freeze({
  releaseHistory: 'docs/public/updates/history.md',
  apiIndex: 'docs/public/generated/api-index.json',
  contentIndex: 'docs/public/generated/content-index.json',
  llms: 'docs/public/llms.txt',
  sourceMap: 'docs/public/generated/source-map.json',
  websiteLlms: WEBSITE_LLM_DISCOVERY_PATH
})

const SECTION_IDS = Object.freeze([
  'overview',
  'start',
  'concepts',
  'extend',
  'customize',
  'reference'
])

const sha256 = (value) => createHash('sha256').update(value).digest('hex')

const readSource = (root, relativePath) =>
  fs.readFileSync(path.join(root, relativePath), 'utf8')

const markdownHeadings = (source) =>
  [...source.matchAll(/^(#{1,6})\s+(.+)$/gm)].map((match) => ({
    depth: match[1].length,
    title: match[2].replaceAll('`', '')
  }))

const markdownWordCount = (source) => {
  const words = source
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`#*_[\]()>|]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  return words.length
}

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

const serializeJson = (value) => `${JSON.stringify(value, null, 2)}\n`

const serializeLlms = ({ contentIndex, website = false }) => {
  const starterHref = website
    ? '/docs#generic-starter-source'
    : 'index.md#generic-starter-source'
  const designGuide = website
    ? 'https://raw.githubusercontent.com/karote00/asyra/main/sdk/design/README.md'
    : '../../sdk/design/README.md'
  const lines = [
    '# Asyra Framework',
    '',
    '> Public, source-mapped documentation for people and AI coding agents.',
    '',
    `This index contains ${contentIndex.pages.length} public Markdown pages.`,
    'Current: browser/Core composition, official 2D Preset, and engine-neutral CUSTOM composition.',
    'Future: Headless Core and Core Kernel for non-visible and machine-facing products; no current public API or delivery date.',
    '',
    `Embed a drawing board, move inspector controls into a sidebar, or build a ticket editor with the [Design SDK](${designGuide}). For an installed version, use node_modules/@asyra/design/README.md and its public declarations.`,
    '',
    `For sticky notes, arrows, frames and typed domain nodes, [embed a whiteboard](${website ? '/docs#embed-the-whiteboard-sdk' : 'index.md#embed-the-whiteboard-sdk'}). Its archive includes examples/AI_BRIEF.md and public declarations.`,
    '',
    `Ask a coding agent to add an autosaving drawing board with [Asyra Skill](${website ? '/docs/start/install-skill' : 'start/install-skill.md'}). For editable product source, [create a Design App](${website ? '/docs/start/create-design-app' : 'start/create-design-app.md'}).`,
    '',
    `Create a Generic Starter project with \`npx create-asyra-app@0.1.0 my-app --package-manager=npm\` on Node.js 24; npm and Yarn are supported. See [Starter source and onboarding](${starterHref}).`,
    'Use create-asyra-design-app for a ready-to-use design-tool product, or install @asyra/core for advanced composition. Use Extend for app-owned product behavior, and Customize when replacing Framework composition or providers.',
    'Treat app domain schemas, permissions, migration, retrieval, services, and product rules as app-owned.',
    '',
    '## Public pages',
    ''
  ]

  for (const page of contentIndex.pages) {
    let href = page.path

    if (website) {
      href = page.id === 'overview' ? '/docs' : `/docs/${page.id}`
    }

    lines.push(`- [${page.title}](${href}): ${page.description}`)
  }

  lines.push('')

  return lines.join('\n')
}

export const createPublicDocumentationBundle = async ({ repositoryRoot }) => {
  const root = path.resolve(repositoryRoot)
  const content = await readPublicContentContract({ repositoryRoot: root })
  const packageReference = await createPublicPackageReference({
    repositoryRoot: root
  })

  const markdownByPath = new Map(
    content.pages
      .filter((page) => page.path !== 'updates/history.md')
      .map((page) => [page.path, readSource(root, `docs/public/${page.path}`)])
  )
  const releaseHistory = readReleaseHistory({
    pages: content.pages,

    read: (file) => markdownByPath.get(file)
  })
  const historyMarkdown = renderReleaseHistory(releaseHistory)

  markdownByPath.set('updates/history.md', historyMarkdown)
  const pages = content.pages.map((page) => {
    const markdownPath = `docs/public/${page.path}`
    const markdown = markdownByPath.get(page.path)

    return {
      contentSha256: sha256(markdown),
      description: page.description,
      headings: markdownHeadings(markdown),
      id: page.id,
      markdownPath,
      packages: page.packages,
      path: page.path,
      section: page.section,
      title: page.title,
      wordCount: markdownWordCount(markdown)
    }
  })

  const contentIndex = {
    pages,
    releaseHistory,
    release: {
      family: packageReference.release.family,
      packageCount: packageReference.release.packageCount,
      publicationAuthorized: packageReference.release.publicationAuthorized,
      status: packageReference.release.status
    },
    schemaVersion: 1,
    sections: SECTION_IDS.map((id) => ({
      id,
      pageIds: pages
        .filter((page) => page.section.toLowerCase() === id)
        .map((page) => page.id)
    }))
  }

  const sourceMap = {
    pages: content.pages.map((page) => ({
      id: page.id,
      pageSha256: pages.find(({ id }) => id === page.id).contentSha256,
      sources: page.sources.map((sourcePath) => ({
        path: sourcePath,
        sha256: publicSourceDigest(sourcePath, readSource(root, sourcePath))
      }))
    })),
    schemaVersion: 1
  }

  const apiEntriesByPackage = publicApiEntries({
    packageReference,
    repositoryRoot: root
  })

  const apiIndex = {
    packages: packageReference.packages.map((packageRecord) => ({
      entries: apiEntriesByPackage.get(packageRecord.name),
      frameworkDependencies: packageRecord.frameworkDependencies,
      guideId: packageRecord.guideId,
      guidePath: packageRecord.guidePath,
      name: packageRecord.name,
      publicEntries: packageRecord.publicEntries,
      version: packageRecord.version
    })),
    schemaVersion: 1
  }

  return {
    releaseHistory: historyMarkdown,
    apiIndex,
    contentIndex,
    llms: serializeLlms({ contentIndex }),
    websiteLlms: serializeLlms({ contentIndex, website: true }),
    sourceMap
  }
}

const serializedBundle = (bundle) => ({
  releaseHistory: bundle.releaseHistory,
  apiIndex: serializeJson(bundle.apiIndex),
  contentIndex: serializeJson(bundle.contentIndex),
  llms: bundle.llms,
  sourceMap: serializeJson(bundle.sourceMap),
  websiteLlms: bundle.websiteLlms
})

export const writePublicDocumentation = async ({ repositoryRoot }) => {
  await writePublicPackageReference({ repositoryRoot })
  const bundle = await createPublicDocumentationBundle({ repositoryRoot })
  const serialized = serializedBundle(bundle)

  for (const [key, relativePath] of Object.entries(
    PUBLIC_DOCUMENTATION_PATHS
  )) {
    fs.mkdirSync(path.dirname(path.join(repositoryRoot, relativePath)), {
      recursive: true
    })
    fs.writeFileSync(path.join(repositoryRoot, relativePath), serialized[key])
  }

  return bundle
}

export const checkPublicDocumentation = async ({ repositoryRoot }) => {
  await checkPublicPackageReference({ repositoryRoot })
  const bundle = await createPublicDocumentationBundle({ repositoryRoot })
  const serialized = serializedBundle(bundle)

  for (const [key, relativePath] of Object.entries(
    PUBLIC_DOCUMENTATION_PATHS
  )) {
    const artifactPath = path.join(repositoryRoot, relativePath)

    if (!fs.existsSync(artifactPath)) {
      throw new Error(
        `${relativePath} is missing; generate public documentation`
      )
    }

    if (fs.readFileSync(artifactPath, 'utf8') !== serialized[key]) {
      throw new Error(
        `${relativePath} is stale; regenerate public documentation`
      )
    }
  }

  return bundle
}

const isDirectInvocation =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectInvocation) {
  const [mode, ...unexpected] = process.argv.slice(2)

  if (!['--check', '--write'].includes(mode) || unexpected.length > 0) {
    throw new Error(
      'Usage: node scripts/docs/public-documentation.mjs --check|--write'
    )
  }

  const repositoryRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../..'
  )
  const bundle =
    mode === '--write'
      ? await writePublicDocumentation({ repositoryRoot })
      : await checkPublicDocumentation({ repositoryRoot })

  process.stdout.write(
    `Public documentation ${
      mode === '--write' ? 'written' : 'current'
    }: ${bundle.contentIndex.pages.length} pages, ${
      bundle.apiIndex.packages.length
    } packages\n`
  )
}
