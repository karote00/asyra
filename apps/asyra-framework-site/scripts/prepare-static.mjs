import console from 'node:console'
import assert from 'node:assert/strict'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { blogArticles, blogEntry, blogFeed } from '../lib/blog-entry.mjs'
import {
  blogDocumentHeaders,
  siteSecurityHeaders
} from '../lib/site-security-headers.mjs'
import { isIndexingAuthorized } from '../lib/site-origin.ts'
import { exportBlog } from './export-blog.mjs'

const siteRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const outputRoot = path.join(siteRoot, 'out')
const headers = siteSecurityHeaders({ ...process.env, NODE_ENV: 'production' })

await exportBlog(siteRoot, outputRoot)

await writeFile(
  path.join(outputRoot, '_redirects'),
  `/blog ${blogEntry} 302\n/blog/ ${blogEntry} 302\n`
)

await writeFile(
  path.join(outputRoot, '_headers'),
  [
    '/*',
    ...headers.map(({ key, value }) => `  ${key}: ${value}`),
    ...blogDocumentHeaders().flatMap(({ source, headers: overrides }) => [
      source,
      '  ! Content-Security-Policy',
      ...overrides.map(({ key, value }) => `  ${key}: ${value}`),
      '  Cache-Control: public, max-age=0, must-revalidate, no-transform'
    ]),
    ...[
      ...blogArticles.map(({ route }) => [route + '.md', 'text/markdown']),
      [blogFeed, 'application/rss+xml']
    ].flatMap(([route, type]) => [
      route,
      '  Content-Type: ' + type + '; charset=utf-8',
      '  Cache-Control: public, max-age=0, must-revalidate, no-transform',
      ...(isIndexingAuthorized() ? [] : ['  X-Robots-Tag: noindex, nofollow'])
    ]),
    ...['/docs', '/docs/*'].flatMap((route) => [
      route,
      '  Cache-Control: public, max-age=0, must-revalidate, no-transform'
    ]),
    '/_next/static/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    ''
  ].join('\n')
)

// A real 404 disables Pages' default SPA catch-all for missing documents.
assert.ok(
  (await readFile(path.join(outputRoot, '404.html'), 'utf8')).includes(
    'Nothing is built here.'
  )
)
const files = await readdir(outputRoot, {
  recursive: true,
  withFileTypes: true
})
const assets = files.filter((entry) => entry.isFile())

assert.ok(
  assets.length <= 1000,
  'Pages dashboard upload supports at most 1,000 files'
)
for (const entry of assets) {
  assert.ok(
    !entry.name.startsWith('.env'),
    'environment files must never be published'
  )
  assert.notEqual(
    entry.name,
    '_worker.js',
    'this deployment must remain entirely static'
  )
  assert.ok(
    (await stat(path.join(entry.parentPath, entry.name))).size <=
      25 * 1024 * 1024
  )
}

console.log(`Static deployment ready: ${assets.length} assets in ${outputRoot}`)
