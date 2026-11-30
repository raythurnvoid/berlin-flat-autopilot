#!/bin/bash
# Starts a lane tool from your lane folder, in bash (Git Bash on Windows; macOS bash 3.2 works too):
#   bash <main checkout>/src/lane/lane.sh <tool> [args]
# Tools: pw, inbox-diff, lane-record, mail-unread. The tool works in the folder you called it from
# (LANE_DIR). It runs in the repo folder with the repo's Node version (.node-version): through Vite Plus when the
# `vp` command exists, as the pnpm commands do; a plain `node` can be another version.
export LANE_DIR="${LANE_DIR:-$PWD}"
cd "$(dirname "$0")/../.." || exit 1
if command -v vp >/dev/null 2>&1; then exec vp env exec node "src/lane/$1.ts" "${@:2}"; fi
exec node "src/lane/$1.ts" "${@:2}"
