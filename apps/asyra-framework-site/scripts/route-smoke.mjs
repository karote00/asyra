/* global URL, fetch */

import assert from 'node:assert/strict'
import process from 'node:process'
import { loadVerifiedPublicContent } from '../lib/content.mjs'
import { blogArticles } from '../lib/blog-entry.mjs'

const baseUrl = process.env.SITE_URL ?? 'http://127.0.0.1:3020'

const { pages } = await loadVerifiedPublicContent()
const publicRoutes = new Set([
  '/',
  '/atlas',
  '/engineering/ci',
  '/asyra-design',
  '/releases',
  '/roadmap',
  ...blogArticles.map(({ route }) => route),
  ...pages.map(({ href }) => href)
])
const discovery = ['/robots.txt', '/sitemap.xml', '/llms.txt']

for (const route of [...publicRoutes, ...discovery]) {
  const response = await fetch(new URL(route, baseUrl), { redirect: 'manual' })

  assert.equal(response.status, 200, route)
  const body = await response.text()

  assert.ok(body.length > 0, `${route} returned an empty surface`)
  if (route !== '/robots.txt') {
    assert.ok(body.length > 80, `${route} returned an incomplete surface`)
  }
}

const llmsResponse = await fetch(new URL('/llms.txt', baseUrl))
const llms = await llmsResponse.text()

assert.match(llms, /^# Asyra Framework/m)
assert.match(llms, /Public, source-mapped documentation/)
assert.doesNotMatch(llms, /docs\/ai\//)

const homeResponse = await fetch(new URL('/', baseUrl))
const home = await homeResponse.text()
const homeText = home.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

for (const copy of [
  'An idea worth building.',
  'Change the rule. Keep the work.',
  'Choose your starting point.'
]) {
  assert.match(
    homeText,
    new RegExp(copy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  )
}

assert.doesNotMatch(homeText, /2025|2026|MIT License|Open source/i)
assert.doesNotMatch(home, /2025|Open source|Asyra Systems?|Inc\.|Company/i)

for (const [route, copy] of [
  ...blogArticles.map(({ route, title }) => [route, title]),
  ['/atlas', 'Don’t take the architecture on faith. Run it.'],
  ['/engineering/ci', 'CI Atlas'],
  ['/docs', 'Asyra Framework'],
  ['/asyra-design', 'A complete design tool. Built with Asyra.'],
  ['/releases', 'Know exactly what your product composes.'],
  ['/roadmap', 'Build from today’s contracts. See tomorrow clearly.']
]) {
  const response = await fetch(new URL(route, baseUrl))
  const text = (await response.text())
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')

  assert.match(text, new RegExp(copy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
}

const missingResponse = await fetch(
  new URL('/this-route-does-not-exist', baseUrl)
)

assert.equal(missingResponse.status, 404)
assert.match(await missingResponse.text(), /Nothing is built here\./)

const robotsResponse = await fetch(new URL('/robots.txt', baseUrl))

assert.match(await robotsResponse.text(), /(?:Allow|Disallow): \/$/m)

const sitemapResponse = await fetch(new URL('/sitemap.xml', baseUrl))
const sitemap = await sitemapResponse.text()

const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
  (match) => new URL(match[1]).pathname
)

assert.equal((sitemap.match(/<url>/g) ?? []).length, publicRoutes.size)
assert.deepEqual(listed.sort(), [...publicRoutes].sort())

process.stdout.write(
  `Website route smoke passed with ${publicRoutes.size} public pages and ${discovery.length} discovery surfaces\n`
)
