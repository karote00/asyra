import Link from 'next/link'
import { blogEntry } from '../lib/blog-entry.mjs'

const navigation = [
  { href: '/docs', label: 'Docs' },
  { href: blogEntry, label: 'Blog' },
  { href: '/atlas', label: 'Runtime Atlas' },
  { href: '/engineering/ci', label: 'CI Atlas' },
  { href: '/asyra-design', label: 'Asyra Design' },
  { href: '/releases', label: 'Releases' },
  { href: '/roadmap', label: 'Roadmap' },
  {
    href: 'https://github.com/karote00/asyra',
    label: 'GitHub',
    newTab: true
  }
] as const

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <Link className="wordmark" href="/">
        ASYRA
      </Link>
      <nav aria-label="Footer navigation">
        {navigation.map((item) => {
          if ('newTab' in item && item.newTab) {
            return (
              <a
                data-site-cta=""
                href={item.href}
                key={item.href}
                rel="noopener noreferrer"
                target="_blank"
              >
                {item.label}
              </a>
            )
          }

          if (item.href === blogEntry) {
            return (
              <a href={item.href} key={item.href}>
                {item.label}
              </a>
            )
          }

          return (
            <Link href={item.href} key={item.href}>
              {item.label}
            </Link>
          )
        })}
      </nav>
    </footer>
  )
}
