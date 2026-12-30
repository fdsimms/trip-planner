#!/bin/bash
# Gets the pictures that the last iPhone app workflow for a commit took, out of its log:
#   phone/check/pictures.sh <commit> <where to put them>
# With a browser, they're easier to download from the workflow's own page.
set -euo pipefail
R="repos/fdsimms/trip-planner/actions"
RUN=$(gh api "$R/runs?head_sha=$(git rev-parse "$1")&per_page=20" --jq '[.workflow_runs[] | select(.name == "iPhone app")][0].id')
JOB=$(gh api "$R/runs/$RUN/jobs" --jq '.jobs[] | select(.name == "simulator").id')
mkdir -p "$2"
gh api "$R/jobs/$JOB/logs" | sed -n 's/^[^ ]* PICTURE \([a-z0-9-]*\) \(.*\)$/\1 \2/p' | tr -d '\r' | while read -r name data; do echo "$data" | base64 -d > "$2/$name.jpg"; done
ls "$2"
