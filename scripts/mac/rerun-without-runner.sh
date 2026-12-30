#!/bin/bash
# Starts release builds, comparison builds and iPhone tests again that got no Mac. GitHub gives a job up when it has no
# free macOS runner for a quarter of an hour, and the run ends red although nothing
# is wrong with the commit. A run in which anything else went wrong stays as it is.
#
#   GITHUB_REPOSITORY=owner/repo scripts/mac/rerun-without-runner.sh
#
# Looks at each workflow's newest run of each tag and branch from the last three days.
set -euo pipefail
REPO="${GITHUB_REPOSITORY:?owner/repo}"
MESSAGE="The job was not acquired by Runner of type hosted"
MAX_ATTEMPTS=50 # GitHub's limit

# True only if every job that didn't pass got no runner: it names none and GitHub's
# message says so (a job that ran could print that text itself)
only_without_runner() {
  local jobs id runner messages
  jobs=$(gh api "repos/$REPO/actions/runs/$1/jobs?filter=latest&per_page=100" \
    -q '.jobs[] | select(.conclusion != "success" and .conclusion != "skipped") | [.id, (.runner_id // 0)] | @tsv') || exit 2
  [ -n "$jobs" ] || return 1
  while IFS=$'\t' read -r id runner; do
    [ "$runner" = 0 ] || return 1
    messages=$(gh api "repos/$REPO/check-runs/$id/annotations" -q '.[].message' < /dev/null) || exit 2
    [[ "$messages" == *"$MESSAGE"* ]] || return 1
  done <<< "$jobs"
}

runs=""
for workflow in release.yml reproducible.yml handy.yml; do
  found=$(gh api "repos/$REPO/actions/workflows/$workflow/runs?per_page=50" \
    -q '[.workflow_runs[] | select(.created_at >= (now - 259200 | todate))] | group_by(.head_branch)[] | max_by(.created_at)
        | [.id, .run_attempt, .status, (.conclusion // "-"), .head_branch] | @tsv')
  if [ -n "$found" ]; then runs+="$found"$'\n'; fi
done
[ -n "$runs" ] || { echo "No build in the last three days"; exit 0; }

failed=0
while IFS=$'\t' read -r id attempt status conclusion branch; do
  build="Build $id ($branch, attempt $attempt)"
  if [ "$status" != completed ] || [ "$conclusion" = success ]; then
    echo "$build: $status $conclusion"
  elif ! only_without_runner "$id"; then
    echo "$build: ended for another reason than a missing Mac"
  elif (( attempt >= MAX_ATTEMPTS )); then
    echo "::warning::$build: GitHub allows no further attempt"
  else
    echo "$build: no Mac was free, starting it again"
    # One refused restart must not keep the other builds waiting
    gh run rerun "$id" --failed -R "$REPO" < /dev/null || { echo "::error::$build: could not be started again"; failed=1; }
  fi
done <<< "${runs%$'\n'}"
exit "$failed"
