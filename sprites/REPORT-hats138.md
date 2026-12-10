# Шапки за редкие достижения · Issue #138, редакция 2

Шесть новых лент **256×64 px**, по четыре клетки **64×64** при **6 fps**.
Якорь каждой ленты — **[32,60]**, середина нижнего ряда силуэта.
Координаты отсчитываются с нуля. Цвета посчитаны вместе с контуром.

| Лента в `out/` | Цветов | Силуэты кадров 0–3, Ш×В, px | Нижние строки | Анимация |
|---|---:|---|---|---|
| `hat_crown.png` | 5 | 38×17, 38×17, 38×17, 38×17 | 60, 60, 60, 60 | Искра проходит по пяти зубцам. В центре тёмный камень. |
| `hat_horns.png` | 6 | 50×22, 50×22, 50×22, 50×22 | 60, 60, 60, 60 | Кадры 0–2 совпадают. В кадре 3 загорается красная руна. |
| `hat_feather.png` | 5 | 40×25, 40×27, 40×25, 40×25 | 60, 60, 60, 60 | Перо колышется, высота кончика меняется на 2 px. |
| `hat_banner.png` | 5 | 30×52, 34×50, 33×50, 33×50 | 60, 60, 60, 60 | Терракотовый вымпел поднимается и опускается. |
| `hat_halo.png` | 5 | 38×15, 38×15, 38×15, 38×15 | 60, 60, 60, 60 | Блик обходит эллипс по четырём сторонам. Внутренность кольца прозрачная. |
| `hat_hood.png` | 5 | 37×34, 37×34, 38×35, 38×34 | 60, 60, 60, 60 | Загнутый кончик качается. Серебряная брошь остаётся на передней стороне. |

Во всех 24 клетках **25 цветов суммарно**, альфа **0/255**, контур
**1 px** цвета `#1b1424`, поле от края клетки **от 3 px**.
Ширина силуэтов в масштабе 0,5× — 15–25 px.

## Посадка на героя

Точки `(x,y)` в клетке 96×96 сохранены в [out/hat-anchors.json](out/hat-anchors.json).
Каждый шаг размечен по исходному листу героя с увеличением. Для Стража точка
лежит на шлеме перед плюмажем, для Ведьмы — на тулье, для Следопыта — на
капюшоне, для Алхимика — над маской на шляпе. У Копейщицы точку определяет
линия лба под волосами. На кадре «пал» якорь задан сбоку на y=90.

| Герой | Шаг 0 | Шаг 1 | Шаг 2 | Шаг 3 | Пал | Δy нимба в шагах 0–3 |
|---|---|---|---|---|---|---|
| knight | (55,22) | (54,22) | (53,19) | (52,25) | (91,90) | −22, −22, −19, −19 |
| witch | (47,21) | (48,21) | (49,21) | (46,21) | (91,90) | −21, −21, −21, −21 |
| ranger | (53,20) | (53,20) | (53,21) | (49,20) | (4,90) | −20, −20, −21, −20 |
| herald | (45,17) | (45,17) | (45,17) | (43,17) | (4,90) | −17, −17, −17, −17 |
| smith | (49,16) | (52,16) | (49,16) | (49,16) | (91,90) | −16, −16, −16, −16 |
| stormcaller | (58,19) | (58,19) | (57,19) | (55,19) | (91,90) | −19, −19, −19, −19 |
| alchemist | (48,18) | (49,18) | (44,18) | (43,18) | (91,90) | −18, −18, −18, −18 |
| spearmaiden | (62,29) | (63,29) | (62,28) | (66,29) | (4,90) | −21, −21, −20, −21 |

Для интеграции нимба прибавьте Δy к общей точке шага. Смещение даёт три
пустые строки между кольцом и отмеченной макушкой. Копьё Копейщицы проходит
перед кольцом. Лист проверки рисует нимб и слетевшие шапки перед отрисовкой
героя, поэтому его спрайт закрывает пересечения с оружием и краем тела.
Для всех шести шапок вылет за край клетки в позе «пал» укладывается в
половину ширины силуэта.

На [листе проверки](shots/hats138-check.png) есть все 24 фазы в 1× и 3×
на `#1b2420`, восемь героев по пять кадров в 2×, чёрные силуэты на светлом
фоне и толпа из восьми героев в 1×. Для всех 48 сочетаний «герой × шапка»
сопоставлен кадр 0 в масштабе 0,5× и 2×. Крупные планы 4× показывают
посадку на каждом герое в кадрах 0 и 3. Проверка сделана на листе
композиции спрайтов.

## Исходники и воспроизведение

Встроенный ImageGen сгенерировал шесть прозрачных листов 2×2.
Оригиналы лежат в `_generated/`: `hats138v2_crown.png`,
`hats138v2_horns.png`, `hats138v2_feather.png`, `hats138v2_banner.png`,
`hats138v2_halo.png`, `hats138v2_hood.png`.

`python3 build_hats138.py` из `sprites/` выделяет основной силуэт кадра
по альфе, переносит его ближайшим соседом на сетку арта, приводит к палитре,
закрепляет контур и выравнивает низ. Для пера, знамени и капюшона сетка
привязана к основанию. Фазы вымпела перенесены в порядке 0, 1, 3, 2.
У рогов и нимба форма закреплена по первому кадру, а световые акценты
перенесены из соответствующих фаз исходников. Метаданные лент лежат в
[out/hats138.json](out/hats138.json).

