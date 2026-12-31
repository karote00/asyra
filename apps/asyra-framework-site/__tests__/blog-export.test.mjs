import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import {
  blogIndex,
  blogRss,
  discoveryTags,
  readBlogPost
} from '../scripts/blog-discovery.mjs'

const entry = {
  route: '/blog/Next',
  title: 'Move & Select',
  artwork: 'bridge',
  alt: 'A bridge'
}
const source = `<title>Move &amp; Select - Asyra Blog</title>
<meta name="description" content="A &amp; B &quot;example&quot; &lt;/script&gt;">
<article><header class="story-head">
<span class="by">By <strong>Ada &amp; Sam</strong></span>
<h1>Move &amp; <em>Select</em></h1><p class="deck">Introduction</p></header>
<div class="interactive"><button>Run code</button></div>
<div class="copy"><section><h2>Try it</h2>
<p>Read <a href="Next.zip">the project</a>.</p>
<pre><code>const x = 1 &lt; 3\n  draw(x)</code></pre></section></div>
</article><script>unrelated()</script>`

test('one parse supplies a new article to every format and a later export uses fresh content and origin', (t) => {
  const parse = t.mock.method(JSDOM, 'fragment')
  const origin = 'https://preview.example'
  const post = readBlogPost(source, entry, origin)
  const tags = discoveryTags(post)
  const rss = blogRss(origin, [post])
  const llms = blogIndex('# Docs\n', [post])

  assert.equal(parse.mock.callCount(), 1)
  assert.ok(!parse.mock.calls[0].arguments[0].includes('unrelated()'))
  assert.match(post.markdown, /Introduction\n\n## Try it/)
  assert.ok(
    post.markdown.includes(
      '[the project](https://preview.example/blog/Next.zip)'
    )
  )
  assert.ok(post.markdown.includes('const x = 1 < 3\n  draw(x)'))
  assert.doesNotMatch(post.markdown, /Run code|unrelated/)
  assert.equal(tags.match(/<\/script>/gu).length, 1)
  const head = new JSDOM(tags).window.document
  const schema = JSON.parse(head.querySelector('script').textContent)
  const feed = new JSDOM(rss, { contentType: 'application/xml' }).window
    .document
  const description = 'A & B "example" </script>'

  assert.equal(schema.description, description)
  assert.equal(
    head.querySelector('meta[property="og:description"]').content,
    description
  )
  assert.equal(feed.querySelector('item description').textContent, description)
  assert.equal(feed.querySelector('item title').textContent, entry.title)
  assert.equal(
    feed.querySelector('item guid').textContent,
    origin + entry.route
  )
  assert.equal(schema.author.name, 'Ada & Sam')
  assert.ok(
    llms.includes(`[Move & Select](${origin}/blog/Next.md): ${description}`)
  )
  const updated = readBlogPost(
    source.replace('Introduction', 'Revised'),
    entry,
    'https://other.example'
  )

  assert.match(updated.markdown, /Revised/)
  assert.doesNotMatch(updated.markdown, /Introduction|preview\.example/)
  assert.equal(parse.mock.callCount(), 2)
})

test('incomplete article metadata, missing prose and unsafe links stop export', () => {
  for (const [part, replacement] of [
    ['name="description"', 'name="other"'],
    ['class="by"', 'class="missing"'],
    ['class="copy"', 'class="missing"'],
    ['Next.zip', 'javascript:alert(1)']
  ]) {
    assert.throws(
      () =>
        readBlogPost(
          source.replace(part, replacement),
          entry,
          'https://preview.example'
        ),
      /Missing|Unsupported/
    )
  }
})
