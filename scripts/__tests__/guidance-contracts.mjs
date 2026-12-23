// A bounded drift check for maintained English instructions. Actual choices
// are assessed separately by the repository-owned evaluation scenarios.
function visibleText(source) {
  return source
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '\n')
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1\s*$/gm, '\n')
}

const rules = {
  visual: {
    subject: [/visual.review/i, /\be2e\b/i, /\bcases?\b/i],
    obligation: [
      /\b(?:run|execute)\b/i,
      /\b(?:all|every)\b/i,
      /maintained/i,
      /affect/i
    ]
  },
  agreement: {
    subject: [/feature doc/i, /requirement/i, /api surface/i],
    obligation: [/\balign\b|\bconsistent\b|\bagree\b/i]
  },
  ready: {
    subject: [/\bprs?\b|pull requests?/i, /ready for review/i],
    obligation: [
      /authorized/i,
      /\bopen\b/i,
      /unless .*user .*requests? .*draft/i
    ]
  },
  writes: {
    subject: [/\binvalid values?\b/i, /\bwrit|\breject|\baccept/i],
    obligation: [/\breject\b/i, /without writ|before (?:any )?writ/i]
  }
}

export function supportsDecision(rule, text) {
  const { subject, obligation } = rules[rule]
  const statements = visibleText(text)
    .replace(/\s+/g, ' ')
    .split(/[.!?]/)
    .filter((line) => subject.every((pattern) => pattern.test(line)))

  return (
    statements.length > 0 &&
    statements.every(
      (line) =>
        !/\b(?:not|never|skip|omit|ignore|optional|avoid|may|don't)\b/i.test(
          line
        ) && obligation.every((pattern) => pattern.test(line))
    )
  )
}

export function hasSection(source, anchor) {
  const headings = visibleText(source).matchAll(/^#{1,6}\s+(.+)$/gm)

  return [...headings].some(
    ([, title]) =>
      title
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}_ -]/gu, '')
        .replaceAll(' ', '-') === decodeURIComponent(anchor)
  )
}

export function workspaceChecks(source) {
  return [
    ...source.matchAll(/\byarn workspace (@asyra\/[\w-]+) (?:run )?([\w:-]+)/g)
  ].map(([, workspace, script]) => [workspace, script])
}
