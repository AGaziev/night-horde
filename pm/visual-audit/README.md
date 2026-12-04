# Визуальный аудит слитых PR (2026-12-04)

Кадры к Issue «Визуальный долг слитых PR: что не в стиле». Правило — `WORKFLOW.md` п. 9, стиль — `pm/sprite-audit.md` §3.

Снято на `main` 72ad339 настоящим клиентом и сервером (Chromium headless, `--mute-audio`, `VIBE_APP_KEY` пустой,
уникальный PORT) штатными сценами: `pm/sprite-audit/run.mjs`, `pm/finale-readability-browser.mjs`
(`BASE_REV` — родитель #137), `pm/marks-browser.mjs`, `pm/map-browser.mjs`, `pm/relics-browser.mjs`,
`pm/cosmetics-browser.mjs`, `pm/forge-flip-browser.mjs`. Здесь только обрезки (увеличение без сглаживания);
имя файла начинается с номера PR.

| Кадр | Что видно |
|---|---|
| `108-lord-ring-outside-finale-desktop.png` | золотое векторное кольцо Владыки и вне финала |
| `108-lord-finale-crowd-desktop.png`, `108-lord-finale-crowd-mobile.png` | Владыка в финале: кольца #108 + телеграф + цифры, фигура не читается |
| `hud-boss-bar-overlaps-kills-mobile.png` | полоса «Владыка ночи» наезжает на счётчик убийств на телефоне |
| `77-caravan-sprite-label-desktop.png` | спрайт повозки и системная подпись в мире |
| `77-blade-arc-and-114-mark-mobile.png` | гладкая белая дуга клинка; подпись метки у края |
| `107-mire-pool-desktop.png` | лужа «Гиблой топи», процедурный пиксель-арт из `map-art.js` |
| `114-mark-ring-label-desktop.png` | кольцо метки и подпись «➤ Сюда · Анна» в мире |
| `114-edge-labels-overlap-desktop.png` | подписи меток и союзника у края слипаются |
| `114-names-amp-mobile.png` | имя «Боб&Ко» выводится как `Боб&amp;Ко` |
| `114-marks-row-crowd-mobile.png` | ряд меток над рывком в толпе на телефоне |
| `98-relic-emoji-hud-mobile.png` | значок реликвии — эмодзи 🗿 |
| `105-cosmetics-lobby-mobile.png` | облики — только текстовые значки, внешний вид героя не меняется |
| `91-forge-back-desktop.png` | оборот карточки Кузни |
