import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { blogArticles, blogPreviewSize } from '../lib/blog-entry.mjs'
import { blogConnectPolicy } from '../lib/site-security-headers.mjs'
import { resolveSiteOrigin } from '../lib/site-origin.ts'

const checksum = (data) => createHash('sha256').update(data).digest('hex')

function articleMetadata(html, { route, artwork, alt, playground }, origin) {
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

  const title = head.match(/<title>([^<]+)<\/title>/u)?.[1]
  const description = head.match(
    /<meta name="description" content="([^"]+)">/u
  )?.[1]

  assert.ok(title && description, `Missing article metadata for ${route}`)

  const url = origin + route
  const image = `${origin}/illustrations/blog/${artwork}.jpg`
  const tags = {
    'og:type': 'article',
    'og:site_name': 'Asyra',
    'og:url': url,
    'og:title': title,
    'og:description': description,
    'og:image': image,
    'og:image:type': 'image/jpeg',
    'og:image:width': blogPreviewSize.width,
    'og:image:height': blogPreviewSize.height,
    'og:image:alt': alt,
    'twitter:card': 'summary_large_image',
    'twitter:title': title,
    'twitter:description': description,
    'twitter:image': image,
    'twitter:image:alt': alt
  }
  const metadata = [
    `<link rel="canonical" href="${url}">`,
    ...Object.entries(tags).map(([key, value]) => {
      const attribute = key.startsWith('og:') ? 'property' : 'name'
      const content = String(value).replaceAll('"', '&quot;')

      return `<meta ${attribute}="${key}" content="${content}">`
    })
  ].join('\n')

  // Keep discovery tags ahead of the embedded styles and Playground scripts.
  return (
    head
      .replace(/<link rel="canonical" href="[^"]+">\n?/u, '')
      .replace('</title>', () => `</title>\n${metadata}`) + html.slice(end)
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

  // Verify the source release before deriving each document and its data.
  for (const article of blogArticles) {
    const file = article.route + '.html'
    const name = path.basename(file)
    const original = await readFile(path.join(source, file))

    assert.equal(checksum(original), manifest.checksums[name], name)
    let html = articleMetadata(original.toString('utf8'), article, origin)

    if (article.playground) {
      const payload = splitPlayground(html, article.route)

      await writeFile(path.join(outputRoot, 'blog', payload.file), payload.data)
      manifest.checksums[payload.file] = payload.hash
      html = payload.html
    }

    await writeFile(path.join(outputRoot, file), html)
    manifest.checksums[name] = checksum(html)
  }

  await writeFile(
    path.join(outputRoot, manifestPath),
    JSON.stringify(manifest, null, 2) + '\n'
  )
}
