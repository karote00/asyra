import { posix as path } from 'node:path'

// Link validation reads the destination only when a fragment is checked.
// Treat a link to a test as a presence check, never as a test invocation.
function destinations(paths, read, fragments = false, relativeOnly = false) {
  const targets = new Set()
  const base = JSON.parse(read('package.json')).repository.url.replace(
    /^git\+|\.git$/g,
    ''
  )

  for (const file of paths) {
    for (const [, raw] of read(file).matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
      const url = raw.trim()
      const repo =
        url.startsWith(base + '/') &&
        /^\/(?:blob|tree)\/main\/([^?#]+)/.exec(url.slice(base.length))

      if (repo && !fragments && !relativeOnly) {
        targets.add(decodeURIComponent(repo[1]))
        continue
      }

      if (/^(https?:|mailto:)/i.test(url)) {
        continue
      }

      const [link, fragment] = url.split('#', 2)
      const target = link
        ? path.join(path.dirname(file), decodeURIComponent(link))
        : file

      if (!fragments || (fragment && target.endsWith('.md'))) {
        targets.add(target)
      }
    }
  }

  return [...targets]
}

export function documentationSelectors(files, read, providers) {
  const manifest = () =>
    JSON.parse(read('docs/public/content-manifest.json')).pages

  const pages = () => manifest().map((p) => 'docs/public/' + p.path)

  const packages = () =>
    [...providers.values()].filter((p) => p.manifest.startsWith('packages/'))

  const dirs = () => packages().map((p) => path.dirname(p.manifest))

  const readmes = () => [
    'README.md',
    'apps/asyra-design/README.md',
    'create-app/asyra-design/README.md',
    'create-app/asyra-design/template/README.md',
    ...dirs().map((d) => d + '/README.md')
  ]

  const api = () =>
    packages().flatMap((p) =>
      Object.values(p.entries).filter((f) => f && /\.[cm]?tsx?$/.test(f))
    )

  return {
    simulationLinks: () =>
      destinations(
        files.filter(
          (file) =>
            file === 'apps/asyra-sim/README.md' ||
            (file.startsWith('docs/ai/apps/asyra-sim/') && file.endsWith('.md'))
        ),
        read,
        false,
        true
      ),

    canonicalSources: () => manifest().flatMap((p) => p.sources),

    packageGuides: () =>
      pages().filter((p) => p.startsWith('docs/public/reference/packages/')),

    packageContracts: () => dirs().map((d) => 'docs/ai/framework/' + d + '.md'),

    documentationTargets: () => destinations(pages(), read),

    documentationHeadings: () => destinations(pages(), read, true),

    publicMarkdown: () =>
      files.filter((f) => f.startsWith('docs/public/') && f.endsWith('.md')),

    publicApi: api,

    declarationTs: () => api().map((f) => f.replace(/\.tsx$/, '.ts')),

    declarationTsx: () => api().filter((f) => f.endsWith('.tsx')),

    readmes,

    readmeTargets: () => destinations(readmes(), read),

    readmeHeadings: () => destinations(readmes(), read, true)
  }
}
