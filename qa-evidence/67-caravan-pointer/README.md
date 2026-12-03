# Issue #67 — указатель каравана при открытых карточке и звуковой панели

Кандидат: ветка `fix/67-caravan-compact-pointer`, проверка `pm/caravan-panels-browser.mjs`
(headless Chromium, `--mute-audio`, Node v24.18.0, macOS). Караван на SW от героя (≈2546 ед.).

- `before/` — тот же сценарий с `display.js` из `origin/main` (`UI_BASE=origin/main`): падение 568×320 `panels`,
  подпись 84×27 целиком под `#snd-panel`, иконка частично под карточкой и панелью (`failures.json`).
- `after/` — кандидат: PASS на 568×320, 320×568, 390×844, 844×390 (touch) и 1280×720 (мышь).
  Ключевой кадр — `568x320-panels.png`: компактная подпись `◆ 2546` над уменьшенной стрелкой в левой полосе.

Состояния: `closed` — карточка свёрнута; `panels` — карточка (Enter) и звуковая панель открыты; `restored` — панель закрыта Escape.
