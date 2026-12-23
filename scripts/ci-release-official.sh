#!/usr/bin/env bash
# Dispatch the official release workflow with its default inputs.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.."

gh workflow run release-official.yml
