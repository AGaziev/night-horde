# Атлас иконок оружия и артефактов · #121

[Атлас](out/icons.png) · [Порядок клеток](out/icons.json) · [Проверочный лист](shots/icons121-check.png)

Лента **1152×32 px** содержит 36 клеток 32×32 в порядке брифа. В атласе 23 непрозрачных цвета, максимум 10 в одной клетке. Альфа строго 0/255. Максимальная сторона силуэта каждой иконки укладывается в 24–28 px. Отступ по всем сторонам каждой клетки не меньше 2 px.

Подкова и Клевер перенесены из существующих PNG. Для каждого непрозрачного пикселя выбран ближайший цвет общей палитры. Координаты пикселей и альфа совпадают с исходниками.

## Различимость в HUD

На [проверочном листе](shots/icons121-check.png) сверху вниз идут три сетки на фоне `#1b1d26` — цвет в 16 px, цвет в 32 px и градации серого в 16 px. Индексы расположены под клетками. Уменьшение выполнено ближайшим соседом.

| Сравнение на 16 px | Признак в градациях серого |
|---|---|
| 05 Гроза / 32 Грозовая катушка | Широкая туча с разрядом снизу / узкая стойка с витками и искрой сверху |
| 09 Иней / 28 Ледяное сердце | Шесть лучей / сплошной сердцевидный кристалл с острым низом |
| 12 Пламенный след / 27 Уголёк / 04 Ореол / 34 Пепельная печать | Высокое пламя на горизонтальной полосе / низкий камень с трещиной / кольцо с просветом / сплошной диск с оттиском |
| 29 Подкова / 20 Магнит | Открытые концы сверху / плоские полюса снизу |
| 01 Клинок / 02 Ножи / 03 Хоровод / 13 Копьё | Изогнутый клинок с гардой / веер из трёх лезвий / круг из трёх частей / длинное прямое древко с небольшим наконечником |
| 31 Гранёная линза / 15 Призма | Вертикальный ромб / треугольник с расходящимися лучами |
| 18 Крепость / 28 Ледяное сердце | Гладкие округлые доли и цельный блик / неровное плечо, гранёный край и угловатые светлые плоскости |
| 17 Спешка / 25 Песочные часы | Круглый циферблат с боковым крылом / широкие горизонтальные перекладины и узкая талия |

У Капкана (10) видны раскрытые овальные челюсти, нажимная пластина и цепь. На 16 px цепь и отдельные зубцы мельче основной формы.

## Исходники и сборка

34 новых мотива созданы встроенным ImageGen на прозрачных листах. Общий запрос задавал крупные пиксельные кластеры, тёмную окантовку, свет сверху-слева, общую палитру и свободные промежутки между предметами. В ячейках использованы мотивы брифа. Для Эха выбран колокол, для Остроты — точильный камень с бликом, для Противовеса — гиря, для Уз — два сцепленных звена.

| Лист ImageGen | Индексы по строкам |
|---|---|
| [Оружие 00–05](_generated/icon121_weapons_a.png) | 00–02 / 03–05 |
| [Оружие 06–11](_generated/icon121_weapons_b.png) | 06–08 / 09–11 |
| [Оружие 12–15](_generated/icon121_weapons_c.png) | 12–13 / 14 и первый вариант 15 |
| [Призма](_generated/icon121_prism.png) | 15, дополнительный запрос на более широкие лучи для HUD |
| [Артефакты 16–21](_generated/icon121_passives_a.png) | 16–18 / 19–21 |
| [Артефакты 22–27](_generated/icon121_passives_b.png) | 22–24 / 25–27 |
| [Артефакты 28, 31–35](_generated/icon121_passives_c.png) | 28, 31, 32 / 33–35 |

Сборка из `sprites/` — `python3 -B build_icons121.py`. Скрипт использует PNG-кодек, поиск связных компонент и масштабирование из `build_sprites.py`. Пиксели выборки округляются в общую палитру, края новых иконок обведены непрозрачным тёмным пикселем. Древко Копья выровнено по сетке выборки 16 px.

Формат, порядок, альфа, цвета и отступы проверены по записанному атласу. SHA-256 всех 66 ранее существовавших файлов `out/`, включая `manifest.json` и `preview.png`, совпадают с исходными.

