#!/bin/bash
set -euo pipefail

E2E_SUITE="${E2E_SUITE:-all}"
if [ "${CI:-}" = "true" ] && [ "$E2E_SUITE" = "all" ]; then
  echo "An explicit CI suite is required before browser setup" >&2
  exit 2
fi
case "$E2E_SUITE" in
  all|functional|render-contracts) ;;
  *) echo "Unknown E2E_SUITE: $E2E_SUITE" >&2; exit 2 ;;
esac

E2E_APP_SERVER_PID=''
E2E_COLLABORATION_SERVER_PID=''
E2E_DOCUMENT_BACKEND_PID=''
E2E_DOCUMENT_BACKEND_URL='http://127.0.0.1:4201'
# Cleanup function to kill the separately-owned background server processes.
cleanup() {
  E2E_EXIT_CODE=$?
  if [ -n "$E2E_APP_SERVER_PID" ]; then
    echo "Stopping App server (PID: $E2E_APP_SERVER_PID)..."
    kill "$E2E_APP_SERVER_PID" 2>/dev/null || true
    wait "$E2E_APP_SERVER_PID" 2>/dev/null || true
  fi
  if [ -n "$E2E_COLLABORATION_SERVER_PID" ]; then
    echo "Stopping Collaboration server (PID: $E2E_COLLABORATION_SERVER_PID)..."
    kill "$E2E_COLLABORATION_SERVER_PID" 2>/dev/null || true
    wait "$E2E_COLLABORATION_SERVER_PID" 2>/dev/null || true
  fi
  if [ -n "$E2E_DOCUMENT_BACKEND_PID" ]; then
    echo "Stopping Document backend (PID: $E2E_DOCUMENT_BACKEND_PID)..."
    kill "$E2E_DOCUMENT_BACKEND_PID" 2>/dev/null || true
    wait "$E2E_DOCUMENT_BACKEND_PID" 2>/dev/null || true
  fi
  trap - EXIT INT TERM
  exit "$E2E_EXIT_CODE"
}

