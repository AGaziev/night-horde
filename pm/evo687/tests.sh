#!/bin/sh
# All server tests, eight at a time. Prints only the failed ones with the first line of the reason.
#   sh pm/evo687/tests.sh [name part]
cd "$(dirname "$0")/../../app" || exit 1
ls server/*"${1:-}"*-test.js | xargs -P 8 -n 1 sh -c '
	l=$(mktemp)
	if node "$0" >"$l" 2>&1; then echo "ok $0"; else echo "FAIL $0 :: $(grep -m1 -E "Error|not ok|✖" "$l" | cut -c1-180)"; fi
	rm -f "$l"' | sort | awk '/^ok/{n++;next}{print}END{print n " ok"}'
