#!/usr/bin/env bash
# Only opt out for a confirmed, nonempty documentation-only diff.
set -u

docs_only() {
  local base
  case "${1:-}" in
    main)
      # origin/main already points at the pushed tip. Use the pre-push SHA.
      base=${2:-}
      [[ "$base" =~ ^[0-9a-f]{40}$ ]] || return 1
      ;;
    feat/*|fix/*|chore/*)
      base=$(git merge-base origin/main HEAD) || return 1
      ;;
    *) return 1 ;;
  esac

  # Count both sides of moves so moving code into docs still runs CI.
  local diff=(git diff --quiet --no-renames --ignore-submodules=none "$base" HEAD --)
  "${diff[@]}" ':(exclude,top)README.md' ':(exclude,top,glob)docs/**/*.md' || return 1
  # Git returns 1 for changes, 0 for an empty diff and higher codes for errors.
  "${diff[@]}"
  [[ $? == 1 ]]
}

if docs_only "$@"; then
  echo true
else
  echo false
fi
