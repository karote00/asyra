#!/usr/bin/env node
import { publicSourceDigest } from './public-source-digest.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  packageSources,
  checkReference,
  writeReference
} from './public-package-reference.mjs'
import { publicApiIndex } from './public-api-sources.mjs'
import { PAGE_PATHS, publicPages, serializedPages } from './public-pages.mjs'
import { checkArtifact, serializeJson } from './public-artifacts.mjs'

const PUBLIC_DOCUMENTATION_PATHS = {
  ...PAGE_PATHS,
  apiIndex: 'docs/public/generated/api-index.json',
  sourceMap: 'docs/public/generated/source-map.json'
}

const readSource = (root, relativePath) =>
  fs.readFileSync(path.join(root, relativePath), 'utf8')

async function documentationBundle(repositoryRoot, referenceAction) {
  const root = path.resolve(repositoryRoot)
  const { content, reference: packageReference } = await packageSources({
    repositoryRoot: root
  })

  referenceAction(root, packageReference)
  const publication = publicPages(root, content, packageReference.release)
  const pages = publication.contentIndex.pages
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

  const apiIndex = publicApiIndex(root, packageReference)

  return { ...publication, apiIndex, sourceMap }
}

const serializedBundle = ({ apiIndex, sourceMap, ...pages }) => ({
  ...serializedPages(pages),
  apiIndex: serializeJson(apiIndex),
  sourceMap: serializeJson(sourceMap)
})

export const writePublicDocumentation = async ({ repositoryRoot }) => {
  const bundle = await documentationBundle(repositoryRoot, writeReference)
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
  const bundle = await documentationBundle(repositoryRoot, checkReference)
  const serialized = serializedBundle(bundle)

  for (const [key, relativePath] of Object.entries(
    PUBLIC_DOCUMENTATION_PATHS
  )) {
    checkArtifact(
      relativePath,
      readSource(repositoryRoot, relativePath),
      serialized[key]
    )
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
