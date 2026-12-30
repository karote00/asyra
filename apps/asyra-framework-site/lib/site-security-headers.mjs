import process from 'node:process'
import { blogArticles } from './blog-entry.mjs'
import { isIndexingAuthorized } from './site-origin.ts'
import { resolveGoogleSiteServices } from './site-google-services.mjs'

export const siteSecurityHeaders = (environment = process.env) => {
  const isDevelopment = environment.NODE_ENV === 'development'

  const scriptSources = ["'self'", "'unsafe-inline'"]
  const connectSources = ["'self'"]
  const imageSources = ["'self'", 'data:']

  if (isDevelopment) {
    scriptSources.push("'unsafe-eval'")
  }

  if (resolveGoogleSiteServices(environment).measurementId) {
    scriptSources.push('https://www.googletagmanager.com')
    connectSources.push(
      'https://*.google-analytics.com',
      'https://*.analytics.google.com',
      'https://www.googletagmanager.com'
    )
    imageSources.push(
      'https://*.google-analytics.com',
      'https://www.googletagmanager.com'
    )
  }

  const contentSecurityPolicy = [
    "default-src 'self'",
    "base-uri 'self'",
    `connect-src ${connectSources.join(' ')}`,
    "font-src 'self' data:",
    "form-action 'self'",
    "frame-ancestors 'none'",
    `img-src ${imageSources.join(' ')}`,
    "object-src 'none'",
    `script-src ${scriptSources.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self' blob:"
  ].join('; ')

  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), geolocation=(), microphone=(), payment=(), usb=()'
    },
    {
      key: 'Referrer-Policy',
      value: 'strict-origin-when-cross-origin'
    },
    {
      key: 'Strict-Transport-Security',
      value: 'max-age=31536000; includeSubDomains'
    },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' }
  ]
}

// Static Pages serves extensionless paths. Next serves the original files.
// The sandboxed srcdoc inherits the parent policy. Only the two documents
// running the Pixi renderer need its runtime shader compiler.
export const blogConnectPolicy = "connect-src blob: 'self'"

export function blogDocumentHeaders(environment = process.env) {
  const documents = [
    ...blogArticles,
    {
      route: '/blog/Three-Shapes-SDK',
      playground: true,
      pixi: true,
      standalone: true
    }
  ]

  return documents.flatMap(({ route, playground, pixi, standalone }) => {
    const permissions = playground
      ? [
          standalone ? 'sandbox allow-scripts' : 'frame-src about:',
          "script-src 'unsafe-inline' blob:" + (pixi ? " 'unsafe-eval'" : ''),
          "style-src 'unsafe-inline' blob:",
          'img-src data: blob:',
          'font-src data: blob:',
          standalone ? 'connect-src blob:' : blogConnectPolicy,
          'worker-src blob:'
        ]
      : ["style-src 'unsafe-inline'", 'img-src data:']
    const policy = [
      "default-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
      ...permissions
    ].join('; ')

    const headers = [{ key: 'Content-Security-Policy', value: policy }]

    if (standalone || !isIndexingAuthorized(environment)) {
      headers.push({ key: 'X-Robots-Tag', value: 'noindex, nofollow' })
    }

    return [route, route + '.html'].map((source) => ({
      source,
      headers
    }))
  })
}
