import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import { blogArticles } from '../lib/blog-entry.mjs'
import { resolveSiteOrigin } from '../lib/site-origin.ts'

const root = path.resolve(import.meta.dirname, '../out')

const read = (file) => readFile(path.join(root, file), 'utf8')

export async function verifyBlogDiscovery() {
  const origin = resolveSiteOrigin()
  const llms = await read('llms.txt')
  const original = await read('../public/llms.txt')
  const feed = new JSDOM(await read('blog/rss.xml'), {
    contentType: 'application/xml'
  }).window.document
  const items = [
    ...feed.querySelectorAll('rss[version="2.0"] > channel > item')
  ]
  const headers = await read('_headers')
  const descriptions = new Set()

  assert.deepEqual(
    blogArticles.slice(0, 5).map(({ route, artwork }) => [route, artwork]),
    [
      ['/blog/Asyra', 'foundation'],
      ['/blog/How-Much-Asyra', 'toolbox'],
      ['/blog/Q031', 'letterpress'],
      ['/blog/Move-in-Parallel', 'bridge'],
      ['/blog/Input-Bindings', 'ginkgo']
    ]
  )
  assert.equal(items.length, blogArticles.length)
  assert.ok(llms.startsWith(original.trimEnd()))
  assert.equal(llms.match(/^## Blog$/gm)?.length, 1)
  assert.doesNotMatch(llms, /Three-Shapes-SDK|playground-|docs\/ai\//)
  assert.match(
    headers,
    /\/blog\/rss\.xml\n {2}Content-Type: application\/rss\+xml/
  )
  for (const { route, title } of blogArticles) {
    const url = origin + route
    const html = await read(route + '.html')
    const document = JSDOM.fragment(
      html.slice(0, html.indexOf('</article>') + 10)
    )
    const schema = document.querySelectorAll(
      'script[type="application/ld+json"]'
    )
    const description = document.querySelector(
      'meta[name="description"]'
    ).content

    assert.equal(schema.length, 1, route)
    const post = JSON.parse(schema[0].textContent)

    assert.equal(post['@context'], 'https://schema.org')
    assert.equal(post['@type'], 'BlogPosting')
    assert.equal(post.headline, title)
    assert.equal(post.description, description)
    assert.equal(post.url, url)
    assert.equal(post.mainEntityOfPage, url)
    assert.equal(
      post.image,
      document.querySelector('meta[property="og:image"]').content
    )
    const author = document
      .querySelector('article .by strong')
      .textContent.trim()

    assert.deepEqual(post.author, { '@type': 'Person', name: author })
    descriptions.add(description)
    if (route === '/blog/Asyra') {
      assert.match(description, /Asyra.*features.*app/i)
    }

    for (const [type, href] of [
      ['text/markdown', url + '.md'],
      ['application/rss+xml', origin + '/blog/rss.xml']
    ]) {
      assert.equal(
        document
          .querySelector(`link[rel="alternate"][type="${type}"]`)
          ?.getAttribute('href'),
        href
      )
    }

    const item = items.find(
      (entry) => entry.querySelector('guid').textContent === url
    )

    assert.equal(item.querySelector('link').textContent, url)
    assert.equal(item.querySelector('title').textContent, title)
    assert.equal(item.querySelector('description').textContent, description)
    assert.ok(llms.includes(`[${title}](${url}.md): ${description}`))
    assert.ok(headers.includes(`${route}.md\n  Content-Type: text/markdown`))

    const markdown = await read(route + '.md')

    assert.ok(markdown.startsWith(`# ${title}\n\nBy ${author}`))
    assert.ok(markdown.includes(url))
    assert.doesNotMatch(
      markdown,
      /<script|<style|playground-data|Opening the drawing|Retry Playground|data-project|<iframe/
    )
    for (const code of document.querySelectorAll('article .copy pre')) {
      assert.ok(markdown.includes(code.textContent), route)
    }

    const prose = markdown
      .replace(/<a [^>]*>|<\/a>/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*`\\]/g, '')
      .replace(/\s+/g, ' ')

    for (const block of document.querySelectorAll(
      'article .deck, article .copy :is(h2,p,blockquote,li)'
    )) {
      const words = block.textContent.trim().replace(/\s+/g, ' ')

      assert.ok(prose.includes(words), `${route} lost ${words}`)
    }
  }

  assert.equal(descriptions.size, blogArticles.length)
}
