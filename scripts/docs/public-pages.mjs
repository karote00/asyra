import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { readReleaseHistory, renderReleaseHistory } from './release-history.mjs'
import { publicContentSources } from './public-content-contract.mjs'
import { publicPageHref } from './public-page-href.mjs'
import { checkArtifact, serializeJson } from './public-artifacts.mjs'
export const WEBSITE_LLM_DISCOVERY_PATH =
  'apps/asyra-framework-site/public/llms.txt'

export const PAGE_PATHS = Object.freeze({
  releaseHistory: 'docs/public/updates/history.md',
  contentIndex: 'docs/public/generated/content-index.json',
  llms: 'docs/public/llms.txt',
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
    '## Citation and reuse',
    '',
    'Asa Tsai, Asyra Framework. https://asyra.dev',
    'Cite the software using https://github.com/karote00/asyra/blob/main/CITATION.cff',
    'Code, examples and Skill instructions use MIT. Educational text and diagrams use CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).',
    'When sharing or adapting a guide, credit the authors, link to the original page and license, retain notices and indicate changes.',
    'See https://github.com/karote00/asyra/blob/main/docs/LICENSE.md for the license scope and a sample credit.',
    '',
    '## Getting started',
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
    const href = website ? publicPageHref(page.id) : page.path

    lines.push(`- [${page.title}](${href}): ${page.description}`)
  }

  lines.push('')

  return lines.join('\n')
}

export function publicationPages({ content, release, readMarkdown }) {
  const markdownByPath = new Map(
    content.pages
      .filter((page) => page.path !== 'updates/history.md')
      .map((page) => [page.path, readMarkdown(page.path)])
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
      family: release.family,
      packageCount: release.packageCount,
      publicationAuthorized: release.publicationAuthorized,
      status: release.status
    },
    schemaVersion: 1,
    sections: SECTION_IDS.map((id) => ({
      id,
      pageIds: pages
        .filter((page) => page.section.toLowerCase() === id)
        .map((page) => page.id)
    }))
  }

  return {
    contentIndex,
    releaseHistory: historyMarkdown,
    llms: serializeLlms({ contentIndex }),
    websiteLlms: serializeLlms({ contentIndex, website: true })
  }
}

export function publicPages(root, content, release) {
  return publicationPages({
    content,
    release,

    readMarkdown: (file) => readSource(root, 'docs/public/' + file)
  })
}

export const serializedPages = (pages) => ({
  ...pages,
  contentIndex: serializeJson(pages.contentIndex)
})

export async function checkPages({ repositoryRoot }) {
  const { inputs, content } = await publicContentSources({ repositoryRoot })
  const pages = publicPages(repositoryRoot, content, inputs.release)
  const serialized = serializedPages(pages)

  for (const [key, file] of Object.entries(PAGE_PATHS)) {
    checkArtifact(
      file,
      fs.readFileSync(path.join(repositoryRoot, file), 'utf8'),
      serialized[key]
    )
  }

  return pages
}
