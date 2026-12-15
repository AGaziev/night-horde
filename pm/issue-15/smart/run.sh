#!/bin/sh
# From the repository root, with a clean environment. No concurrent simulations.
set -eu
out=${1:?output directory}
case ${2:-sample} in sample) controls=8 ;; all) controls=60 ;; *) exit 2 ;; esac
for mode in night lunch; do
  case $mode in night) start=154000 ;; lunch) start=159000 ;; esac
  i=0
  while [ "$i" -lt 60 ]; do
    for arm in standard dance; do
      if [ "$arm" = standard ] && [ "$i" -ge "$controls" ]; then
        case "$mode-$i" in lunch-36|lunch-38) ;; *) continue ;; esac
      fi
      seed=$((start + i))
      dir="$out/$arm/$seed"
      if [ -f "$dir/status" ]; then continue; fi
      mkdir -p "$dir"
      unset DANCE
      if [ "$arm" = dance ]; then export DANCE=strong; fi
      exit_code=0
      MODE="$mode" K0="$i" HORDE_RUNS_DIR="$dir/store" nice -n 19 node --random-seed="$seed" \
        --import ./pm/issue-15/smart/entry.mjs pm/run-sim.mjs 1 1 smart \
        >"$dir/result.json" 2>"$dir/entry.json" || exit_code=$?
      echo "$exit_code" >"$dir/status"
      echo "$arm $seed $exit_code"
      if [ "$exit_code" != 0 ]; then exit "$exit_code"; fi
    done
    i=$((i + 1))
  done
done
