import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import yaml from 'js-yaml'

const citation = yaml.load(readFileSync('CITATION.cff', 'utf8'))
const author = citation.authors[0]
const name = `${author['given-names']} ${author['family-names']}`
const repository = citation['repository-code']
const licenseUrl = 'https://creativecommons.org/licenses/by/4.0/'

test('the citation identifies the software separately from the documentation grant', () => {
  assert.equal(citation['cff-version'], '1.2.0')
  assert.equal(citation.type, 'software')
  assert.equal(citation.title, 'Asyra Framework')
  assert.equal(name, 'Asa Tsai')
  assert.equal(repository, 'https://github.com/karote00/asyra')
  assert.equal(citation.url, 'https://asyra.dev')
  assert.equal(citation.license, 'MIT')
  assert.ok(readFileSync('LICENSE', 'utf8').includes(name))
  assert.match(citation.message, /docs\/LICENSE\.md/)
  const notice = readFileSync('docs/LICENSE.md', 'utf8')

  assert.ok(notice.includes(licenseUrl))
  assert.ok(notice.includes(name))
  assert.match(notice, /docs\/ai\//)
  assert.match(notice, /docs\/public\//)
  assert.match(notice, /\[MIT License\]\(\.\.\/LICENSE\)/)
})

function checkCredit(source) {
  for (const value of [
    name,
    citation.title,
    `${repository}/blob/main/CITATION.cff`,
    `${repository}/blob/main/docs/LICENSE.md`,
    citation.license,
    'CC BY 4.0',
    licenseUrl
  ]) {
    assert.ok(source.includes(value), `Missing attribution detail: ${value}`)
  }
}

test('both discovery files give usable citation and license links', () => {
  checkCredit(readFileSync('docs/public/llms.txt', 'utf8'))
  checkCredit(readFileSync('apps/asyra-framework-site/public/llms.txt', 'utf8'))
})

test('the standalone Skill gives usable citation and license links', () => {
  checkCredit(
    readFileSync('plugins/asyra-skill/skills/asyra-skill/SKILL.md', 'utf8')
  )
})
