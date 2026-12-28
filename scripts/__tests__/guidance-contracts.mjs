// A bounded drift check for maintained English instructions. Actual choices
// are assessed separately by the repository-owned evaluation scenarios.
export function visibleText(source) {
  let fence
  const visible = []

  for (const line of source
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '\n')
    .split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)

    if (fence) {
      if (marker?.[1].startsWith(fence) && !marker[2].trim()) {
        fence = undefined
      }
    } else if (marker) {
      fence = marker[1]
    } else if (!/^(?: {4}|\t)/.test(line)) {
      visible.push(line)
    }
  }

  return visible.join('\n')
}

const rules = {
  visual: {
    subject: [/visual.review/i, /\be2e\b/i, /\bcases?\b/i],
    obligation: [
      /\b(?:run|execute)\b/i,
      /\b(?:all|every)\b/i,
      /\bmaintained\b/i,
      /\baffect(?:s|ed)?\b/i
    ]
  },
  agreement: {
    subject: [/\bfeature docs?\b/i, /\brequirements?\b/i, /\bapi surfaces?\b/i],
    obligation: [/\balign\b|\bconsistent\b|\bagree\b/i]
  },
  publicSource: {
    subject: [/\bsource map test\b/i],
    obligation: [
      /\b(?:run|execute)\b/i,
      /\baffected\b/i,
      /\bbefore `?yarn validate:routing\b/i
    ]
  },
  ready: {
    subject: [/\bprs?\b|pull requests?/i, /ready for review/i],
    obligation: [
      /\bauthorized\b/i,
      /\bopen\b/i,
      /unless .*user .*requests? .*draft/i
    ]
  },
  writes: {
    subject: [/\binvalid values?\b/i, /\bwrit|\breject|\baccept/i],
    obligation: [
      /\breject\b/i,
      /\b(?:without |before (?:any )?)writ(?:e|es|ing)\b/i
    ]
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

// Only navigable prose links count as routes in maintained guides.
export function routeTargets(source) {
  const prose = visibleText(source).replace(
    /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g,
    ' '
  )

  return new Set(
    [...prose.matchAll(/(?<![!\\])\[([^\]\n]+)\]\(([^\s)]+)\)/g)]
      .filter(([, label]) => label.trim())
      .map(([, , target]) => target)
  )
}

export function hasSection(source, anchor) {
  const headings = visibleText(source).matchAll(/^#{1,6}[ \t]+(.+)$/gm)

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