<details>
<summary>Запросы к ImageGen для воспроизведения</summary>

Общая часть для листов

```text
Create a production sprite SOURCE SHEET for ONE game icon atlas, dark medieval nocturnal fairy-tale RPG. Transparent RGBA background everywhere, actual clear alpha including smooth empty gutters, no backdrop. Exact #151320 #4e4b62 #81879d #c5cfdb #80521f #c99643 #f5d68a #942d27 #d85e28 #ff9c42 #34638c #66a6cd #b8e5f1 #244e34 #2f8548 #76be74 #45305a #825bac #be95db #472a29 #9b6244 #d33b4d #f6f2e7 shared palette as a guide. Pixel art like a real native 32x32 low-res videogame icon enlarged with nearest-neighbor; visibly chunky square pixels, meaningful bold solid clusters with 3-tone shading, crisp deep near-black tiny outline, bright upper-left light and dark bottom/right. No antialias, blur, shadows, text, numbers, labels, borders, panel backgrounds, flair, extra objects, or shared elements between cells. Each icon separate, silhouette exaggerated to read when reduced to 16x16, minimal texture. Give each icon large empty transparent margins between it and others. Exact requested grid, evenly spaced; centers precisely at column and row midpoints of equal cells. Fill approximately 65–75% of each cell's smaller dimension. Visual target is hand-pixeled collectible inventory sprites, legible at thumbnail sizes.
```

Иконки на листе `icon121_weapons_a.png`

```text
3 columns and 2 rows, exactly six icons. TOP left to right: (0) cyan-white four-point star spark, lopsided short comet streak to lower-left, bright solid star head; (1) ONE short and slightly curved steel saber rising diagonally from lower left to upper right, small distinct guard and brown grip, broad curved blade; (2) exactly three steel throwing knives in a separated diagonal fan, centered low-left grips with separated blade tips arrayed toward upper-right, all three full knives. BOTTOM left to right: (3) exactly three little silver edged blades revolving clockwise to make a circular orbit, visibly open transparent center and three radial interruptions, avoid a ring of tiny dots; (4) one thick circular golden-orange fiery halo ring, transparent center, unmistakable luminous O with two or three chunky flames on rim and no central object; (5) dark gray scalloped thundercloud that fills upper half with single broad yellow angular lightning bolt striking down from underneath. No labels.
```

Иконки на листе `icon121_weapons_b.png`

```text
3 columns and 2 rows, exactly six icons. TOP left to right: (6) round-potion flask, short neck and cork, filled with muted emerald-green poison, one green droplet outside it; (7) curved crescent crescent-moon steel sickle, broad semicircular blade hook, wooden handle extending toward bottom left; (8) round nearly-black bomb with compressed central dark purple-gray shape lit by upper left steel-blue highlight for visibility, a bent burning fuse and orange spark above-right. BOTTOM left to right: (9) exactly six broad icy crystalline rays forming a light-blue snowflake, flared thick diamond points, stark spiky radial silhouette, no ring; (10) open steel bear trap seen from above in 3/4, two semicircular rows of open heavy serrated steel jaw teeth around pressure plate, attached short chain and short anchor spike trailing lower right, wide oval silhouette; (11) upright forged steel hanging lantern with distinct top loop, strong warm yellow bright fire behind bars, squared chimney and frame. No labels.
```

Иконки на листе `icon121_weapons_c.png`

```text
2 columns and 2 rows, exactly four icons. TOP left to right: (12) one upright orange tongue of flame rising off a VERY wide, thin horizontal trail of glowing coals that extends well to both sides of the flame, no ground or smoke; (13) diagonal from lower left to upper right, one medieval spear, long linear wooden shaft and silvery leaf-shaped spearhead with steel ridge, no guard. BOTTOM left to right: (14) heraldic ward shield in large pointed drop shape, broad at shoulders, side rim, a bold geometric protection rune on violet face, no letters; (15) physical colorless icy-glass triangular optical prism, viewed clearly as triangular not a diamond; one solid white ray entering from left and exactly two short diverging solid exit rays in orange and blue to right; all 3 ray segments thick enough to read as silhouette extensions. No labels.
```

Иконки на листе `icon121_passives_a.png`

