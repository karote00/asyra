import path from 'node:path'
const roots = new Set([
  'apps',
  'experiments',
  'packages',
  'tools',
  'create-app',
  'scripts'
])
const extensions = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.html',
  '.mdx',
  '.json'
])
const excluded = new Set([
  'node_modules',
  '.artifacts',
  'dist',
  'coverage',
  'test-results',
  'playwright-report',
  '__tests__',
  'e2e',
  '__fixtures__'
])

// Inspect authored separators, never normalize names loaded from user data.
export function separatorLines(source) {
  const pattern = /\s(?:·|\\u00b7|\\xB7|&middot;|&#0*183;|&#x0*b7;)(?=\s|\{)/giu
  const namedLiteral =
    /\b(?:name|title|label)\s*:\s*(?:'[^'\n]* [|/–—] |"[^"\n]* [|/–—] |`[^`\n]* [|/–—] )/gu

  return [
    ...new Set(
      [...source.matchAll(pattern), ...source.matchAll(namedLiteral)].map(
        (match) =>
          source
            .slice(0, match.index + match[0].indexOf(match[0].trim()))
            .split('\n').length
      )
    )
  ]
}

export function displaySource(file) {
  const segments = file.split('/')

  return !(
    !roots.has(segments[0]) ||
    segments.some((part) => excluded.has(part)) ||
    !extensions.has(path.extname(file)) ||
    /\.(?:test|spec)\.[^.]+$/.test(file)
  )
}
