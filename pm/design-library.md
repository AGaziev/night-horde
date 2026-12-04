# Библиотека референсов геймдизайна

Насмотренность для роли `team_gamedesign` (`.codex/agents/team_gamedesign.toml`). Каждый раздел: как это сделано в сильных играх жанра (со ссылками на источники), что из этого переносимо к нам, наш опыт — что сработало и что провалилось (с номерами Issue/PR и выводами фокус-группы).

Собрано 2026-12-04 интернет-исследованием: вики, патчноуты, обзоры, форумы, доклады GDC, статьи дизайнеров. Каждая ссылка открывалась при сборе; ссылки, которые открыть не удалось, в библиотеку не вошли.

**Как читать.** «Факт» — что утверждает источник, пересказ своими словами. «К нам» — наш вывод, не слова источника; это гипотеза для дизайна, а не решение. Номера — наши Issue. Дополняй разделы после каждой фичи: что сработало у нас, что провалилось.

## Оружие и его ощущение

**Факт**
- [Vampire Survivors] Все оружия растут от общих статов героя: урон, площадь, число снарядов, откат, длительность, скорость; у каждого стата есть потолок. — [вики: Stats](https://vampire.survivors.wiki/w/Stats)
- [HoloCure] У каждого оружия в таблице есть откат попадания по одному врагу, лимит целей за атаку и отталкивание; именно эти числа решают, «косит» оружие толпу или гладит одну цель. — [вики: Weapon/stats](https://holocure.wiki.gg/wiki/Weapon/stats)
- [HoloCure] Оружие делится на ближнее (атака идёт за героем), дальнее и мульти-выстрел; тип сразу подсказывает, какие пассивки ему полезны. — [вики: Weapon](https://holocure.wiki.gg/wiki/Weapon)
- [Brotato] Клинки чередуют выпад и широкий взмах; сет из 2–6 клинков даёт урон ближнего боя и вампиризм — риск ближней дистанции оплачен лечением. — [вики: Blade](https://brotato.wiki.spellsandguns.com/Blade)
- [Deep Rock Galactic: Survivor] Модификатор Juggernaut режет дальность оружия вдвое, но даёт броню, здоровье и стопки урона после полученного удара: ближний бой оплачивается живучестью. — [вики: Juggernaut](https://deeprockgalactic.wiki.gg/wiki/Survivor:Juggernaut)
- [DRG: Survivor] Smart Rifle сама цепляется за ближайшего врага и стреляет самонаводящимися пулями — гарантированное попадание без прицеливания. — [вики: Smart Rifle](https://deeprockgalactic.wiki.gg/wiki/Survivor:LOK-1_Smart_Rifle)
- [Halls of Torment] Ручной прицел мышью/стиком плюс отдельные переключатели автоприцела и автоатаки. — [гайд по управлению](https://thenerdstash.com/halls-of-torment-controls-guide/)
- [Soulstone Survivors] Ближняя сборка выигрывает копиями удара и площадью: удары копят стопки, стопки дают мультикаст. — [Xbox Wire](https://news.xbox.com/en-us/2025/04/23/soulstone-survivors-demo-xbox/)
- [Vlambeer, «Art of Screenshake»] Вес удару дают мелочи: отдача, тряска против направления выстрела, вспышка и смерть врага с эффектом. — [Game Developer](https://www.gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games)

**К нам**
- «0 урона» чаще про видимость и доставку, чем про число: сначала мерим долю урона оружия в логах и смотрим, видно ли попадание (вспышка, звук, отлёт), потом крутим числа. Касается #149 Клинок и #148 Растяжка.
- Клинок (#149) бьёт одну сторону с узкой полосой — по HoloCure это «мало целей за атаку». Кандидаты: удар в обе стороны с 1-го уровня, рост от площади, лечение/броня за попадание по образцу Brotato и Juggernaut — ближний риск должен окупаться.
- Растяжка (#148) требует «водить» толпу через нити — это ручное прицеливание без кнопки. Мобильный ориентир — DRG:S Smart Rifle: оружие само находит цель. Нити, которые натягиваются к ближайшей группе или к герою, снимают задачу «заведи толпу».
- Каждое оружие должно расти хотя бы от двух общих статов (VS Stats), иначе к середине забега отстаёт.

## Связки, эволюции, синергии

**Факт**
- [Vampire Survivors] Эволюция: оружие максимального уровня + пассивка-катализатор + сундук; эволюция заменяет оружие, пассивка остаётся, слот не теряется; в сундуке она гарантирована. — [вики: Evolution](https://vampire.survivors.wiki/w/Evolution)
- [Vampire Survivors] Union: два оружия максимального уровня сливаются в одно — второй слот освобождается, это чистый прирост силы. — [вики: Evolution](https://vampire.survivors.wiki/w/Evolution)
- [Vampire Survivors] Эволюция приходит из сундука — отсюда момент фанфар. — [Digital Trends](https://www.digitaltrends.com/gaming/vampire-survivors-evolution-guide/)
- [HoloCure] Collab: два оружия 7+ уровня сливаются на Золотой наковальне; наковальня выпадает только когда есть подходящая пара, её шанс растёт с минутами; подходящее оружие подсвечено; слияние переносит улучшения обоих. — [вики: Collabs](https://holocure.wiki.gg/wiki/Collabs)
- [HoloCure] Super Collab — второй ярус: коллаб + предмет максимального уровня. — [вики: Collabs](https://holocure.wiki.gg/wiki/Collabs)
- [DRG: Survivor] Оверклоки на 6/12 уровне оружия (сбалансированные) и на 18 (нестабильные: сильнее, но с минусом) меняют поведение оружия без слияния. — [вики: Overclocks](https://deeprockgalactic.wiki.gg/wiki/Survivor:Overclocks)
- [Brotato] Сетовые бонусы от 2–6 оружий одного класса; магазин с шансом 15% подкидывает класс, который уже есть. — [вики: Weapon class](https://brotato.wiki.spellsandguns.com/Weapon_class)
- [Brotato] Два одинаковых оружия одного тира сливаются в тир выше автоматически при полных слотах. — [вики: Shop](https://brotato.wiki.spellsandguns.com/Shop)
- [Halls of Torment] Улучшения способности открываются на её уровнях III и VI и за накопленный ею урон. — [Gamertweak](https://gamertweak.com/all-ability-upgrades-halls-of-torment)

**К нам**
- Во всех образцах слияние — **из максимальных частей и с чистым приростом**. У нас связка собирается из 3+3 и стартует уровнем I (#147): это «слияние недоделанных частей», и просадка в момент слияния ожидаема. Варианты: стартовый уровень связки ≥ суммы частей с запасом (VS Union), или слияние только из прокачанных частей, но с гарантированным моментом (HoloCure-наковальня).
- Момент слияния — событие: сундук/наковальня, вспышка, баннер. Если связка появляется «тихо» карточкой — фанфар нет, и игрок видит только падение урона.
- Видимость рецепта: подсветка подходящей пары (HoloCure) дешевле и сильнее кодекса.
- Оверклоки DRG:S — способ дать «поздний выбор» без слияния и без слотов; ложится на пустые последние 5 минут (угли).

## Предметы, реликвии, экипировка

**Факт**
- [Risk of Rain 2] Пассивные предметы копятся без лимита; копии усиливают эффект по линейной или гиперболической формуле с потолком — любая находка полезна, сборка смещается к тому, чего больше. — [вики: Items](https://riskofrain2.wiki.gg/wiki/Items)
- [Risk of Rain 2 / Hopoo] В предмет закладывают выбор игрока: лечение выпадает сферой, которую надо подобрать; ценность предмета — насколько его приятно получить. — [Game Developer](https://www.gamedeveloper.com/disciplines/how-moving-from-2d-to-3d-shaped-the-design-of-i-risk-of-rain-2-i-)
- [Risk of Rain 2] Лунные предметы — сила с серьёзным минусом (Shaped Glass: урон ×2, здоровье ÷2) — такие выборы запоминают. — [вики: Shaped Glass](https://riskofrain2.wiki.gg/wiki/Shaped_Glass)
- [Risk of Rain 2] Активка — отдельный слот, обычно один; предмет Gesture of the Drowned заставляет активку срабатывать саму, как только готова. — [вики: Gesture of the Drowned](https://riskofrain2.wiki.gg/wiki/Gesture_of_the_Drowned)
- [Brotato] Уникальные (1 копия) и ограниченные (N копий) предметы; взятый уникальный выпадает из пула; лимит копий — рычаг баланса в патчах. — [вики: Restricted Items](https://brotato.wiki.spellsandguns.com/Restricted_Items)
- [Halls of Torment] Экипировка по слотам; из забега можно унести одну новую вещь через колодец и потом брать её в следующие забеги. — [Gamepressure](https://www.gamepressure.com/newsroom/item-stash-in-halls-of-torment-explained/z95aba)
- [Slay the Spire] Реликвии босса: крупный плюс с жёстким минусом, который меняет весь путь (Ectoplasm: энергия, но без золота). — [вики: Ectoplasm](https://slaythespire.wiki.gg/wiki/Ectoplasm)
- [Hades] Памятный подарок — один постоянный слот, который направляет сборку (повышает шанс благ бога), а не даёт силу напрямую. — [Gamepressure](https://www.gamepressure.com/hades/gifts-from-the-characters/z3d9cc)
- [Magicraft] Вторичные ячейки посоха заряжаются действием игрока — движением, стоянием, попаданиями: предмет задаёт стиль игры. — [Steam-обсуждение](https://steamcommunity.com/app/2103140/discussions/0/595137806003696674); 80 реликвий и 60 проклятий в 1.0 — [RPGamers](https://rpggamers.com/news/version-1.0-of-magicraft-now-available-worldwide)

**К нам**
- Частая схема жанра: пассивки без жёсткого лимита + 1 слот активки + 1 постоянный слот. Для #151: Фонарь, Теневой якорь, Оберег, Камертон — это «предметы-модификаторы» по сути; их место — отдельные слоты, а оружейные слоты освобождаются под урон.
- Активка на телефоне — автосрабатывание по готовности (Gesture of the Drowned) вместо лишней кнопки.
- Предмет с минусом (лунные, реликвии босса StS) — главный генератор историй «я взял стекло и…». Хороший кандидат в награду босса (#40) рядом с Тотемом.
- Предмет «меняет стиль» сильнее, чем «+N%»: Уголёк (#150) сейчас «+поджог», а мог бы задавать стиль (например, поджог копится на одном враге или превращает огненные смерти во взрыв) — тогда он виден и без огненного оружия.

## Боссы и финалы

**Факт**
- [Vampire Survivors] По истечении времени экран чистится и выходит Жнец, потом ещё по одному в минуту: финал — гарантированная смерть, не бой. — [Wikipedia](https://en.wikipedia.org/wiki/Vampire_Survivors)
- [Halls of Torment] С появлением финального босса вся орда гибнет и не возвращается; две фазы (верхом и пешком, с новыми атаками); рывок и огонь из-под земли предупреждаются кругами; чем дольше бой, тем сильнее босс. — [Gamepressure](https://www.gamepressure.com/newsroom/halls-of-torment-how-to-beat-lord-of-pain-first-final-boss-explai/zc5acc)
- [DRG: Survivor] Игрок сам вызывает дредноута, разбивая яйца; перед рывком босс ревёт и топает; кокон выпускает жуков — орда становится атакой босса. — [GameWatcher](https://www.gamewatcher.com/news/deep-rock-galactic-survivor-dreadnought-boss-fight-defeat)
- [20 Minutes Till Dawn] При появлении босса игрока на минуту запирает барьер — короткий бой на ограниченной арене. — [вики: Enemies](https://20minutestilldawn.wiki.gg/wiki/Enemies)
- [HoloCure] Мини-боссы каждые 2 минуты, главные каждые 10; опасные приёмы — красный круг или «!!» со звуком; боссов нельзя убить мгновенно. — [вики: Bosses](https://holocure.wiki.gg/wiki/Bosses)
- [Brotato] Волна 20 — один-два босса, их смерть заканчивает забег; особые волны видны заранее, к финалу можно подготовиться. — [вики: Waves](https://brotato.wiki.spellsandguns.com/Waves)
- [Risk of Rain 2, Mithrix] Четыре фазы; во второй босс неуязвим, пока не перебиты призванные; в четвёртой отнимает предметы и возвращает их при уроне. — [вики: Mithrix](https://riskofrain2.wiki.gg/wiki/Mithrix)
- [Hades / Hades II] Арена — часть боя: укрытие колоннами от лазера, у Хроноса арена-циферблат и заливка светом со спасением в отмеченной точке. — [Gamepressure: Hades](https://www.gamepressure.com/hades/final-boss/zfebbf), [Gamepressure: Chronos](https://www.gamepressure.com/hades-2/chronos/zd11425)
- Антипаттерн [Soulstone Survivors]: игроки жалуются на тесные принудительные арены, которые заливаются ядом до полного отсутствия места. — [Steam-обсуждение](https://steamcommunity.com/app/2066020/discussions/0/603029004750948981)

**К нам (#42)**
- С ордой во время финального босса жанр делает одно из трёх: убирает (Halls of Torment), превращает в атаку босса (DRG:S, Mithrix), запирает игрока с боссом (20MTD). Наш финал с пачками из стены каждые 6 с — не одно из них, и группы гибнут от пачек (#9FKPYY). Волна 1 #42 «Арена наша» совпадает с образцом Halls of Torment.
- Призванные — цель, а не фон: «стражи держат щит Владыки» = вторая фаза Mithrix. Это и кооп-момент: один бьёт стражей, другой держит Владыку.
- Ярость по времени боя (Halls of Torment) лучше ярости только по HP: сильный соло не убивает босса за 8 с, а группа не тонет бесконечно.
- Арена как инструмент (Hades): одна безопасная точка в атаке «рассвет заливает кольцо» — ясная командная задача «все к метке».
- Не перегибать тесноту (Soulstone): кольцо r 490 для троих уже тесное, заливки не должны съедать всё место.

## Мета-прогрессия и косметика

**Факт**
- [Deep Rock Galactic] Косметика по классам (броня, бороды, шапки, цвета) за валюту и минералы, часть закрыта рангом — внешний вид показывает наигранное, силы не даёт. — [вики: Accessory Shop](https://deeprockgalactic.wiki.gg/wiki/Accessory_Shop)
- [DRG] Lost Pack: шлем на карте ведёт в скрытую комнату с косметикой — находка-история посреди миссии; необязательные Machine Events дают оверклок или косметику всем. — [вики: Mission](https://deeprockgalactic.wiki.gg/wiki/Mission)
- [Hades] Pact of Punishment: игрок сам включает модификаторы сложности, награды — за каждую новую ступень на каждом оружии. Прогресс растёт сложностью, а не цифрами героя. — [RPG Site](https://rpgsite.net/feature/10287-hades-pact-of-punishment-heat-modifiers-and-how-to-maximize-your-rewards)
- [HoloCure] Гача с потолком и обменом повторов на конкретную цель (7 «слёз» — персонаж, 15 — наряд); бонус к статам от рангов можно выключить. — [вики: Character Gacha](https://holocure.wiki.gg/wiki/Character_Gacha)
- [Halls of Torment] Мета на 500 квестах с видимыми целями, у каждого героя свои миссии. — [Steam](https://store.steampowered.com/app/2218750/Halls_of_Torment/), [Gamepressure](https://www.gamepressure.com/newsroom/how-to-unlock-all-characters-in-halls-of-torment/z35770)

**К нам (#19, #138–#141)**
- Показывать хотят знак мастерства, а не покупку: шапки за тяжёлые достижения (#138) совпадают с DRG-рангами. Отдельно — магазин (#139) для «просто красиво»; их не смешивать.
- Косметика как находка в забеге (Lost Pack) — история «я нашёл шапку в тумане» сильнее строки в итогах. Кандидат: редкий тайник раз в N забегов.
- Против невезения — потолок и обмен повторов на выбранную вещь (HoloCure), если в #139 будет случайность.
- Знамения/уровни сложности с наградой за ступень (Hades Heat) — мета без инфляции силы для сильных соло (#LPPCGK, #338U4Q «легко»).
- Облик должен быть виден **в бою** (v41 облики только в лобби): DRG-шапки видны всей команде всю миссию. Для #140/#141 это главный критерий.

## Кооператив и командные моменты

**Факт**
- [Deep Rock Galactic] Связь без голоса в три слоя: контекстный крик, салют-ответ «Rock and Stone», лазерная метка. Салют добавили, потому что команды были односторонними; эффекта он не даёт — чистый ритуал. — [devtrackers](https://devtrackers.gg/deep-rock-galactic/p/43cb6d0d-a-song-of-rock-and-stone)
- [DRG] Подъём: держать кнопку ~6 с вплотную, несколько спасателей складывают прогресс. — [вики: Health](https://deeprockgalactic.wiki.gg/wiki/Health)
- [DRG] Награды миссии каждый получает полной копией, без дележа; провал даёт 25%. — [вики: Mission](https://deeprockgalactic.wiki.gg/wiki/Mission); множитель врагов по числу игроков с маленьким шагом от соло к двоим — [вики: Hazard Level](https://deeprockgalactic.wiki.gg/wiki/Hazard_Level)
- [Vampire Survivors, кооп] Опыт общий, уровни по очереди; павший лежит в гробу с таймером, враги сбивают таймер — гроб надо защищать; при отключении оружие уходит оставшимся. — [poncle: coop FAQ](https://poncle.games/coop-faq), [online FAQ](https://poncle.games/vs-online-faq)
- [Brotato, кооп] Материалы и опыт общие; подъём напарником делает рискованные сборки жизнеспособнее. — [brotato-builds](https://brotato-builds.com/coop), [PC Gamer](https://www.pcgamer.com/games/roguelike/brotato-has-a-dlc-and-a-free-4-player-local-co-op-expansion-incoming/)
- [Risk of Rain 2] Сложность и цены растут с числом игроков; лут не делится — сообщество пишет моды на равный дележ. — [вики: Difficulty](https://riskofrain2.wiki.gg/wiki/Difficulty), [ShareSuite](https://thunderstore.io/c/riskofrain2/p/FunkFrog-and-Sipondo/ShareSuite/)
- [Magicka] Огонь по своим всегда включён — хаос рождает смешные истории, обратная сторона — раздражение. — [Shacknews](https://www.shacknews.com/article/89356/co-optimized-magicka)
- Важно: у HoloCure, DRG: Survivor и Soulstone официального коопа нет — референс только для меты. — [Gamepressure: DRG:S](https://www.gamepressure.com/newsroom/deep-rock-galactic-survivor-drg-coop-and-multiplayer-explained/za6929)

**К нам**
- Метки v40 — это «крик» DRG; не хватает **ответа-ритуала** без эффекта («Рассвет!» в ответ на метку), который делает связь двусторонней и становится мемом отряда.
- Награды — всем полной копией (DRG); мы пришли к этому сами в v18.1 (сундуки всем) и v42 (караван каждому участнику) — держим как правило.
- «Защити лежащего» (гроб VS) — кооп-момент, которого нет: сейчас лежащий пассивен. Для #42: окна атак Владыки дают время поднять.
- Предметы #151 в группе: не делить лут (RoR2 провоцирует споры) — личные копии или выбор каждому.

## Читаемость в толпе, подача урона, телефон

**Факт**
- [Jonasson и Purho, «Juice it or lose it», GDC Europe 2012] Скучную игру оживляют слоями мелких эффектов: твины, частицы, реакции объектов. — [GDC Vault](https://gdcvault.com/play/1016487/Juice-It-or-Lose), [видео](https://www.youtube.com/watch?v=Fy0aCDmgnxg)
- [Jan Willem Nijman, «Art of Screenshake», INDIGO 2013] Около 30 мелких правок шутера: тряска против выстрела, отдача, взрыв врага при смерти через раз. — [видео](https://www.youtube.com/watch?v=AJdEqssNZ-U)
- [Hitstop] Заморозка 0,05–0,2 с на ударе даёт вес; на каждом мелком попадании делает игру «липкой» — только на значимых ударах. — [Bugnet](https://bugnet.io/blog/how-to-use-hit-pause-to-make-impacts-feel-powerful)
- [Vampire Survivors] Опции выключить вспышки, цифры урона и кровь (1.6): поздние минуты игроки играют без них ради читаемости и FPS. — [Gameranx: патч 1.6](https://gameranx.com/features/id/474222/article/vampire-survivors-version-1-6-patch-notes/)
- [Vampire Survivors mobile] Один палец, плавающий стик; соло в портрете, кооп в ландшафте. — [App Store](https://apps.apple.com/gb/app/id6444525702)

**К нам**
- Сочность в толпе — не тряска на каждом ударе: hitstop и тряска только на событиях (удар Владыки, смена фазы, слияние связки, крит по боссу); фон приглушать (v39/#108 уже приглушили цифры — продолжать).
- Оружие без видимого отклика ощущается «0 урона» (#149, #150): поджог Уголька должен быть виден на враге (огонёк/тлеющий контур), иначе даже рабочий урон не считывается.
- Телефон: один палец, автоприцел, автосрабатывание; любая новая механика, требующая ручного наведения (Растяжка #148), проверяется на телефоне первой.

**Поджог и DoT-артефакты (#150)**
- [Brotato] Горение масштабируется от «стихийного урона» и распространяется на соседей (Snake). — [Burn](https://brotato.wiki.spellsandguns.com/Burn), [Snake](https://brotato.wiki.spellsandguns.com/Snake)
- [Risk of Rain] Gasoline: смерть врага поджигает соседей; Ignition Tank усиливает уже горящее (множитель — по фанатским гайдам, данными игры не подтверждён). — [Gasoline](https://riskofrain.fandom.com/wiki/Gasoline), [Ignition Tank](https://rogueranker.com/ignition-tank-ror2/)
- [DRG: Survivor] Температура копится от попаданий и срабатывает на пороге. — [Temperatura](https://deeprockgalactic.wiki.gg/es/wiki/Temperatura)
- **К нам (#150, замер `pm/ember-probe.mjs`):** фиксированный DoT, не растущий от «Силы» и уровня, к 10-й минуте читается как «0 урона» — урон артефакта должен быть долей удара. Правило «сильнейший поджог заменяет» обнулило Уголёк в огненной сборке (0,0%): слои огня должны складываться, а не конкурировать. Против толпы, гибнущей с 1–2 ударов, DoT работает, только если остаток переносится (перескок жара). Реакция, которая «съедает» статус (Вспышка гасит поджог), должна превращать его в урон. Порог накала (DRG) против ваншотов не набирается — отклонён. Отклик на враге — ступени пламени по доле вложенного урона, а не точки фиксированного размера.

## Практики

### Подход к геймдизайну фич
- [Mark Rosewater, «Twenty Years, Twenty Lessons»] Сначала эмоция, потом механика; «интересно» не равно «весело»; фича, которую все терпят, но никто не любит, проваливается; самый весёлый способ играть должен быть самым выгодным. — [ч. 1](https://magic.wizards.com/en/news/making-magic/twenty-years-twenty-lessons-part-1-2016-05-30), [ч. 2](https://magic.wizards.com/en/news/making-magic/twenty-years-twenty-lessons-part-2-2016-06-06)
- [Sid Meier, GDC 2012] Игра — набор интересных решений; очевидный выбор — не выбор. — [Game Developer](https://www.gamedeveloper.com/design/gdc-2012-sid-meier-on-how-to-see-games-as-sets-of-interesting-decisions), [GDC Vault](https://gdcvault.com/play/1015756/Interesting)
- [MDA, Hunicke/LeBlanc/Zubek] Дизайнер строит механику, игрок проживает эстетику; проектировать от эмоции к правилам. — [PDF](https://users.cs.northwestern.edu/~hunicke/MDA.pdf)
- [Tynan Sylvester, RimWorld, GDC 2017] Игра — генератор историй; в споре выбирать то, что рождает историю. — [Game Developer](https://www.gamedeveloper.com/design/video-how-i-rimworld-i-found-success-through-ridiculous-contrarian-design), [GDC Vault](https://gdcvault.com/play/1024686/-RimWorld-Contrarian-Ridiculous-and)
- [Supergiant, Hades] Смерть двигает историю; игра реагирует на ход забега — «игра меня заметила». — [Game Developer](https://www.gamedeveloper.com/design/how-supergiant-weaves-narrative-rewards-into-i-hades-i-cycle-of-perpetual-death)
- **К нам:** у каждой фичи в Issue — фантазия одной фразой и «что расскажут в Столовке». Проверка Rosewater «самое весёлое = самое выгодное»: сейчас выгоднее брать артефакты, а не новое оружие (#YHT7M3, #D27CT4) — это нарушение правила, а не ошибка игроков.

### Фидбек игроков: сигнал, а не решение
- [Neil Gaiman, правила письма] Когда говорят, что что-то не так, обычно правы; когда говорят, как чинить, обычно нет. — [The Marginalian](https://www.themarginalian.org/2012/09/28/neil-gaiman-8-rules-of-writing/)
- [Rosewater, урок 19] Аудитория хорошо находит проблемы и плохо решает; предложенное решение — указатель, где проблема. — [ч. 3](https://magic.wizards.com/en/news/making-magic/twenty-years-twenty-lessons-part-3-2016-06-13)
- [Mega Crit, Slay the Spire] Отзывы всегда сверяют с метриками; один аргументированный пост ценнее хора «понерфить». — [Game Developer](https://www.gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder)
- [Riot Insights] Опрос — что говорят, аналитика — что делают, наблюдение — о чём не скажут; нужны все три. — [Riot](https://www.riotgames.com/en/work-with-us/disciplines/insights/get-data-informed-on-the-insights-blog)
- **К нам:** это и есть п. 8 WORKFLOW. «Клинок — выпилить» (#149), «связка только 5+5» (#147) — сигналы о проблеме; решение ищем по логам и коду.

### Плейтесты и фокус-группы
- [Valve, Mike Ambinder, GDC 2009] Дизайн — гипотеза, плейтест — эксперимент; важно, что делают, а не что говорят; думать вслух без подсказок; порядок: анкета → личный разговор → групповой (группа якорит мнения). — [PDF](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ValvesApproachToPlaytesting.pdf)
- [Nielsen Norman Group] Пять человек на круг находят большую часть проблем; три круга по пять лучше одного на пятнадцать. — [NN/g](https://www.nngroup.com/articles/why-you-only-need-to-test-with-5-users/)
- [Celia Hodent] Заранее записать, что игрок должен понять; первые плейтесты подсказывают, какая телеметрия нужна. — [Game Developer](https://www.gamedeveloper.com/design/a-quick-ux-lesson-from-gdc-masterclass-teacher-celia-hodent)
- [Games User Research] Обзор методов; минус «думать вслух» — выбивает из погружения. — [GUR](https://gamesuserresearch.com/games-user-research-methods/)
- **К нам:** выпуск = круг фокус-группы. Перед выпуском фичи записываем 2–3 вопроса «что игрок должен понять/почувствовать» и смотрим ответ в логах, а не только в чате; оценку «Легко/Сложно» (v39) собираем до обсуждения в Столовке, чтобы чат не якорил.

### Метрики в roguelite
- [Anthony Giovannetti, GDC 2019, Slay the Spire] С прототипа логировали каждое решение: частота взятия карты и что отдали взамен, доля побед с картой, урон от конкретных врагов; цифры без вопроса бесполезны; правка карты задевает весь архетип. — [GDC Vault](https://www.gdcvault.com/play/1025731/Slay-the-Spire-Metrics-Driven), [видео](https://www.youtube.com/watch?v=7rqfbvnO_H0)
- [Riot] Процент побед нового контента врёт, пока игроки его осваивают — смотреть с поправкой на опыт. — [Riot](https://www.riotgames.com/en/work-with-us/disciplines/insights/get-data-informed-on-the-insights-blog)
- [Valve 2009] Средние скрывают крайние случаи. — [PDF](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ValvesApproachToPlaytesting.pdf)
- [Chris Bateman] Удержание и выручка ничего не говорят о чувствах игрока. — [Game Developer](https://www.gamedeveloper.com/business/the-craft-of-game-design-cannot-be-measured-by-any-metric)
- **К нам:** что мерить по каждому оружию/предмету: частота взятия, частота отказа (уже есть «отказ от оружия N раз»), доля урона по минутам, процент побед со сборкой. Уголёк (#150) найден именно так — строка «Поджог» 0–8/с. Для #147 — урон за 30 с до и после слияния.

### Баланс через симуляцию
- [Joris Dormans, Machinations] Экономику рисуют графом ресурсов и прогоняют до прототипа. — [Game Developer](https://www.gamedeveloper.com/design/the-designer-s-notebook-machinations-a-new-way-to-design-game-mechanics)
- [Machinations] Сотни прогонов, смотреть распределение исходов, а не среднее. — [Machinations](https://machinations.io/articles/what-are-game-simulations-and-why-should-you-care)
- [Google Research, Chimera] Агенты играют миллионы партий и находят перекосы; месяцы ручных тестов сжимаются в дни. — [Google Research](https://research.google/blog/leveraging-machine-learning-for-game-development/)
- [King, 2018] Модель, обученная на ходах живых игроков, предсказывает сложность точнее идеального поиска. — [PDF](https://gwern.net/doc/reinforcement-learning/imitation-learning/2018-gudmundsson.pdf)
- [EA SEED] Боту-тестеру нужна не победа, а человеческое поведение и покрытие. — [arXiv](https://arxiv.org/abs/1903.10545)
- **К нам:** у нас это уже есть — бот «человек» и «умный» (`pm/balance-*.md`). Урок King/EA: калибровать «человека» по живым логам (живой владелец сильнее среднего, #LPPCGK); урок Machinations: смотреть распределение, а не средний процент побед.

### Итерации волнами
- [Valve 2009] Данные рано и часто, итерации постоянно. — [PDF](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ValvesApproachToPlaytesting.pdf)
- [Experimental Gameplay Project] Прототип за 7 дней или меньше; если в прототипе не весело, полировка не спасёт. — [Game Developer](https://www.gamedeveloper.com/game-platforms/how-to-prototype-a-game-in-under-7-days)
- [Mega Crit] Еженедельный цикл: данные → правка → перепроверка, включая откат неудачных правок. — [Game Developer](https://www.gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder)
- [Supergiant, Hades] Около двух лет раннего доступа: ядро рано, остальное вместе с сообществом. — [GameDaily](https://www.gamedaily.biz/?p=588)
- [poncle, Vampire Survivors] Ранний доступ как обещание частых обновлений. — [NME](https://www.nme.com/features/vampire-survivors-creator-luca-galante-talks-quitting-his-job-to-fulfil-his-promise-3153107)
- **К нам:** каждая волна фичи — отдельный выпуск, который сам меняет ощущение (как #42 «Арена наша»), и заранее назначенный откат, если фокус-группа его не почувствовала.

## Наши выводы (по выпускам)

- **v39** — наблюдение за союзником после падения, Владыка и предупреждения поверх толпы, оценка сложности только участниками. Видимость финала улучшили, но бой не изменился: #42 переписан как бой.
- **v40** — чат комнаты, метки «Сюда / Нужна помощь / Собираемся», «Гиблая топь», вход в идущий забег. Метки — это «крик» DRG; ответа-ритуала пока нет.
- **v41** — Тотем спасения (первый слот реликвии), облики за достижения (только в лобби), меньше повторов нового оружия. Первый шаг к предметам (#151) и косметике (#19); облик не виден в бою.
- **v42** — караван дальше и опаснее с наградой каждому участнику, нарисованная повозка, чистый взмах клинка. Подтверждено ещё раз: награда — всем полной копией.
- **Сквозное по живым логам (`pm/PLAYTESTS.md`):** сильный соло побеждает «легко» и убивает Владыку за 8–20 с (#32FKER, #K2XALB), группы тонут в пачках финала (#9FKPYY) — финал не бой ни для кого (#42). Игроки массово отказываются от нового оружия в пользу артефактов (до 18–19 отказов) — выгодное не совпадает с весёлым. Пассивки без своей сборки (Уголёк, Клевер в v13) — пустой слот; лечили боевым эффектом, Уголёк снова всплыл (#150).
- **Сигналы Столовки 2026-12-04:** Растяжка «трудно нанести урон» (#148), Клинок и его связки «не работают» (#149), связка 3+3 проседает (#147) — все три по образцам жанра указывают на доставку урона и момент слияния, а не на голые числа.