```text
3 columns and 2 rows, exactly six icons. TOP left to right: (16) clenched metal gauntlet fist in 3/4 with distinct four blocky armored knuckles, silver-gray; (17) an upright round brass pocket stopwatch with dark face and bold white hand and a single short pale speed wing or streak on the LEFT, crown visible at top; (18) traditional rounded cardiovascular heart pictogram with two smoothly curved lobes and rounded tapered point, strong scarlet red, small specular highlight upper left, completely smooth inflated surface. BOTTOM left to right: (19) one leather ankle boot, toes pointing left, cream wing attached to rear right heel spreading up to the right; (20) a single upside-down U-shaped horseshoe magnet with the U arc on TOP, both SILVER flat-ended pole tips pointing DOWN, red body, one or two modest pale blue sparks between the poles; (21) concentric concentric expanding purple shockwave rings with clear gaps and a bright dot at center, seen shallow perspective, two or three thick elliptical wave arcs. No labels.
```

Иконки на листе `icon121_passives_b.png`

```text
3 columns and 2 rows, exactly six icons. TOP left to right: (22) bold readable green medical plus cross with a little green leaf forming one attached external tip, soft light green highlights; (23) blocky angled purple-gray rectangular whetstone with a knife edge across it and one prominent pale star glint at upper right, distinguishable from a free flying comet; (24) one warm brass heavy bell opening downward with strong lip and clapper, two compact distinct sound arcs one on each side. BOTTOM left to right: (25) narrow waisted upright sand hourglass in dark brown wood frame, very wide flat top and bottom rails with huge transparent gaps outside the pinched glass; warm gold sand in glass; (26) steel-gray chainmail shirt in front silhouette, short sleeves, neck hole, several rows of light and dark large metal rings/clusters; (27) a low asymmetric faceted dark coal ROCK, roughly trapezoidal, mostly black rock with two bright big orange glowing cracks and a TINY tongue of flame (less than 20 percent height). No ground, wide base trail, flame silhouette, halos or labels.
```

Иконки на листе `icon121_passives_c.png`

```text
3 columns and 2 rows, exactly six icons. TOP left to right: (28) a chunky pale blue ICE CRYSTAL HEART silhouette, heart notch on top clearly retained, bottom sharply pointed and left and right contour visibly faceted and stepped with sharp slightly asymmetric shard tip sticking up from one shoulder; prominent broad angular frost facets; (31) a single tall violet cut crystal gemstone LENS, four-corner RHOMBUS silhouette with sharp top and bottom and pointed left and right shoulders, large alternating facets; no light rays; (32) vertical copper spiral wire wound visibly around a short insulated steel shaft, copper spool silhouette with thick stacked horizontal copper coils across its middle and one tiny blue spark directly above its pin; no cloud. BOTTOM left to right: (33) upright HEAVY dark forged iron hanging scale WEIGHT with a distinct thin circular empty carrying ring and a dense broad flat-bottom trapezoid weight body; no numbers; (34) vertically oriented asymmetrical red-brown wax stamp seal MEDALLION, flattened circular irregular solid-opaque wax disk with broad embossed central dark ancient diamond pictogram in the wax and one corner of its broken edge with subtle bright ember rim, no flames, no outer ring hole, no tail; (35) exactly two thick interlocked warm golden chain links, angled from bottom-left to top-right, both with big see-through openings and distinct interlock. No labels.
```

Итоговая Призма использует ту же общую часть с указанием одной квадратной клетки вместо сетки.

```text
Generate ONE isolated optical prism icon, centered. The exact silhouette is a broad horizontal bar of light from the left, broken by a big equilateral triangular (flat base) glass prism in the center, then a clearly visible Y fork of exactly TWO straight beams to the right, one bright orange above, one pale cyan below. Make each of THREE beam strokes as broad as FOUR art pixels at the native 32 px scale and each at least SIX art pixels long. Leave big transparent space between outgoing beams. Rays must read at actual 16px as extensions to the silhouette. Use blocks or stairs of color, no transparency on the beams themselves. The pale blue glass triangle fills just 36% of the width and has a crisp bright front and dark blue sides, three broad flat facets. Include adapted near-black thin keylines around the whole composition. The object spans 78% of the canvas width. Transparent background. NO label or secondary icon.
```

</details>
