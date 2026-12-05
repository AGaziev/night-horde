# Плейтест на локальном стенде

Скрипты плейтеста (v43, v44): настоящий сервер `app/server/server.js` и настоящий клиент в Chromium, играет бот в странице.
Прод не трогают. Отчёт v43 и кадры лежат вне репозитория, в каталоге `OUT`.

| Файл | Что делает |
|---|---|
| `env.sh` | `PLAYWRIGHT_MODULE`, `CHROME_PATH` (headless shell из кэша, если у модуля нет своего), `OUT` |
| `server.mjs` | стенд: команды через файл `CTRL` (JSON-строки: `warp`, `god`, `down`, `up`, `finale`, `build`, `relic`, `passive`, `moveto`, `killboss`), журнал баланса `LOG`; `TRACE_LORD=1` — след атак Владыки |
| `lib.mjs` | запуск стенда, клиенты (desk 1280×800, p390, p320, land 844×390, land320 568×320), лобби, бот, кадры, проверка вылезания за края |
| `run.mjs` | забег от лобби до итогов и «Ещё раз»; `WARP`, `GOD`, `UNTIL_BOSS`, `GOD_UNTIL=mm:ss` |
| `finale.mjs` | комната сразу у финала со средним билдом, дуэль кадрами |
| `features.mjs` | новое в v43: настройки сессии, пузыри, «К себе» и F, связка 3+3, кнопки и джойстик телефона, альбомная |
| `probe.mjs` | чат сразу после Enter, отчёт связки через 20 с |
| `netdiag.mjs` | статусы сети клиентов и падения offline в коопе |
| `summary.mjs` | сводка по боссам, падениям в бою и концам забегов из журналов |
| `features44.mjs` | v44: пояс предметов, F и кнопка, дым, рог, якорь, Уголёк, Клинок, тост связки, тосты телефона |
| `revive44.mjs` | v44: «Вас поднимают…», камера при подъёме и после прерванного подъёма |
| `trophy44.mjs` | v44: «Трофей отряда» в тройке, состав сундука босса |
| `offer44.mjs` | v44: кнопка предмета и панель павшего при открытом повышении в коопе |
| `blade44.mjs` | v44: серия кадров взмаха Клинка ур. 3 и 4 |

```bash
. pm/playtest/env.sh
NAME=solo-lunch VIEWS=desk HEROES=Страж MODE=lunch PORT=35141 MAX_S=720 AGAIN=1 node pm/playtest/run.mjs
NAME=coop3-night VIEWS=desk,p390,p320 HEROES=Ведьма,Следопыт,Звонарь MODE=night PORT=35142 WARP=3 GOD=1 UNTIL_BOSS=1 MAX_S=600 AGAIN=1 node pm/playtest/run.mjs
NAME=fin-real-3p VIEWS=desk,p390,land HEROES=Страж,Ведьма,Звонарь MODE=lunch PORT=35162 WARP=4 GOD=1 GOD_UNTIL=08:30 MAX_S=600 SHOT_S=4 AGAIN=1 node pm/playtest/run.mjs
NAME=fin-night-phones VIEWS=p390,land320,p320 HEROES=Страж,Ведьма,Звонарь MODE=night PORT=35191 GOD=1 MAX_S=95 SHOT_S=3 node pm/playtest/finale.mjs
PORT=35151 node pm/playtest/features.mjs
node pm/playtest/summary.mjs > "$OUT/summary.md"
```

Ограничения:

- **Бот не читает телеграфы.** Он кружит у толпы примерно в 95 px. Числа баланса — нижняя оценка.
- **Ускорение.** При `WARP` игровое время честное, но клиент двигается в реальном времени. Поэтому с ускорением включайте `GOD`.
- **Ложные падения offline.** Браузер закрывается раньше сервера, и в журнале появляются падения offline в конце сценария. Это не данные игры.
- **Наложение частот.** Кадр раз в 4 с совпадает по частоте с циклом атаки Владыки (≈3,9 с). Для дуэли берите `SHOT_S=3` или `TRACE_LORD=1`.
