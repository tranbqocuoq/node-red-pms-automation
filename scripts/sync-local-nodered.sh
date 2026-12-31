#!/usr/bin/env bash
set -euo pipefail

# 1-Click sync latest PMS flow from GitHub into running local Node-RED (Linux / macOS / Raspberry Pi)
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.sh | bash -s -- --watch

NR_URL="${NR_URL:-http://127.0.0.1:1880}"
SCRIPT_URL="https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.js"
TMP_SCRIPT="$(mktemp /tmp/sync-local-nodered.XXXXXX.js)"
trap 'rm -f "${TMP_SCRIPT}"' EXIT

curl -fsSL "${SCRIPT_URL}?t=$(date +%s)" -o "${TMP_SCRIPT}"
NR_URL="${NR_URL}" node "${TMP_SCRIPT}" "$@"
