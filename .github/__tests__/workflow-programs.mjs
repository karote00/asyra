import { lines } from './workflow-values.mjs'

// These compound steps have distinct execution models. Keep the required
// effects and arguments explicit without evaluating workflow-provided code.
export function browserValidation(run) {
  const specs = [
    'google-services.spec.ts',
    'site-interaction-analytics.spec.ts',
    'homepage-transfer.spec.ts',
    'editorial-landing-visual.spec.ts',
    'install-command-copy.spec.ts'
  ]
  const [command, ...rest] = lines(run)
  const prefix =
    'yarn exec playwright test --config playwright.static.config.ts '

  if (rest.length || !command?.startsWith(prefix)) {
    return false
  }

  const args = command.slice(prefix.length).trim().split(/\s+/)

  return (
    args.length === specs.length && specs.every((spec) => args.includes(spec))
  )
}

export function browserShard(run) {
  const [wrapper, display, expose, ...body] = lines(run)

  return (
    /^xvfb-run -a -s '[^']+' bash -ec '$/.test(wrapper) &&
    display ===
      'BIM_DISPLAY=$(node apps/asyra-bim/scripts/playwright-display.ts)' &&
    expose === 'export BIM_DISPLAY' &&
    body.pop() === "'" &&
    body.pop() ===
      'exec node apps/asyra-bim/scripts/browser-shards.mjs run tmp/schedule/selection.json tmp/bim-browser' &&
    body.every((line) => /^echo "[\w .-]*\$BIM_DISPLAY"$/.test(line))
  )
}

// Check the quoted heredoc, the selected file's scope and the blocking
// top-level invocation. The delimiter and diagnostic prose are local choices.
export function profileSelection(run) {
  const [start, ...body] = run
    .trim()
    .split('\n')
    .filter((line) => line.trim() && !line.trim().startsWith('#'))
  const marker = /^python3\s+-\s+<<\s*(['"])(\w+)\1$/.exec(start)?.[2]

  if (!marker || body.pop() !== marker) {
    return false
  }

  const invoke = body.pop()
  const entry = 'apps/asyra-fieldscope/scripts/run-profile-groups.py'
  const args =
    "['python3', '" +
    entry +
    "', '--group', os.environ['PROFILE_GROUP'], *[arg for f in files for arg in ('--file', f)]]"

  if (
    !invoke ||
    invoke.replace(/\s*=\s*/g, '=') !==
      'subprocess.run(' + args + ', check=True)'
  ) {
    return false
  }

  const [
    imports,
    list,
    guard,
    reject,
    selected,
    branch,
    member,
    invalid,
    narrow,
    ...extra
  ] = body

  if (extra.length || !narrow) {
    return false
  }

  const indent = /^( +)if selected not in files:$/.exec(member)?.[1]

  return (
    !!indent &&
    imports === 'import json, os, subprocess' &&
    list === "files = json.loads(os.environ['PROFILE_FILES'])" &&
    guard ===
      'if not isinstance(files, list) or not files or any(not isinstance(f, str) for f in files):' &&
    /^ +raise SystemExit\(.*\)$/.test(reject) &&
    selected === "selected = os.environ['PROFILE_FILE']" &&
    branch === 'if selected:' &&
    invalid.startsWith(indent + ' ') &&
    invalid.trim().startsWith('raise SystemExit(') &&
    narrow === indent + 'files = [selected]'
  )
}

export function currentRevision(run) {
  const [mode, read, guard, output, ...body] = lines(run)

  return (
    mode === 'set -euo pipefail' &&
    read ===
      `current_sha=$(gh api "repos/$GH_REPO/git/ref/heads/main" --jq '.object.sha')` &&
    guard === 'if [ "$current_sha" = "$SOURCE_SHA" ]; then' &&
    output === `echo 'publish=true' >> "$GITHUB_OUTPUT"` &&
    body.pop() === 'fi' &&
    body.includes('else') &&
    body.every(
      (line) =>
        line === 'else' ||
        line === 'mkdir -p tmp/cloudflare-cli' ||
        /^printf .+ > tmp\/cloudflare-cli\/package\.json$/.test(line) ||
        /^echo .+ >> "\$GITHUB_STEP_SUMMARY"$/.test(line)
    )
  )
}
