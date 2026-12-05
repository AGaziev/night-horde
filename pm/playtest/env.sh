# Local paths for the playtest; override as needed.
export PLAYWRIGHT_MODULE=${PLAYWRIGHT_MODULE:-$HOME/.npm/_npx/51691537fc71f2b0/node_modules/playwright/index.mjs}
export CHROME_PATH=${CHROME_PATH:-$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell}
export OUT=${OUT:-${TMPDIR:-/tmp}/horde-playtest/v44}
