import assert from 'node:assert/strict'
import { URL } from 'node:url'

// Render the article's reading surface only. Never serialize the editor, its
// runtime or its embedded project data into the text edition.
function inline(node, url) {
  if (node.nodeType === node.TEXT_NODE) {
    return node.textContent.replace(/\s+/gu, ' ').replace(/[\\`*[\]]/gu, '\\$&')
  }

  if (
    node.nodeType !== node.ELEMENT_NODE ||
    node.matches('svg, wbr, button, [aria-hidden="true"]')
  ) {
    return ''
  }

  if (node.matches('code, kbd')) {
    const fence = ticks(node.textContent)

    return `${fence}${node.textContent}${fence}`
  }

  const text = [...node.childNodes].map((child) => inline(child, url)).join('')

  switch (node.localName) {
    case 'a': {
      const target = new URL(node.getAttribute('href'), url)

      assert.ok(
        ['https:', 'http:'].includes(target.protocol),
        'Unsupported article link'
      )
      if (target.origin !== new URL(url).origin) {
        const link = node.ownerDocument.createElement('a')

        link.href = target.href
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        link.textContent = node.textContent.trim()

        return link.outerHTML
      }

      const href = target.href.replaceAll('(', '%28').replaceAll(')', '%29')

      return `[${text.trim()}](${href})`
    }

    case 'strong':
      return `**${text}**`
    case 'em':
      return `*${text}*`
    case 'br':
      return '  \n'
    default:
      return text
  }
}

function ticks(text, minimum = 1) {
  const lengths = Array.from(
    text.matchAll(/`+/gu),
    (match) => match[0].length + 1
  )

  return '`'.repeat(Math.max(minimum, ...lengths))
}

function block(node, url) {
  const children = [...node.children]

  if (node.matches('section, .copy, .code')) {
    return children
      .map((child) => block(child, url))
      .filter(Boolean)
      .join('\n\n')
  }

  if (
    node.matches('.downloads, .source-links, .comparison, #packages, .code-top')
  ) {
    return children.map((child) => block(child, url)).join('\n\n')
  }

  if (node.matches('.comparison > div')) {
    return children.map((child) => inline(child, url)).join(' - ')
  }

  if (node.matches('pre')) {
    const code = node.textContent
    const fence = ticks(code, 3)

    return `${fence}\n${code}\n${fence}`
  }

  if (node.matches('ul, ol')) {
    return children
      .map((item, index) => {
        const marker = node.localName === 'ul' ? '-' : `${index + 1}.`

        return `${marker} ${inline(item, url).trim()}`
      })
      .join('\n')
  }

  if (node.matches('hr')) {
    return '---'
  }

  const text = inline(node, url).trim()

  if (node.matches('h2, h3, h4, h5, h6')) {
    return `${'#'.repeat(Number(node.localName[1]))} ${text}`
  }

  if (node.matches('blockquote')) {
    return `> ${text}`
  }

  return text
}

export function blogMarkdown(article, { title, author, url }) {
  const copy = article.querySelector('.copy')

  assert.ok(copy?.querySelector('p'), `Missing article text for ${url}`)
  const sections = article.querySelectorAll(
    '.story-head .deck, :scope > .source-links, .copy'
  )

  return (
    [
      `# ${title}`,
      `By ${author} - [Original article](${url})`,
      ...Array.from(sections, (section) => block(section, url))
    ].join('\n\n') + '\n'
  )
}