# Trap exit signals to ensure cleanup
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ "$E2E_SUITE" = "functional" ]; then
  if [ -z "${E2E_REPORT:-}" ]; then
    E2E_REPORT="$PWD/tmp/ci-results/functional-$(node -e 'process.stdout.write(require("node:crypto").randomUUID())').json"
  fi
  # Workspace commands run from the App directory; keep one root-owned destination.
  case "$E2E_REPORT" in
    /*) ;;
    *) E2E_REPORT="$PWD/$E2E_REPORT" ;;
  esac
  export E2E_SUITE E2E_REPORT
  filter="$(node scripts/ci/design-browser.mjs plan)"
  # Only a verified full plan may invoke Playwright without file arguments.
  set --
  functional_mode=''
  while IFS= read -r line; do
    if [ -z "$functional_mode" ]; then
      functional_mode="$line"
    elif [ -n "$line" ]; then
      set -- "$@" "$line"
    fi
  done <<< "$filter"
  case "$functional_mode" in
    related) [ "$#" -gt 0 ] || exit 2 ;;
    full) [ "$#" -eq 0 ] || exit 2 ;;
    *) echo "Invalid functional browser plan" >&2; exit 2 ;;
  esac
fi

read -r E2E_HOST E2E_PORT E2E_APP_URL \
  E2E_COLLABORATION_HEALTH_URL E2E_COLLABORATION_WEBSOCKET_URL <<< "$(
  node --input-type=module -e "
    import {
      loadEnvironment,
      resolveEnvironment
    } from './apps/asyra-design/app-environment.mjs'
    const config = resolveEnvironment(
      loadEnvironment()
    )
    const collaborationWebSocketURL = new URL(
      '/collaboration',
      config.collaborationHealthURL
    )
    collaborationWebSocketURL.protocol = 'ws:'
    process.stdout.write(
      [
        config.viteHost,
        config.vitePort,
        config.appURL,
        config.collaborationHealthURL,
        collaborationWebSocketURL.href
      ].join(' ')
    )
  "
)"

# 1. Build project
if [ "${E2E_DESIGN_BUILT:-}" != "true" ]; then
  echo "Step 1: Building project..."
  yarn react:build
fi

# 2. Build and start the formal document backend.
echo "Step 2: Building Document backend..."
yarn workspace @asyra/asyra-design build:document-backend

echo "Step 3: Starting Document backend..."
DOCUMENT_BACKEND_DATA_DIR=test-results/document-backend \
  yarn workspace @asyra/asyra-design document:backend:start &
E2E_DOCUMENT_BACKEND_PID=$!

echo "Step 4: Waiting for Document backend to be ready..."
node scripts/wait-for-http.mjs "http://127.0.0.1:4201/health" GET 60000

# 5. Build and start the Collaboration server as a dedicated CI dependency.
echo "Step 5: Building Collaboration server..."
yarn workspace @asyra/asyra-design build:collaboration-server

echo "Step 6: Starting Collaboration server..."
DOCUMENT_PERSISTENCE_BACKEND_URL="$E2E_DOCUMENT_BACKEND_URL" \
  yarn workspace @asyra/asyra-design collaboration:server:start &
E2E_COLLABORATION_SERVER_PID=$!

echo "Step 7: Waiting for Collaboration server to be ready..."
node scripts/wait-for-http.mjs "$E2E_COLLABORATION_HEALTH_URL" GET 60000

# 8. Start the diagnostic-enabled app runtime used by the ordinary E2E suite.
# Production bundle/exclusion behavior is covered by the build and package gates.
echo "Step 8: Starting E2E App server at $E2E_APP_URL..."
E2E_OWN_SERVERS=1 \
  E2E_DOCUMENT_BACKEND_URL="$E2E_DOCUMENT_BACKEND_URL" \
  VITE_COLLABORATION_WS_URL="$E2E_COLLABORATION_WEBSOCKET_URL" \
  yarn workspace @asyra/asyra-design start \
  --port "$E2E_PORT" \
  --host "$E2E_HOST" \
  --strictPort &
E2E_APP_SERVER_PID=$!

# 9. Wait for App server ready
echo "Step 9: Waiting for App server to be ready..."
node scripts/wait-for-http.mjs "$E2E_APP_URL" HEAD 60000

# Independent CI jobs use the same PID-owned services and cleanup guards.
if [ "$E2E_SUITE" = "render-contracts" ] || { [ "$E2E_SUITE" = "all" ] && [ "${CI:-}" = "true" ]; }; then
  echo "Running render contracts and collecting timing observations..."
  yarn workspace @asyra/asyra-design playwright test --config playwright.config.ts e2e/render-delta-performance.spec.ts --workers=1
fi
if [ "$E2E_SUITE" = "render-contracts" ]; then
  exit 0
fi

if [ "$E2E_SUITE" = "functional" ] || [ "${CI:-}" = "true" ]; then
  echo "Running functional Playwright tests..."
  if [ "$E2E_SUITE" = "functional" ]; then
    E2E_SKIP_PERFORMANCE=true PLAYWRIGHT_JSON_OUTPUT_NAME="$E2E_REPORT" yarn test:e2e:asyra-design --reporter=line,json "$@"
    node scripts/ci/design-browser.mjs verify
  else
    E2E_SKIP_PERFORMANCE=true yarn test:e2e:asyra-design
  fi
else
  echo "Running Playwright tests..."
  yarn test:e2e:asyra-design
fi

if [ "$E2E_SUITE" = "functional" ] && [ "$functional_mode" = "related" ]; then
  exit 0
fi
echo "Final step: Running isolated unavailable-service status toast test..."
if [ "$E2E_SUITE" = "functional" ]; then
  E2E_STATUS_REPORT="${E2E_REPORT%.json}-status.json"
  PLAYWRIGHT_JSON_OUTPUT_NAME="$E2E_STATUS_REPORT" yarn workspace @asyra/asyra-design test:e2e:status-toast --reporter=line,json
else
  yarn workspace @asyra/asyra-design test:e2e:status-toast
fi
