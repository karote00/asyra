import type { MetadataRoute } from 'next'
import { blogArticles } from '@/lib/blog-entry.mjs'
import type { VerifiedPublicContent } from '@/lib/content'
import { loadVerifiedPublicContent } from '@/lib/content.mjs'
import { resolveSiteOrigin } from '@/lib/site-origin'

const loadContent = async (): Promise<VerifiedPublicContent> =>
  loadVerifiedPublicContent()

export const dynamic = 'force-static'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = resolveSiteOrigin()
  const { pages } = await loadContent()
  const routes = [
    '/',
    '/atlas',
    '/engineering/ci',
    '/asyra-design',
    '/releases',
    '/roadmap',
    ...blogArticles.map(({ route }) => route),
    ...pages.map(({ href }) => href)
  ]

  return [...new Set(routes)].map((route) => {
    let priority = 0.7

    if (route === '/') {
      priority = 1
    }

    if (route === '/docs') {
      priority = 0.9
    }

    return {
      url: new URL(route, origin).href,
      changeFrequency: route === '/' ? 'monthly' : 'weekly',
      priority
    }
  })
}
