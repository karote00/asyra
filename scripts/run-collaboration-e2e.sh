#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
E2E_REPORT="${E2E_REPORT:-${PLAYWRIGHT_JSON_OUTPUT_NAME:-$PWD/tmp/ci-results/collaboration-$(node -e 'process.stdout.write(require("node:crypto").randomUUID())').json}}"
case "$E2E_REPORT" in
  /*) ;;
  *) E2E_REPORT="$PWD/$E2E_REPORT" ;;
esac
export E2E_REPORT
COLLABORATION_RUN_PID=''
cleanup() {
  COLLABORATION_EXIT_CODE=$?
  trap - EXIT INT TERM
  if [ -n "$COLLABORATION_RUN_PID" ]; then
    # The runner owns a separate job group, including Playwright workers/servers.
    kill -TERM -- "-$COLLABORATION_RUN_PID" 2>/dev/null || true
    sleep 0.1
    kill -KILL -- "-$COLLABORATION_RUN_PID" 2>/dev/null || true
    wait "$COLLABORATION_RUN_PID" 2>/dev/null || true
  fi
  exit "$COLLABORATION_EXIT_CODE"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -p "$(dirname "$E2E_REPORT")"
# Job control gives this invocation its own process group without affecting
# other project services or the caller's process group.
set -m
PLAYWRIGHT_JSON_OUTPUT_NAME="$E2E_REPORT" yarn workspace @asyra/asyra-design playwright test --config playwright.collaboration.config.ts "$@" --reporter=line,json &
COLLABORATION_RUN_PID=$!
wait "$COLLABORATION_RUN_PID"
# Retain the group identity for EXIT cleanup even when its leader succeeds.
