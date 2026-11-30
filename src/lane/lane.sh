#!/bin/bash
# Starts a lane tool from your lane folder, in bash (Git Bash on Windows; macOS bash 3.2 works too):
#   bash <main checkout>/src/lane/lane.sh <tool> [args]
# Tools: pw, inbox-diff, lane-record, mail-unread. The tool works in the folder you called it from
# (LANE_DIR). It runs in the repo folder, so Node is the repo's version (.node-version); a lane folder gets an
# older Node that prints warnings.
export LANE_DIR="${LANE_DIR:-$PWD}"
cd "$(dirname "$0")/../.." && exec node "src/lane/$1.ts" "${@:2}"
