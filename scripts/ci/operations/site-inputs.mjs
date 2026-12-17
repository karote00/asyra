// Next compiles the rendered application as part of its build. Leave
// non-application scripts and test files to the standalone compiler.
export function siteInputs({ dir, inputs, external, read, project }) {
  const roots = project.roots.filter((f) => inputs.has(f))

  if (!roots.length || project.emit) {
    throw new Error('Invalid site compiler roots')
  }

  const plugins = read(dir + '/postcss.config.mjs')

  if (
    !/^export\s+default\s*\{\s*plugins:\s*\{\s*['"]@tailwindcss\/postcss['"]:\s*\{\s*\}\s*\}\s*\}\s*$/u.test(
      plugins
    )
  ) {
    throw new Error('Unknown site stylesheet compiler')
  }

  for (const pkg of ['@tailwindcss/postcss', 'typescript']) {
    external.add(pkg)
  }

  const content = 'docs/public/generated/content-index.json'

  if (!inputs.has(content)) {
    throw new Error('Missing site content index')
  }

  const { pages } = JSON.parse(read(content))
  const routes = [
    '/_global-error',
    '/_not-found',
    '/robots.txt',
    '/sitemap.xml',
    '/icon.svg'
  ]

  for (const file of inputs) {
    if (
      !file.startsWith(dir + '/app/') ||
      !file.endsWith('/page.tsx') ||
      file.includes('[')
    ) {
      continue
    }

    routes.push(file.slice((dir + '/app').length, -'/page.tsx'.length) || '/')
  }

  for (const { id } of pages) {
    if (id !== 'overview') {
      routes.push('/docs/' + id)
    }
  }

  if (
    !pages.length ||
    !routes.includes('/') ||
    new Set(routes).size !== routes.length
  ) {
    throw new Error('Incomplete site route inventory')
  }

  return { roots, routes: routes.sort() }
}
