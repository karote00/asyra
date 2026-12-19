import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { URL } from 'node:url'
import yaml from 'js-yaml'
import { PAGE_PATHS } from '../public-pages.mjs'
import {
  pluginDirectory,
  skillDirectory
} from '../../developer-agent-bundle.mjs'

const read = (file) =>
  readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')

const citation = yaml.load(read('CITATION.cff'))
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
  assert.ok(read('LICENSE').includes(name))
  assert.match(citation.message, /docs\/LICENSE\.md/)
  const notice = read('docs/LICENSE.md')

  assert.ok(notice.includes(licenseUrl))
  assert.ok(notice.includes(name))
  assert.match(notice, /docs\/ai\//)
  assert.match(notice, /docs\/public\//)
  assert.match(notice, /\[MIT License\]\(\.\.\/LICENSE\)/)
})

test('repository Skills link to the software citation and documentation terms', () => {
  const index = read('docs/ai/skills/README.md')
  const entries = [
    ...index.matchAll(
      /\]\(\.\.\/\.\.\/\.\.\/(\.agents\/skills\/[^/]+\/SKILL\.md)\)/g
    )
  ]

  assert.ok(entries.length > 0)
  for (const [, file] of entries) {
    const skill = read(file)
    const metadata = yaml.load(skill.split('---')[1])

    if (metadata.license && metadata.license !== 'MIT') {
      continue
    }

    assert.ok(skill.includes(name), file)
    assert.ok(skill.includes('](../../../CITATION.cff)'), file)
    assert.ok(skill.includes('](../../../docs/LICENSE.md)'), file)
  }
})

test('both discovery files and the standalone Skill give usable citation and license links', () => {
  const skill = `${pluginDirectory}/${skillDirectory}/SKILL.md`

  for (const file of [PAGE_PATHS.llms, PAGE_PATHS.websiteLlms, skill]) {
    const source = read(file)

    for (const value of [
      name,
      citation.title,
      `${repository}/blob/main/CITATION.cff`,
      `${repository}/blob/main/docs/LICENSE.md`,
      citation.license,
      'CC BY 4.0',
      licenseUrl
    ]) {
      assert.ok(source.includes(value), `${file} is missing ${value}`)
    }
  }
})
