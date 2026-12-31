import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'
import manifest from '../../docs/public/content-manifest.json' with { type: 'json' }
import { publicPageHref } from '../../scripts/docs/public-page-href.mjs'
import { blogArticles, blogEntry } from './lib/blog-entry.mjs'
import {
  blogDocumentHeaders,
  siteSecurityHeaders
} from './lib/site-security-headers.mjs'

const appRoot = path.dirname(fileURLToPath(import.meta.url))

if (process.env.SITE_OUTPUT === 'export' && !process.env.NEXT_PUBLIC_SITE_URL) {
  throw new Error('Static export requires NEXT_PUBLIC_SITE_URL')
}

const nextConfig: NextConfig = {
  devIndicators: false,
  distDir: process.env.SITE_OUTPUT === 'export' ? 'out' : 'dist',
  poweredByHeader: false,
  reactStrictMode: true,
  // Preserve directory links in Next navigation as well as on Cloudflare Pages.
  skipTrailingSlashRedirect: true,
  typedRoutes: true,
  ...(process.env.SITE_OUTPUT === 'export'
    ? { output: 'export' as const }
    : {
        async redirects() {
          return [{ source: '/blog', destination: blogEntry, permanent: false }]
        },

        async rewrites() {
          const directories = manifest.pages
            .map(({ id }) => publicPageHref(id))
            .filter((href) => href.endsWith('/'))

          return [
            ...directories.map((source) => ({
              source,
              destination: source + 'index'
            })),
            ...blogArticles.map(({ route }) => ({
              source: route,
              destination: route + '.html'
            }))
          ]
        },

        async headers() {
          return [
            { source: '/(.*)', headers: siteSecurityHeaders() },
            ...blogDocumentHeaders()
          ]
        }
      }),
  turbopack: {
    root: path.resolve(appRoot, '../..')
  }
}

export default nextConfig
