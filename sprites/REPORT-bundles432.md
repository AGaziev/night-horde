# Свёртки Свечника и будники · #432

[Атлас](out/bundles432.png) · [Порядок кадров](out/bundles432.json) · [Проверочный лист](shots/bundles432-check.png) · [Сборщик](build_bundles432.py)

## Приёмка

| Критерий | Результат |
|---|---|
| Формат | PNG 512×32 px, 16 клеток 32×32 в порядке брифа. Записанные PNG и JSON проверены повторным чтением. |
| Альфа и край | Альфа строго 0/255. Все непрозрачные пиксели на границе с прозрачным фоном по четырём сторонам имеют цвет контура `#151320`. Минимальное поле 1 px, у свёртков 2 px. |
| Палитра | 17 непрозрачных цветов, максимум 8 на клетку. Использованы крафт, лён, тёмное дерево, железо, костяной и пепельный воск, оранжево-янтарное и тёплое белое пламя. Запрещённых насыщенных цветов и чистого золота нет. |
| Свёрток 00–03 | Общий габарит 28×17 px и одинаковое положение в клетке. В 00–02 бумага совпадает вне накладных деталей. В 01 ровно 7 изменений в зоне разрыва бечёвки, из них 3 оранжевых уголька, печать совпадает с 00. В 02 бечёвка снята, воск стекает. В 03 бумага разложена вокруг тёмной середины под предмет. |
| Табличка 12–13 | Габарит 26×22 px. Меняются 110 пикселей внутри углубления, дерево и гвоздик совпадают. |
| Свеча 14–15 | Воск, фитиль и железный подсвечник совпадают попиксельно. Меняются 16 пикселей в зоне дымка и пламени над свечой. |
| Пламя 08–11 | Высота последовательно 11, 15, 19 и 23 px, у всех нижняя непрозрачная строка — `y = 29` при счёте от нуля. |
| Воспроизводимость | Повторный запуск дал побайтно те же атлас, JSON и проверочный лист. SHA-256 всех 97 ранее существовавших файлов в `out/`, включая `manifest.json` и `preview.png`, совпадает с исходным. |

## Читаемость

На проверочном листе сверху идут цветные ряды 16, 32 и 64 px на `#151827`, затем серый ряд 32 px, цветной ряд 32 px на `#2a2e44`, серый ряд 16 px и раскадровка свёртка 00–03 в 64 px. Проверены ряды в фактических размерах и края в увеличении ближайшим соседом. Индексы вынесены под клетки.

Диски всех четырёх печатей шириной 19 px до уменьшения. При 16 px читаются следующие признаки.

| Печать | В цвете и в сером |
|---|---|
| 04 Копоть | Тёмный пепельный диск со спиралью. |
| 05 Свеча | Светлый костяной диск с тёмным вертикальным оттиском. Медиана яркости без контура при 16 px — 220 из 255 против 148 у Копоти. |
| 06 Пламя | Более тёмный по сравнению со Свечой оттиск-язычок и отдельный огонёк над диском. |
| 07 Звезда | Самый светлый диск, оттиск-крест и отдельные искры. При 16 px крест сжимается до центрального тёмного знака, печать опознаётся по светлоте и боковой искре. |

## Сборка

`python3 build_bundles432.py` из `sprites/`, проверено на Python 3.9.6. SHA-256 атласа — `ffb107d52f681c173b74fa2efa68e3e7518d3a6c5c3011b7b9957549788d3dee`.

Пять листов созданы встроенным ImageGen с прозрачным фоном. Сборщик берёт пиксели с исходной сетки ближайшим соседом, ограничивает цвета по материалам, замыкает контур и совмещает повторно используемые слои. У небольшой печати усилен край, у звезды уточнён оттиск 3×3. Искры, разрыв бечёвки и дымок подогнаны к сетке 32 px. Стиль сверен с `shop139.png`, `campfire.png`, `icons.png` и листом проверки shop139 из его рабочего дерева.

