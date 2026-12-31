import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { blogArticles, blogFeed } from '../lib/blog-entry.mjs'
import { blogConnectPolicy } from '../lib/site-security-headers.mjs'
import { resolveSiteOrigin } from '../lib/site-origin.ts'

import {
  blogIndex,
  blogRss,
  discoveryTags,
  readBlogPost
} from './blog-discovery.mjs'

const checksum = (data) => createHash('sha256').update(data).digest('hex')

function articleMetadata(html, { route, playground }, post) {
  const end = html.indexOf('</head>')

  assert.ok(end > 0, `Missing document head for ${route}`)
  let head = html.slice(0, end)

  if (playground) {
    // Change only the host document. The preview has its own blob-only policy.
    assert.ok(
      head.includes('connect-src blob:;'),
      `Missing article policy for ${route}`
    )
    head = head.replace('connect-src blob:;', blogConnectPolicy + ';')
  }

  // Keep discovery tags ahead of the embedded styles and Playground scripts.
  return (
    head
      .replace(/<link rel="canonical" href="[^"]+">\n?/u, '')
      .replace(/<meta name="description" content="[^"]*">\n?/u, '')
      .replace(/<title>[^<]+<\/title>/u, () => discoveryTags(post)) +
    html.slice(end)
  )
}

/* global document, fetch */
// Inline this loader in the host page. Keep the payload non-executable.
function loadPlayground(url, integrity, start) {
  const data = document.getElementById('playground-data')
  const controls = document.querySelectorAll('.pg-actions, .choices')
  const waiting = document.querySelector('.pg .waiting')
  const message = waiting.textContent

  waiting.setAttribute('role', 'status')
  for (const control of controls) {
    control.inert = true
  }

  async function load(cache) {
    waiting.textContent = message

    try {
      const response = await fetch(url, {
        cache,
        integrity,
        mode: 'same-origin',
        credentials: 'omit',
        redirect: 'error'
      })

      if (!response.ok) {
        throw new Error('Playground data unavailable')
      }

      data.textContent = await response.text()
    } catch {
      const retry = document.createElement('button')

      retry.type = 'button'
      retry.textContent = 'Retry Playground'
      retry.onclick = () => load('reload')
      waiting.replaceChildren('Could not load the example.', retry)

      return
    }

    for (const control of controls) {
      control.inert = false
    }

    start()
  }

  return load('default')
}

function splitPlayground(html, route) {
  const marker = '<script type="application/json" id="playground-data">'
  const boundary = '</script><script>'
  const offset = html.indexOf(marker)
  const start = offset + marker.length
  const end = html.indexOf(boundary, start)
  const close = html.indexOf('</script>', end + boundary.length)

  assert.ok(
    offset >= 0 && end > start && close > end,
    `Missing Playground for ${route}`
  )
  const data = html.slice(start, end)
  const hash = checksum(data)
  const file = `playground-${hash}.json`
  const integrity = 'sha256-' + Buffer.from(hash, 'hex').toString('base64')
  const script = html.slice(end + boundary.length, close)

  return {
    data,
    file,
    hash,
    html:
      html.slice(0, start) +
      boundary +
      `(${loadPlayground})("/blog/${file}", "${integrity}", () => {\n${script}\n})` +
      html.slice(close)
  }
}

export async function exportBlog(siteRoot, outputRoot) {
  const source = path.join(siteRoot, 'public')
  const manifestPath = 'blog/Asyra-Examples-v18.json'
  const manifest = JSON.parse(
    await readFile(path.join(source, manifestPath), 'utf8')
  )
  const origin = resolveSiteOrigin()

  const posts = []

  // Verify the source release before deriving each document and its data.
  for (const article of blogArticles) {
    const file = article.route + '.html'
    const name = path.basename(file)
    const original = await readFile(path.join(source, file))

    assert.equal(checksum(original), manifest.checksums[name], name)
    const document = original.toString('utf8')
    const { markdown, ...post } = readBlogPost(document, article, origin)
    let html = articleMetadata(document, article, post)

    posts.push(post)
    await writeFile(path.join(outputRoot, article.route + '.md'), markdown)
    manifest.checksums[path.basename(article.route) + '.md'] =
      checksum(markdown)

    if (article.playground) {
      const payload = splitPlayground(html, article.route)

      await writeFile(path.join(outputRoot, 'blog', payload.file), payload.data)
      manifest.checksums[payload.file] = payload.hash
      html = payload.html
    }

    await writeFile(path.join(outputRoot, file), html)
    manifest.checksums[name] = checksum(html)
  }

  assert.equal(
    new Set(posts.map((post) => post.description)).size,
    posts.length,
    'Each blog article needs a distinct description'
  )
  const feed = blogRss(origin, posts)
  const docs = await readFile(path.join(source, 'llms.txt'), 'utf8')

  await writeFile(path.join(outputRoot, 'llms.txt'), blogIndex(docs, posts))
  await writeFile(path.join(outputRoot, blogFeed), feed)
  manifest.checksums[path.basename(blogFeed)] = checksum(feed)

  await writeFile(
    path.join(outputRoot, manifestPath),
    JSON.stringify(manifest, null, 2) + '\n'
  )
}
