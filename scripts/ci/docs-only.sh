#!/usr/bin/env bash
# Only opt out when Git confirms a nonempty diff entirely inside the allowlist.
set -u
docs_only=false
case "${1:-}" in
  feat/*|fix/*|chore/*)
    if base=$(git merge-base origin/main HEAD); then
      # Disable rename detection so moves out of code count as deletions.
      diff=(git diff --quiet --no-renames --ignore-submodules=none "$base" HEAD --)
      if "${diff[@]}" ':(exclude,top)README.md' ':(exclude,top,glob)docs/**/*.md'; then
        # Git returns 1 for changes and higher codes for errors.
        "${diff[@]}" || { [[ $? == 1 ]] && docs_only=true; }
      fi
    fi
    ;;
esac
echo "$docs_only"
