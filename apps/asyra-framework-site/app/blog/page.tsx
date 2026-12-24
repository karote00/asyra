import type { Metadata } from 'next'
import { SiteFrame } from '@/components/site-frame'
import styles from './blog.module.css'

export const metadata: Metadata = {
  alternates: { canonical: '/blog' },
  title: 'Asyra Blog',
  description:
    'Try interactive examples of selection, dragging, shortcuts and the Asyra Feature System.'
}

const articles = [
  {
    href: '/blog/How-Much-Asyra.html',
    title: 'How much Asyra do you need?',
    description:
      'Try the same three shapes in four working examples, from selected IDs through Core and Preset to an embedded Asyra Design workspace.'
  },
  {
    href: '/blog/Q031.html',
    title: 'Who gets the drag?',
    description:
      'Two features listen for the same drag. Try the gap between two selected objects, then start just outside the box. An interactive guide to Asyra’s public Feature System.'
  },
  {
    href: '/blog/Move-in-Parallel.html',
    title:
      'Why should I wait for you to finish your feature before I can start mine?',
    description:
      'Test Move with sample IDs before registering Select. Then add Select and run the same checks using the Asyra Feature System.'
  },
  {
    href: '/blog/Input-Bindings.html',
    title: 'Can I change Undo halfway through an edit?',
    description:
      'Move two shapes. Change the shortcut for Undo. Can the new key undo the move you made with the old settings?'
  }
]

export default function BlogPage() {
  return (
    <SiteFrame>
      <div className={styles.index}>
        <h1>Asyra Blog</h1>
        {articles.map(({ href, title, description }) => (
          <article key={href}>
            <h2>
              <a href={href}>{title}</a>
            </h2>
            <p>{description}</p>
          </article>
        ))}
      </div>
    </SiteFrame>
  )
}
