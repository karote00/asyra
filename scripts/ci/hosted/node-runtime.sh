#!/usr/bin/env bash
# Provision the same actions/node-versions build in each isolated PR job.
# Never import an executable from a PR artifact or a writable workflow cache.
set -euo pipefail
[[ "$RUNNER_OS" == Linux && "$RUNNER_ARCH" == X64 && "$SOURCE_NODE" == 24.22.3 ]] || exit 1
release=24.22.3-43134179821
archive_hash=faf4815c1caac7dcf36330c1c0fcda0ecff7168faba5b4859df2bf9c0958b739
node_hash=a7ec1b37e6ff9d187e4198c5b6df9a4eb1c74dd31804fb3bac55cc4ceca1ac01
tools_hash=108b6acde96ae6b7b6f504d0fb4e94d627c9e6cdb13a94d3b6bfd9353645cff0
cache="$RUNNER_TOOL_CACHE/node/$SOURCE_NODE/x64"
case "$GITHUB_JOB" in
  validate) members=(./bin/node) ;;
  plan|worker) members=(./bin ./lib/node_modules) ;;
  *) exit 1 ;;
esac
runtime="$(mktemp -d "$RUNNER_TEMP/source-node.XXXXXXXX")"
if [[ -f "$cache.complete" && -x "$cache/bin/node" ]]; then
  echo "Node $SOURCE_NODE - runner tool cache"
  mkdir "$runtime/bin"
  cp "$cache/bin/node" "$runtime/bin/"
  if [[ "$GITHUB_JOB" != validate ]]; then
    mkdir "$runtime/lib"
    cp -RP "$cache/lib/node_modules" "$runtime/lib/"
    cp -P "$cache/bin/"{corepack,npm,npx} "$runtime/bin/"
    # Authenticate the complete private copy before executing any cached tool.
    # The canonical manifest comes from the same pinned release as archive_hash.
    python3 -IB - "$runtime" "$tools_hash" <<'PYTHON'
import hashlib
import json
from pathlib import Path
import stat
import sys

root = Path(sys.argv[1])
rows = []
for file in root.rglob("*"):
    name = file.relative_to(root).as_posix()
    if name in {"bin", "bin/node", "lib"}:
        continue
    mode = file.lstat().st_mode
    if stat.S_ISLNK(mode):
        value = "link:" + str(file.readlink())
    elif stat.S_ISDIR(mode):
        value = "dir"
    elif stat.S_ISREG(mode):
        value = hashlib.sha256(file.read_bytes()).hexdigest()
    else:
        sys.exit("Invalid toolchain entry")
    rows.append([name, value, mode & 0o111])
manifest = json.dumps(sorted(rows), separators=(",", ":")).encode()
if hashlib.sha256(manifest).hexdigest() != sys.argv[2]:
    sys.exit("Invalid Node toolchain")
PYTHON
  fi
else
  archive="$runtime/distribution.tar.gz"
  name="node-$SOURCE_NODE-linux-x64.tar.gz"
  curl --fail --silent --show-error --location --proto '=https' --retry 2 \
    "https://github.com/actions/node-versions/releases/download/$release/$name" \
    --output "$archive" --write-out 'Node distribution - %{size_download} bytes in %{time_total}s\n'
  printf '%s  %s\n' "$archive_hash" "$archive" | sha256sum --check -
  tar -xzf "$archive" -C "$runtime" "${members[@]}"
  rm "$archive"
fi
printf '%s  %s\n' "$node_hash" "$runtime/bin/node" | sha256sum --check -
[[ "$("$runtime/bin/node" -p 'process.versions.node')" == "$SOURCE_NODE" ]] || exit 1
if [[ "$GITHUB_JOB" != validate ]]; then
  [[ -x "$runtime/bin/corepack" && -x "$runtime/bin/npm" ]] || exit 1
fi
printf '%s\n' "$runtime/bin" >> "$GITHUB_PATH"
