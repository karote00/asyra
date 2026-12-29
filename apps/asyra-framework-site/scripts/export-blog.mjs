import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { blogArticles, blogPreviewSize } from '../lib/blog-entry.mjs'
import { resolveSiteOrigin } from '../lib/site-origin.ts'

const checksum = (data) => createHash('sha256').update(data).digest('hex')

function articleMetadata(html, { route, artwork, alt }, origin) {
  const end = html.indexOf('</head>')

  assert.ok(end > 0, `Missing document head for ${route}`)
  const head = html.slice(0, end)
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

export async function exportBlog(siteRoot, outputRoot) {
  const source = path.join(siteRoot, 'public')
  const manifestPath = 'blog/Asyra-Examples-v18.json'
  const manifest = JSON.parse(
    await readFile(path.join(source, manifestPath), 'utf8')
  )
  const origin = resolveSiteOrigin()

  // Validate the original release before updating only the delivered HTML hashes.
  for (const article of blogArticles) {
    const file = article.route + '.html'
    const name = path.basename(file)
    const original = await readFile(path.join(source, file))

    assert.equal(checksum(original), manifest.checksums[name], name)
    const html = articleMetadata(original.toString('utf8'), article, origin)

    await writeFile(path.join(outputRoot, file), html)
    manifest.checksums[name] = checksum(html)
  }

  await writeFile(
    path.join(outputRoot, manifestPath),
    JSON.stringify(manifest, null, 2) + '\n'
  )
}
