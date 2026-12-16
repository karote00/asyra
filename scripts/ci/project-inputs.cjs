/* eslint-disable-next-line @typescript-eslint/no-require-imports -- Shared before installing tools. */
const relationshipPolicy = require('../ci-relationships.json')

function patternExpression(pattern) {
  const expression = pattern
    .split(/(\*\*|\*|\{slug\})/)
    .map((part) => {
      if (part === '**') {
        return '.*'
      }

      if (part === '*') {
        return '[^/]*'
      }

      if (part === '{slug}') {
        return '([a-z0-9]+(?:-[a-z0-9]+)*)'
      }

      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('')

  return new RegExp(`^${expression}$`)
}

const standalonePatterns =
  relationshipPolicy.standaloneInputs.map(patternExpression)

function projectInput(file) {
  return !standalonePatterns.some((pattern) => pattern.test(file))
}

module.exports = { patternExpression, projectInput }
