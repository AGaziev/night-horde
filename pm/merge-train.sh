#!/usr/bin/env bash
# Поезд слияния: принятые PR сливаются пачкой после одного прогона Server CI.
#
#   pm/merge-train.sh 316 340 341
#
# 1. Ветка train/<время> от origin/main, в неё по порядку вливаются головы PR.
#    PR с конфликтом выпадает из поезда с комментарием, остальные едут дальше.
# 2. Пуш ветки запускает Server CI (push на train/**). Ждём результат.
# 3. CI зелёный — PR сливаются по порядку squash'ем с проверкой, что голова не
#    менялась. Итоговое дерево main сверяется с деревом поезда.
#    CI красный — ничего не сливается, ссылка на прогон печатается.
set -euo pipefail

[ $# -gt 0 ] || { echo "usage: $0 PR..." >&2; exit 2; }
repo=AGaziev/night-horde
root=$(git rev-parse --show-toplevel)
cd "$root"
git fetch -q origin main

train="train/$(date -u +%Y%m%dT%H%M%SZ)"
wt=$(mktemp -d "${TMPDIR:-/tmp}/merge-train.XXXXXX")
cleanup() { git worktree remove --force "$wt" >/dev/null 2>&1 || true; }
trap cleanup EXIT
git worktree add -q -b "$train" "$wt" origin/main

declare -a riders=() heads=()
for n in "$@"; do
  head=$(gh pr view "$n" -R "$repo" --json headRefOid -q .headRefOid)
  git -C "$wt" fetch -q origin "pull/$n/head"
  if git -C "$wt" merge -q --no-ff --no-edit -m "train: PR #$n" FETCH_HEAD; then
    riders+=("$n"); heads+=("$head")
    echo "в поезде: #$n @ ${head:0:8}"
  else
    git -C "$wt" merge --abort
    echo "выпал: #$n — конфликт с main или с PR раньше в поезде"
    gh pr comment "$n" -R "$repo" --body "Поезд слияния \`$train\`: PR не влился без конфликта. Нужно обновить ветку с \`main\`; после этого PR поедет следующим поездом." >/dev/null
  fi
done

[ ${#riders[@]} -gt 0 ] || { echo "поезд пуст"; git branch -D "$train" >/dev/null; exit 1; }
train_tree=$(git -C "$wt" rev-parse 'HEAD^{tree}')
git -C "$wt" push -q origin "$train"

echo "жду Server CI на ${train}…"
run=""
for _ in $(seq 1 30); do
  run=$(gh run list -R "$repo" --branch "$train" --workflow server-ci.yml --json databaseId -q '.[0].databaseId' 2>/dev/null || true)
  [ -n "$run" ] && break
  sleep 10
done
[ -n "$run" ] || { echo "CI не запустился на $train"; exit 1; }
url="https://github.com/$repo/actions/runs/$run"
if ! gh run watch "$run" -R "$repo" --exit-status >/dev/null; then
  echo "CI красный: $url — ничего не слито, ветка $train оставлена для разбора"
  exit 1
fi
echo "CI зелёный: $url"

for i in "${!riders[@]}"; do
  n=${riders[$i]}
  gh pr merge "$n" -R "$repo" --squash --admin --match-head-commit "${heads[$i]}"
  gh pr comment "$n" -R "$repo" --body "Слит поездом \`$train\`: общий Server CI $url на \`main\` + PR ${riders[*]/#/#}." >/dev/null
  echo "слит: #$n"
done

git fetch -q origin main
main_tree=$(git rev-parse 'origin/main^{tree}')
if [ "$main_tree" = "$train_tree" ]; then
  echo "дерево main совпадает с поездом"
  git push -q origin --delete "$train"
else
  echo "ВНИМАНИЕ: дерево main отличается от проверенного поезда — сверь: git diff $train origin/main"
fi
git branch -D "$train" >/dev/null 2>&1 || true
