import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { blogEntry, blogFeed, blogPreviewSize } from '../lib/blog-entry.mjs'
import { blogMarkdown } from './blog-markdown.mjs'

const escape = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

export function readBlogPost(html, entry, origin) {
  const { route, title, artwork, alt } = entry
  const end = html.indexOf('</article>')

  assert.ok(end > 0, `Missing article for ${route}`)
  // Parse the verified prose once. The large Playground payload follows it.
  const document = JSDOM.fragment(html.slice(0, end + '</article>'.length))
  const article = document.querySelector('article')
  const author = article?.querySelector('.by strong')?.textContent.trim()
  const description = (
    entry.description ??
    document.querySelector('meta[name="description"]')?.content
  )?.trim()

  assert.ok(
    document.querySelector('title')?.textContent.trim(),
    `Missing title for ${route}`
  )
  assert.equal(article?.querySelector('h1')?.textContent.trim(), title, route)
  assert.ok(author && description, `Missing author or description for ${route}`)
  const post = {
    title,
    author,
    description,
    alt,
    url: origin + route,
    image: `${origin}/illustrations/blog/${artwork}.jpg`,
    feed: origin + blogFeed
  }

  return { ...post, markdown: blogMarkdown(article, post) }
}

export function discoveryTags({
  title,
  author,
  url,
  description,
  image,
  alt,
  feed
}) {
  const cardTitle = `${title} - Asyra Blog`
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: title,
    description,
    author: { '@type': 'Person', name: author },
    url,
    mainEntityOfPage: url,
    image,
    inLanguage: 'en'
  }
  const tags = {
    description,
    'og:type': 'article',
    'og:site_name': 'Asyra',
    'og:url': url,
    'og:title': cardTitle,
    'og:description': description,
    'og:image': image,
    'og:image:type': 'image/jpeg',
    'og:image:width': blogPreviewSize.width,
    'og:image:height': blogPreviewSize.height,
    'og:image:alt': alt,
    'twitter:card': 'summary_large_image',
    'twitter:title': cardTitle,
    'twitter:description': description,
    'twitter:image': image,
    'twitter:image:alt': alt
  }

  return [
    `<title>${escape(cardTitle)}</title>`,
    `<link rel="canonical" href="${escape(url)}">`,
    `<link rel="alternate" type="text/markdown" href="${escape(url)}.md">`,
    `<link rel="alternate" type="application/rss+xml" title="Asyra Blog" href="${escape(feed)}">`,
    ...Object.entries(tags).map(([key, value]) => {
      const attribute = key.startsWith('og:') ? 'property' : 'name'

      return `<meta ${attribute}="${key}" content="${escape(value)}">`
    }),
    `<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>`
  ].join('\n')
}

export function blogIndex(docs, posts) {
  const entries = posts.map(
    ({ title, url, description }) =>
      `- [${title}](${url}.md): ${description} [HTML](${url})`
  )

  return [
    docs.trimEnd(),
    '',
    '## Blog',
    '',
    ...entries,
    '',
    `[Asyra Blog RSS](${posts[0].feed})`,
    ''
  ].join('\n')
}

export function blogRss(origin, posts) {
  const items = posts.toReversed().map(
    ({ title, url, description, author }) => `  <item>
    <title>${escape(title)}</title>
    <link>${escape(url)}</link>
    <guid isPermaLink="true">${escape(url)}</guid>
    <description>${escape(description)}</description>
    <dc:creator>${escape(author)}</dc:creator>
  </item>`
  )

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel>
  <title>Asyra Blog</title>
  <link>${escape(origin + blogEntry)}</link>
  <atom:link href="${escape(origin + blogFeed)}" rel="self" type="application/rss+xml"/>
  <description>Essays and interactive examples from the Asyra Blog.</description>
  <language>en</language>
${items.join('\n')}
</channel>
</rss>
`
}