| Исходник ImageGen | Содержимое |
|---|---|
| [Бумага](_generated/bundles432_paper.png) | Закрытый свёрток и развёрнутые клапаны |
| [Воск](_generated/bundles432_wax.png) | Четыре печати по редкости |
| [Пламя](_generated/bundles432_flames.png) | Четыре пламени по редкости |
| [Табличка и свеча](_generated/bundles432_board.png) | Деревянная бирка и свеча с подсвечником |
| [Накладные детали](_generated/bundles432_overlay.png) | Бечёвка, плавящийся воск, пламя свечи и дымок |

Правила репозитория исключают `_generated/` и `shots/` из обычного списка изменений Git. PNG-исходники и проверочный лист сохранены в этих папках.

<details>
<summary>Промпты ImageGen</summary>

Общая часть для первых четырёх листов

```text
Use case: stylized-concept. Production source for original Night Horde dark medieval fairy-tale game
sprites. These are native low-resolution hand-clustered pixel art with squared staircase steps, enlarged
by nearest neighbor. Orthographic, very simple chunky color clusters, single near-black #151320 outline,
top-left lighting. Transparent actual alpha background, no cast shadows, glow, text, canvas texture,
presentation frame, or gradients. Match the provided visual style references, ignore their layout and do
not copy any of their subjects.
```

`bundles432_paper.png`

```text
Draw a single game asset sprite source with TWO isolated depictions of the same squat bulky medieval
package on a HORIZONTAL 2-column evenly spaced sheet. Each panel has its own generous transparent margin
and no separator. Center left at x=25%, center right x=75%, both y=50%. Wide 3:2 sheet; both subjects
have exactly the same wide rectangular (about 1.4 times wider than tall) overall size and matching
shallow 3/4 camera angle. Left object: a chunky slightly diagonally tilted rectangular parcel in folded
coarse kraft paper, plain completely bare paper, no rope or seals; bold folded corners, clear top and
front and right faces; warm light tan top plane and darker right side, a couple of broad diagonal
creases. Right object: precisely that parcel with the paper entirely unfolded, empty dark brown center
where an item could appear, 4 thick broad paper flaps splayed left, right, forward and behind, staying in
a compact wide rectangle; torn kraft folded folds, chunky and recognizable. Paper swatches #a8977a
#6e6250 #cdbf9f. Make each individual whole silhouette as if drawn with only 27 pixels in its widest
dimension. Transparent empty margins around both objects. Do not depict any side by side smaller
duplicates.
```

`bundles432_wax.png`

```text
Draw one transparent pixel-art master sheet of four wax seal rarities, on a perfectly even SQUARE 2×2
grid with almost empty gutters. Center each subject in its quadrant, each with a large transparent
margin, no visual grid lines, no captions. All four are round, front-on, non-perspective traditional
richly embossed medieval molten wax seals, with a chunky slightly uneven circular outer lip and very
simple large, readable deep dark silhouette impression in their centers. Their disc diameter must be the
same; simulate an authentic native 19 pixel diameter disc, 1 pixel dark outline. Do not confuse with
coins. Top left: dark ash-gray wax (#8d92ad #5f6378), with a simple bold ash spiral inside. Top right:
clearly much lighter bone ivory (#e8dcc0 #a8977a), narrow dark full taper candle stamped inside (a long
straight upright candle with a tiny flame dot). Bottom left: orange wax (#ff8a3d #b85a1f #ffc27a), center
stamped with a broad flame teardrop and tiny other small living fire flickering ABOVE disc. Bottom right:
warm almost-white wax (#fff4e0 #d9c9a8), central stamp a simple small jet-dark plus cross with short
cardinal arms and a few tiny star sparks just around the disc. Need generous gutters, especially between
top and bottom; strongly distinct stamp silhouettes and lightness. All discs perfectly separate, no
objects other than these four wax seals.
```

`bundles432_flames.png`

