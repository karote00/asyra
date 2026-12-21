#!/usr/bin/env bash
# Provision the same actions/node-versions build in each isolated PR job.
# Never import an executable from a PR artifact or a writable workflow cache.
set -euo pipefail
[[ "$RUNNER_OS" == Linux && "$RUNNER_ARCH" == X64 && "$SOURCE_NODE" == 24.22.3 ]] || exit 1
release=24.22.3-43134179821
archive_hash=faf4815c1caac7dcf36330c1c0fcda0ecff7168faba5b4859df2bf9c0958b739
node_hash=a7ec1b37e6ff9d187e4198c5b6df9a4eb1c74dd31804fb3bac55cc4ceca1ac01
runtime="$RUNNER_TOOL_CACHE/node/$SOURCE_NODE/x64"
if [[ -f "$runtime.complete" && -x "$runtime/bin/node" ]]; then
  echo "Node $SOURCE_NODE - runner tool cache"
else
  runtime="$(mktemp -d "$RUNNER_TEMP/source-node.XXXXXXXX")"
  archive="$runtime/distribution.tar.gz"
  name="node-$SOURCE_NODE-linux-x64.tar.gz"
  curl --fail --silent --show-error --location --proto '=https' --retry 2 \
    "https://github.com/actions/node-versions/releases/download/$release/$name" \
    --output "$archive" --write-out 'Node distribution - %{size_download} bytes in %{time_total}s\n'
  printf '%s  %s\n' "$archive_hash" "$archive" | sha256sum --check -
  case "$GITHUB_JOB" in
    validate) members=(./bin/node) ;;
    plan|worker) members=(./bin ./lib/node_modules) ;;
    *) exit 1 ;;
  esac
  tar -xzf "$archive" -C "$runtime" "${members[@]}"
  rm "$archive"
fi
printf '%s  %s\n' "$node_hash" "$runtime/bin/node" | sha256sum --check -
[[ "$("$runtime/bin/node" -p 'process.versions.node')" == "$SOURCE_NODE" ]] || exit 1
if [[ "$GITHUB_JOB" != validate ]]; then
  [[ -x "$runtime/bin/corepack" && -x "$runtime/bin/npm" ]] || exit 1
fi
printf '%s\n' "$runtime/bin" >> "$GITHUB_PATH"
