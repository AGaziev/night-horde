# Issue #13 — командный текстовый чат

Кандидат: ветка `claude/issue-13-team-chat`, проверка `pm/chat-browser.mjs` (реальный сервер и WS,
headless Chromium с `--mute-audio`, Node v24.18.0, macOS). A — desktop 1280×800 (хост), B — mobile 390×844
(в той же комнате), C — desktop 1280×800 (своя комната). `results.json` — все проверки.

- `B-mobile-lobby-unread.png` — новое сообщение при закрытом чате: счётчик на кнопке.
- `A-desktop-lobby-open.png`, `B-mobile-lobby-open.png` — строка с разметкой выведена как текст.
- `C-desktop-lobby-other-room.png` — у другой комнаты чат пуст.
- `A-desktop-run-open.png`, `B-mobile-run-open.png` — чат в забеге; на телефоне рывок и радар свободны.
- `A-desktop-run-flood.png` — сверх лимита «не отправлено: Слишком часто» и «Повторить».