```text
Draw a SQUARE 2×2 grid of four isolated original magical flame sprite sources on genuine transparency.
Center each subject in its quadrant, keep large transparent gutters, no separators, no captions, no
duplicated subjects. Flames are free-standing upright with a broad grounded flatish bottom like an icon
for a flame that rises out of a parcel, NO FUEL, NO WOOD, no base, no candle, no campfire logs. Each has
bold dark enclosing pixel staircase contour. Top left: low smoky ash-gray flame (#8d92ad, #5f6378), small
squat dense wisps/lobes connected, native 11 pixels high, visibly wider than tall. Top right: pale warm
ivory simple steadier single smooth tongue (#e8dcc0 #a8977a), 15 pixels high, tapering to a clear tip.
Bottom left: rich warm orange two distinct tongues that join at the bottom, one taller and one shorter,
orange shell and pale amber heart (#ff8a3d #b85a1f #ffc27a), about 19 pixels tall. Bottom right: warm
almost-white graceful taller flame with a separate little four-point cross spark top right, no blue
(#fff4e0 #d9c9a8 #a8977a), 23 native pixels tall overall. Readable simple organic shapes, avoid detached
specks except star cross. Only the four flames, 1 per quadrant.
```

`bundles432_board.png`

```text
Draw a single transparent pixel-art sprite source sheet with two objects side by side in TWO evenly sized
columns, each center x 25% / 75% respectively, y 50%, each with generous empty space around each. Left: a
single dark walnut wooden medieval tag, flat strictly front-facing like a game quest board icon. A wide
squat landscape rectangle with slightly chipped clipped corners, around 26 art pixels wide by 22 high,
dark flat broad face #4a3b2c, warm worn bevel #6b5640, one small dark iron nail capped with a tiny silver
highlight at top center (inside upper edge). In the very center sits a clearly visible EMPTY shallow
circular dark thumbprint-like recess with a thin lit bevel, middle as dark as charcoal, recess about
12–14 art pixels wide. 2 calm wood grain accents max. No wax or symbols. Right: one tall unlit bone-ivory
wax taper (#e8dcc0 #a8977a), with a small black standing wick clearly visible, two thick opaque wax
drips, in a low simple wrought iron pedestal saucer holder. Shallow foot & dish, compact iron loop handle
on right optional; materials bone ivory and cool muted ash gray iron. Candle+holder 22 art pixels tall,
taller than wide; centered vertically, zero smoke, zero glow and zero flame, no extras. Make the two
things isolated from one another and stylized compact.
```

`bundles432_overlay.png`

```text
Use case: stylized-concept. A production source sheet of four tiny separate sprite overlay components,
original low-resolution pixel art for the Night Horde dark medieval fairy-tale game. Follow the style and
palette of supplied sprite references. SQUARE 2 by 2 grid with a single component in each quadrant,
centered, very generous empty gutters, no separators. Actual transparency, isolated, crisp flat opaque
nearest-neighbor pixels, almost-black clean keylines, top-left lighting, no glow, no shadow, no text. Top
left, ONLY the cross of dark flax twine for tying a shallow rectangular 3/4-view parcel, no parcel or
supporting surface: two crossing strips of 2 to 3 pixels each, one follows the visual diagonal \ gently,
from far upper-left to near lower-right, the other at the opposite diagonal from upper-right to
lower-left, so a four-armed squat tilted X, about 23 native pixels across and 15 high. The ends equal in
balance, flat undamaged, dark linen tan highlights (#7a6a52) on brown, no loops and no wax. All negative
spaces transparent. Top right, an unmarked melting puddle/droplet of bone-ivory sealing wax, front-facing
from slight above, apparently flowing DOWN from a broad round wax puddle across a vertical surface into a
single pointed round drip, chunky seven native pixels wide and about 9 tall, use #e8dcc0 #a8977a. No
surface, no reflection, no fire there. Bottom left, a tiny SINGLE orange-amber teardrop flame for a
candle wick, five native pixels wide and seven tall with an orange rim #ff8a3d and soft pale orange heart
#ffc27a, completely isolated with no wick or candle and no fuel. Bottom right, one tiny bent ashy smoke
wisp like a stepped short S for a recently snuffed candle, from two to three pixels in its bright cool
ash gray core, isolated, only dark keyline and muted #8d92ad #5f6378.
```

</details>
