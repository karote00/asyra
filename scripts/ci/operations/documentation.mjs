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
      // Presence probes use the same repository key for "dir/" and "dir".
      const target = link
        ? path
            .join(path.dirname(file), decodeURIComponent(link))
            .replace(/\/$/, '')
        : file

      if (!fragments || (fragment && target.endsWith('.md'))) {
        targets.add(target)
      }
    }
  }

  return [...targets]
}

export function documentationSelectors(files, read, providers, prefetch) {
  function links(paths, fragments = false, relativeOnly = false) {
    prefetch?.(paths)

    return destinations(paths, read, fragments, relativeOnly)
  }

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

  const entryGuides = [
    'docs/ai/framework/GETTING_STARTED.md',
    'docs/ai/framework/README.md',
    'docs/ai/framework/WORKFLOW.md',
    'docs/ai/framework/rules/bounded-task-scope-and-closure.md',
    'docs/ai/framework/rules/task-iteration-replan.md',
    'docs/ai/framework/rules/no-unrequested-compatibility.md',
    'docs/ai/framework/packages/feature-system.md',
    'docs/ai/framework/REQUEST_ROUTING.md',
    'docs/ai/apps/asyra-fieldscope/WORKFLOW.md',
    'docs/ai/framework/rules/data-flow-and-transactions.md'
  ]

  return {
    guidanceHeadings: () =>
      links(
        [
          'AGENTS.md',
          ...entryGuides,
          'docs/ai/skills/README.md',
          'docs/ai/tools/agent-evals/README.md',
          ...files.filter((name) =>
            /^docs\/ai\/workflows\/[^/]+\.md$/.test(name)
          )
        ],
        true,
        true
      ),

    guidanceTargets: () => {
      const pages = [
        'AGENTS.md',
        ...entryGuides,
        'docs/ai/skills/README.md',
        'docs/ai/apps/README.md',
        'docs/ai/tools/agent-evals/README.md',
        ...files.filter((name) => /^docs\/ai\/workflows\/[^/]+\.md$/.test(name))
      ]
      const skills = files.filter((name) =>
        /^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(name)
      )
      const targets = links(pages, false, true)

      prefetch?.(skills)
      for (const file of skills) {
        for (const [, target] of read(file).matchAll(
          /`((?:docs|scripts)\/[\w./-]+\.(?:md|mjs|sh))`/g
        )) {
          targets.push(target)
        }
      }

      return targets
    },

    simulationLinks: () =>
      links(
        files.filter(
          (file) =>
            file === 'apps/asyra-sim/README.md' ||
            (file.startsWith('docs/ai/apps/asyra-sim/') && file.endsWith('.md'))
        ),
        false,
        true
      ),

    canonicalSources: () => manifest().flatMap((p) => p.sources),

    packageGuides: () =>
      pages().filter((p) => p.startsWith('docs/public/reference/packages/')),

    packageContracts: () => dirs().map((d) => 'docs/ai/framework/' + d + '.md'),

    documentationTargets: () => links(pages()),

    documentationHeadings: () => links(pages(), true),

    publicMarkdown: () =>
      files.filter((f) => f.startsWith('docs/public/') && f.endsWith('.md')),

    publicApi: api,

    declarationTs: () => api().map((f) => f.replace(/\.tsx$/, '.ts')),

    declarationTsx: () => api().filter((f) => f.endsWith('.tsx')),

    readmes,

    readmeTargets: () => links(readmes()),

    readmeHeadings: () => links(readmes(), true)
  }
}