Для сборки нужны шесть исходников ImageGen и восемь существующих
листов героев. Исходники и PNG проверки находятся в каталогах,
исключённых правилами Git проекта. При переносе комплекта их следует
включить вместе со скриптом и лентами.

Два запуска `python3 build_hats138.py` с `PYTHONHASHSEED=138` и
`PYTHONHASHSEED=308` дали одинаковый SHA-256 у всех девяти выходных
файлов: шести лент, двух JSON и PNG проверки.

<details>
<summary>Промпты ImageGen</summary>

Use case: stylized-concept. Production pixel-art wearable sprite sheet for original dark night fairy-tale action game. A square with exactly FOUR isolated copies of the SAME item in an evenly spaced 2×2 grid, top-left then top-right then bottom-left then bottom-right. All images fully inside their quadrants with generous transparent padding. True transparent background including any interior holes, no floor, shadows, text, letters, grid lines, guides, HUD, figures or extra objects. Pixel art as if drawn pixel by pixel at the final game dimensions then enlarged using nearest neighbor. Crisp chunky flat-color banded shading, no gradients, dithering, grain, or antialiasing. Side/top three-quarter view facing right, light upper left.

- **crown** — One-pixel-equivalent dark near-black plum #1b1424 outline, exact restricted material colors #c99a3b #7a5520 #3a2a5c #ffe8a0. Keep each copy registered to the midpoint on its flat central lower brim. Make stationary shapes and features identical between the copies, just animate the explicitly indicated change. A low wide circlet of antique medieval gold, exactly FIVE substantial triangular teeth, clear dark purple faceted jewel permanently centered on the front band. Target art size 38×17 px. Animate ONE tiny bright yellow specular glint at a different tooth in every panel: left, middle-left, middle-right, right. Identical silhouette, base and gem in all panels.
- **horns** — One-pixel-equivalent dark near-black plum #1b1424 outline, exact restricted material colors #e8dcc0 #a8946c #5a5a68 #d0342c #521f27. Keep each copy registered to the midpoint on its flat central lower brim. Make stationary shapes and features identical between the copies, just animate the explicitly indicated change. A broad low hemispherical gunmetal helmet with TWO symmetrical recurved ivory horns growing sideways and curling up and inward. Width approx 50 and height 22 at game resolution. Small clear eye-shaped rune centered in dark burgundy on front in phases 0,1,2. In phase 3 ONLY, make the same rune bright red. Absolutely identical outline/helmet in all frames.
- **feather** — One-pixel-equivalent dark near-black plum #1b1424 outline, exact restricted material colors #2c3a6e #4a5c9e #f4f4f0 #b8c4d0. Keep each copy registered to the midpoint on its flat central lower brim. Make stationary shapes and features identical between the copies, just animate the explicitly indicated change. A soft low muted indigo beret with exactly one long bone-white feather sweeping back toward upper left. Slightly asymmetrical, feather rooted in the rear seam. At game resolution full silhouette 40×26. Keep all beret artwork and feather base very precisely static across the four phases. The very feather TIP briefly rises one pixel then sinks one pixel, with middle phases for a smooth idle loop.
- **banner** — One-pixel-equivalent dark near-black plum #1b1424 outline, exact restricted material colors #8a92a0 #4c525e #b8562e #e08a50. Keep each copy registered to the midpoint on its flat central lower brim. Make stationary shapes and features identical between the copies, just animate the explicitly indicated change. A narrow dark steel open-faced helmet with slightly curved brim and one tall thin straight vertical metal mast firmly socketed into its top, small burnt-orange tapered pennant streaming to the right from high up on the mast. Very tall profile, full silhouette 34×50 at game resolution. Same helmet, socket and mast in every panel. Flag actively flutters gently between raised, level and lowered tip across 4 phases. Everything connected, no ribbons or stray elements.
- **halo** — One-pixel-equivalent dark near-black plum #1b1424 outline, exact restricted material colors #fff4c0 #ffd66a #b08a2a #a8946c. Keep each copy registered to the midpoint on its flat central lower brim. Make stationary shapes and features identical between the copies, just animate the explicitly indicated change. A single thin hollow horizontally elongated golden oval ring hovering alone, drawn as a shallow isometric elliptical band, broad negative space opening, width 38 and height 15 native game pixels. Uniform thin stroke, no enclosing disc, no crown. Thin ink edge on inner and outer perimeters. Ring outline and base strictly identical. One visibly bright short cream-yellow specular arc moves around the ring, along front left, front right, back right, back left in successive four phases. Do not draw any off-ring highlights.
- **hood** — One-pixel-equivalent dark near-black plum #1b1424 outline, exact restricted material colors #3a3440 #5c5466 #9a8fb0 #c8c8d0. Keep each copy registered to the midpoint on its flat central lower brim. Make stationary shapes and features identical between the copies, just animate the explicitly indicated change. A dark charcoal-purple bent reaper cowl / pointed cap tall silhouette, unmistakably hooked backwards (left) at the pointed top, ragged bottom edge, selectively shaded cloth folds and restrained dusty-purple trim. A tiny silver crescent sickle brooch fixed on its front right near the brim. Hood only, empty cloth, no head, no large black face hole. Width 38 height 34 game pixels. Hood base and brooch stay pixel aligned. Only the crooked tip sways by around one native pixel each of four phases.

</details>
