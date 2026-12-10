# Ловушки по фактическому радиусу · #120

## Круг 2

| Лента | Размер | Кадры | Цвета | Альфа | Поле по кадрам, px | `bodyRadius` | Замер по PNG |
| --- | ---: | ---: | ---: | --- | --- | ---: | --- |
| `trap_jaw` | 480×160 | 3 | 11 | 0/255 | 9 / 37 / 8 | 68 | Внешний край стальных дуг в кадре 0 на 67,72–67,99 px. В кадре 1 на 36,59–40,21 px по дугам с укороченной вертикальной осью. Сомкнутая пара с шарнирами занимает 140×18 px без искр. |
| `trap_mine` | 384×128 | 3 | 16 | 0/255 | 8 / 8 / 6 | 56 | Центры 12 колышков на 55,79–56,57 px во всех кадрах. Колышки 4×4 px, закрытая крышка 42×40 px. |
| `trap_spike` | 128×64 | 2 | 6 | 0/255 | 4 / 4 | 28 | Наружные острия пяти отдельных шипов на 26,88 / 27,50 / 27,72 / 28,99 / 29,54 px в обоих кадрах. |
| `trap_pit` | 320×160 | 2 | 10 | 0/255 | 18 / 18 | 60 | Внешний край вала на 58,12–61,66 px в обоих кадрах. PNG и оба исходных кадра побайтно совпадают с первым кругом. |
| `trap_root` | 128×64 | 2 | 9 | 0/255 | 2 / 2 | 14 | Эллипс 40×16 px. Второй кадр сдвинут на 1 px вниз. Радиус 14 задаёт масштаб под Упыря. |

Поле — минимум по четырём сторонам клетки. Расстояния измерены от `anchor` до центров пикселей. Для дуг и вала взят самый дальний пиксель в каждом секторе 5°. Для дуг исключены сектора возле шарниров.

### Проверка на игровой земле

На [контрольном листе](shots/traps120-check.png) сверху все кадры в цвете ×2, снизу те же сцены ×0,5 в цвете и в сером. Голубой пунктир отмечает `bodyRadius` четырёх зон. Справа Упырь стоит на краю открытого капкана, ниже показаны оба положения захвата на ногах.

- У капкана на ×0,5 видны полоса стали и три позы. В раскрытой и промежуточной позах по 18 зубьев. В закрытой позе верхний и нижний ряды входят друг в друга по горизонтали.
- У мины оба красных огонька занимают 4×4 px. В ярком кадре белый блик занимает 1 px. В сером перезарядку отличают сдвинутая крышка, тёмная линза, три группы дыма и три разрыва проволоки. У взведённых кадров проволока соединяет все 12 колышков.
- У пяти шипов на ×0,5 различимы корпуса и поднятые острия. Блик переходит на соседние шипы при одинаковом силуэте обоих кадров.
- В яме читаются земляной вал, светлые колья, тёмное дно и лёгкое движение веток.
- Стальное кольцо захвата видно вокруг ног Упыря в обоих масштабах. На ×2 различимы восемь внутренних зубьев, два латунных шарнира и три звена цепи к колышку. Через прозрачную середину видны ноги.

### Сборка

```sh
python3 -B build_traps120.py
```

Сборка берёт готовые клетки `_generated/traps120_*_[0-9].png`. Челюсти, мина и захват доведены по пиксельной сетке. Для шипов использован встроенный ImageGen с референсом из игровых спрайтов и запросом на пять стальных тетраэдров с одним поднятым и тремя опорными остриями. Исходник в `_generated/traps120_spike_rev2_imagegen.png`. Из него вырезаны пять фигур, уменьшены ближайшим соседом, приведены к общей палитре и расставлены по заданному радиусу.

Две сборки совпали по SHA-256 для пяти лент, манифеста и контрольного листа. Все пять записей ловушек и 55 исходных записей манифеста совпали с первым кругом. Остальные файлы `out/` сверены по SHA-256. `_generated/` и `shots/` хранятся локально по правилам Git проекта.

## Круг 3

### Кадры и исходники

Все десять кадров четырёх лент собраны из исходных PNG встроенного ImageGen. Раскрытый капкан взят из вывода первого круга. Остальные позы сгенерированы вместе на листах, чтобы сохранить дизайн предмета. Если у кадров общий лист, под каждым покадровым именем лежит его полная побайтовая копия. Старые десять клеток `traps120_{jaw,mine,pit,root}_[0-9].png` удалены из `_generated/`.

Обрезка задана как `(left, top, right, bottom)`, правая и нижняя границы исключены. Коэффициенты указаны точно по осям `x × y`. Позиция задаёт левый верхний угол уменьшенной области в выходной клетке.

| Кадр | PNG в `_generated/` | Обрезка | Масштаб → размер | Позиция | Лента и индекс |
| --- | --- | --- | --- | --- | --- |
| `jaw_0` | `traps120_jaw_0_imagegen.png` | `(239, 147, 1019, 1089)` | 134/780 × 134/942 → 134×134 | `(13, 13)` | `out/trap_jaw.png`, 0 |
| `jaw_1` | `traps120_jaw_1_imagegen.png` | `(116, 166, 968, 617)` | 84/852 × 74/451 → 84×74 | `(38, 43)` | `out/trap_jaw.png`, 1 |
| `jaw_2` | `traps120_jaw_2_imagegen.png` | `(1168, 287, 2086, 486)` | 144/918 × 20/199 → 144×20 | `(8, 70)` | `out/trap_jaw.png`, 2 |
| `mine_0` | `traps120_mine_0_imagegen.png` | `(29, 28, 681, 684)` | 114/652 × 114/656 → 114×114 | `(7, 7)` | `out/trap_mine.png`, 0 |
| `mine_1` | `traps120_mine_1_imagegen.png` | `(759, 28, 1411, 684)` | 114/652 × 114/656 → 114×114 | `(7, 7)` | `out/trap_mine.png`, 1 |
| `mine_2` | `traps120_mine_2_imagegen.png` | `(1483, 28, 2144, 684)` | 114/661 × 114/656 → 114×114 | `(7, 7)` | `out/trap_mine.png`, 2 |
| `pit_0` | `traps120_pit_0_imagegen.png` | `(35, 10, 835, 799)` | 124/800 × 124/789 → 124×124 | `(18, 18)` | `out/trap_pit.png`, 0 |
| `pit_1` | `traps120_pit_1_imagegen.png` | `(1055, 9, 1855, 799)` | 124/800 × 124/790 → 124×124 | `(18, 18)` | `out/trap_pit.png`, 1 |
| `root_0` | `traps120_root_0_imagegen.png` | `(105, 210, 997, 580)` | 48/892 × 18/370 → 48×18 | `(12, 32)` | `out/trap_root.png`, 0 |
| `root_1` | `traps120_root_1_imagegen.png` | `(1190, 224, 2088, 582)` | 48/898 × 18/358 → 48×18 | `(12, 33)` | `out/trap_root.png`, 1 |

Сборщик уменьшает обрезку ближайшим соседом, убирает зелёный фон у мины, применяет порог альфы 128, сводит цвета к общей палитре и затемняет существующий край на 1 px. Для тонких участков проволоки и цепи используется контур из исходника. Каждый непрозрачный пиксель четырёх лент соответствует непрозрачному пикселю исходной обрезки после фильтрации фона. Голубые направляющие рисуются при сборке контрольного листа.

### Замеры третьего круга

| Лента | Размер | Кадры | Цвета | Альфа | Поле по кадрам, px | `bodyRadius` | Замер по PNG |
| --- | ---: | ---: | ---: | --- | --- | ---: | --- |
| `trap_jaw` | 480×160 | 3 | 17 | 0/255 | 13 / 38 / 8 | 68 | Внешний край открытых челюстей 65,93–71,35 px. В промежуточном кадре 35,42–42,10 px. |
| `trap_mine` | 384×128 | 3 | 20 | 0/255 | 7 / 7 / 7 | 56 | Центры колышков 53,34–55,82 / 54,21–55,32 / 53,77–55,57 px по кадрам. Внешние точки колышков 55,39–57,62 px. |
| `trap_spike` | 128×64 | 2 | 6 | 0/255 | 4 / 4 | 28 | Наружные острия 26,88 / 27,50 / 27,72 / 28,99 / 29,54 px в обоих кадрах. |
| `trap_pit` | 320×160 | 2 | 18 | 0/255 | 18 / 18 | 60 | Внешний край вала 57,29–62,71 px в обоих кадрах. |
| `trap_root` | 128×64 | 2 | 17 | 0/255 | 4 / 4 | 14 | Эллипс челюстей около 40×16 px, с прозрачной серединой. Второй кадр поставлен на 1 px ниже. |

Радиусы измерены от `anchor` до центров пикселей. Для челюстей и вала взят самый дальний пиксель в каждом секторе 5°. У челюстей исключены секторы в пределах 15° от горизонтальной оси, где расположены шарниры. Для центра каждого колышка взята середина между ближайшим и дальним пикселями узкого сектора по его направлению.

### Проверка третьего круга на игровой земле

На [контрольном листе](shots/traps120-check.png) проверены все кадры в цвете ×2, в цвете ×0,5 и в сером ×0,5. У открытого капкана читаются массивные челюсти и латунный спуск, у двух следующих кадров меняется силуэт. У мины оба красных огонька занимают 4×4 px, у яркого один белый пиксель, у тусклого белого блика нет. В сером сработавшую мину выделяют сдвинутая крышка, три группы дыма и три разрыва проволоки. У ямы видны вал, светлые колья, тёмное дно и движение двух веток. Через захват видны ноги Упыря, а мелкие звенья на ×0,5 сливаются в короткую диагональ до колышка.

Два запуска `python3 -B build_traps120.py` дали одинаковые SHA-256 пяти лент, манифеста и контрольного листа. PNG шипов, оба его кадра и оба исходника ImageGen сверены с хешами до третьего круга. Манифест совпал побайтно с версией до третьего круга, остальные файлы `out/` тоже совпали по SHA-256.

### Запросы к встроенному ImageGen

<details>
<summary>Капкан, кадр 0</summary>

Запрос первого круга. Референс стиля собран из игровых спрайтов. Байтам старого вывода соответствует `_generated/traps120_jaw_0_imagegen.png`.

```text
Generate a new original stand-alone sprite for a dark night-fairytale game. The input is a style sheet only: match its individual hard pixel clusters, high contrast near-black outlines, restrained palette and aged materials. An opened circular bear trap looked at from exactly above, two rusty blue-steel semicircular toothed jaws with points inward, hollow center except for a tiny round warm brass pressure plate and curved spring arms, game sprite. Strong graphic forged-metal texture, no violet or magic. Center a single prop with generous empty space on a true transparent background, no ground, no shadows, no words. Authentic pixel art, hard stepped edges, no smoothing. I will retouch this on the native pixel grid.
```

</details>

<details>
<summary>Капкан, кадры 1–2</summary>

Один лист, слева промежуточный кадр, справа сомкнутый. Референс `_generated/traps120_jaw_imagegen.png`.

```text
Use case: stylized-concept. Production game sprite sheet for a dark fairy-tale action game on dark earth. Crisp chunky hand-pixeled clusters, deep almost-black single-pixel contours, cold slate blue steel, warm muted ochre, restrained simple flat material ramps. True transparent RGBA canvas, including gaps and holes, with no background, floor, shadow, gradient, glow, labels, or guides. Make all poses large, centered in their own equal-width column, with generous completely blank gutters, no overlaps and no clipped edges. Two poses only, arranged left to right on a wide landscape canvas, of the EXACT same massive circular rusty bear trap as the reference. Keep an overhead view, the cold gray-blue forged plates, rusty patches, inward-pointing steel teeth, and the left and right brass hinges on the horizontal midline. LEFT: halfway snapping shut, both heavy curved jaws rise and swing inward over the central trigger. From above this reads as a horizontal oval roughly 2:1, broad side hinges, clearly visible upper and lower arcs with nine or ten inward triangular teeth each, and a small brass pressure plate seen through the narrowed opening. RIGHT: fully sprung and locked shut. Viewed from above, the two jaws meet and interlock in one very long skinny horizontal bar, 7.5:1 width to height, with a zigzag horizontal seam of interlocked teeth and the same brass hinge at each end. No oval opening in the closed pose. Two very small rust-orange sparks close to the hinges. Both sprites have the same maximum width and a matching horizontal midline. No other objects.
```

</details>

<details>
<summary>Мина, первый запрос</summary>

Референс `_generated/traps120_mine_imagegen.png`. Встроенный инструмент отклонил результат.

```text
Use case: stylized-concept. Production game sprite sheet for a dark fairy-tale action game on dark earth. Crisp chunky hand-pixeled clusters, deep almost-black single-pixel contours, cold slate blue steel, warm muted ochre, restrained simple flat material ramps. True transparent RGBA canvas, including gaps and holes, with no background, floor, shadow, gradient, glow, labels, or guides. Make all poses large, centered in their own equal-width column, with generous completely blank gutters, no overlaps and no clipped edges. Exactly three matching overhead poses side-by-side in a wide landscape canvas. The reference shows the iron and wood mine lid; use its design and create the full perimeter for EACH pose. In every pose the trap silhouette is a geometrically round thin circular perimeter enclosing large transparent empty space and the small centered mine disc. Outside diameter to mine body diameter ratio 112:42. Place twelve equally spaced chunky brass/wood peg clusters on the circular perimeter, joined by hair-thin clearly visible dark-brass tripwire following a circle with no spokes. Each peg is around 3.5 percent of the circle diameter. Thin wire is around 1 percent. The center is a dark iron disk with an iron-band and wooden ribbed riveted lid, six to eight rivets around it. The little square red indicator in the exact center of this disk is 3.6 percent of the entire perimeter diameter (equivalent to 4x4 at runtime). LEFT: armed, the square indicator is vivid bright red with a tiny white specular pixel and a dark red outer border. MIDDLE: SAME exact closed disk and wire circle, same size and same position, the ONLY change is that the square indicator is muted deep brick red and has no white glint. RIGHT: spent, the indicator goes completely charcoal with no red, lid is visibly shifted diagonally and raised with a dark slot below, three blocky pale gray smoke wisps hug the disc, with two or three distinct breaks in the perimeter wire. Keep the peg locations, scale, camera, textures, and circle unchanged across columns.
```

</details>

<details>
<summary>Мина, три состояния</summary>

Новая генерация без референса. Вывод `_generated/traps120_mine_rev3_concept_imagegen.png`.

```text
Create a wide transparent RGBA pixel-art animation sheet for a purely fictional dark-fairy-tale videogame. The prop is a magical alarm ward: a circular riveted slate-blue iron and dark wood medallion in the middle, surrounded by a separate decorative ring of twelve small bronze studs joined by an exceptionally thin antique-brass thread. Draw three equally sized top-down icons left to right with clear transparent gutters between them, no text, no ground, no shadows. Each ring is as close to a geometric circle as possible. Its diameter is about 2.67 times the diameter of the central medallion. The area between the ring and medallion must be completely clear so game terrain shows through. Left icon: a closed riveted wood-and-iron medallion with a bright square red gemstone in the exact center, a tiny white specular glint and a dark red border. The red square should be 3.6% of the diameter of the large bronze circle and visibly square. Middle icon: same artwork with only the crystal changed to dull brick red, no glint. Right icon: the same glyph after discharging magic, with a visibly raised offset cap, the small gem replaced by an unlit charcoal square, two or three little clusters of blocky gray magical vapor and two or three visible gaps in the bronze ring. The ring is the same size and position in each pose. Match pixel scale and outline across all three. Chunky intentional 16-bit pixel art, small palette of deep charcoal, cold gray-blue steel, old ochre wood and bronze, clean black outlines, crisp edges. All sprites fully contained. This is a stylized flat decorative fantasy game icon, with no internal mechanisms depicted.
```

</details>

<details>
<summary>Мина, корпус и фон</summary>

Референс `_generated/traps120_mine_rev3_concept_imagegen.png`. Вывод `_generated/traps120_mine_rev3_key_imagegen.png`.

```text
Revise this exact whimsical fantasy GAME ICON sheet. Preserve exactly the same three sequential poses, round bronze twelve-stud rings, sharp pixel art, colors, and game silhouettes. Make two very specific corrections to all three frames: (1) shrink the central circular ornament (iron and wood riveted disk with a red pixel jewel) to 73 percent of its present width AND height, keeping it at the exact same center. Its diameter should occupy only about 37 percent of the bronze perimeter diameter. Keep all existing perimeter details in place. There must be a broad empty gap between the ornament and the outer ring. Keep the third ornament's offset lid and three little chunky gray vapor puffs, and only the third ring's 3 breaks. (2) make the awake bright / dim red square jewels smaller within the ornaments. In the revised sprite the red square's width is exactly 3.6 percent of the full bronze perimeter diameter. The bright one has a small clear white corner glint, the dim one has no glint; the third stays charcoal. To support clean extraction use a perfectly flat solid saturated pure chroma green (#00FF00) for the entire canvas and all negative spaces, including EVERY interior gap between each outer ring and its ornament. Hard un-antialiased transitions to solid green, with no shadows, no glow, no texture, no gradients, no white or gray floor. No green in any of the actual gray/blue/brown/red art. Enlarge the blank gutters and keep the three rings completely inside the canvas. No text. This is purely a decorative fantasy magical alarm ward sprite set.
```

</details>

<details>
<summary>Мина, размер колышков</summary>

Референс `_generated/traps120_mine_rev3_key_imagegen.png`. Вывод `_generated/traps120_mine_rev3_pegs_imagegen.png`.

```text
Revise this top-down game sprite sheet of a fictional magical alarm ward. Preserve the three equal-size poses, colors, center medallion diameter and its three states, rim circle diameter, same centers, original square bright/dim/unlit jewels, same three gray vapor puffs in the right pose, flat pure #00FF00 chroma-key green background (also within all gaps) and blank gutters. One correction: all TWELVE studs on EACH circular perimeter are too big and round. Replace them with much smaller squat wooden pegs viewed from above, dark bronze around a small ochre top highlight. Each peg cluster diameter should be only half its current width and height: roughly 3.5 percent of the diameter of the whole bronze circle. Keep the exact center of every peg where it is. The wire connecting pegs is slim dark brass, half its current thickness, roughly 1 percent of the diameter of the entire bronze circle, with a clean single pixel staircase and no glow. Left and middle ring and mine bodies are identical, only the red jewel dims. On the right clearly leave three wire gaps, ideally on the upper-right, right side and the lower-left side; not too subtle. Keep the art sharp, isolated on flat uninterrupted chroma green, no embellishments, no scene or text.
```

</details>

<details>
<summary>Мина, толщина проволоки</summary>

Референс `_generated/traps120_mine_rev3_pegs_imagegen.png`. Вывод `_generated/traps120_mine_rev3_wire_imagegen.png`.

```text
Make an extremely conservative revision to this stylized fictional game icon sheet on flat saturated chroma green. Hold every composition, peg size, three identical circle centers, disc and square jewel sizes and colors, smoke, and all poses exactly as depicted. Make just one change: the thin dark brass thread between the twelve small perimeter pegs must be about TWICE as thick as the current thread. Currently it is about four source pixels thick; make it a continuous narrow eight- to ten-source-pixel ribbon so it reads as a single line after severe nearest-neighbor shrink, with a dark edge and middle-brass interior. Do not thicken or change the little individual pegs. Left and middle bronze wires must connect all pegs with no gaps. In right pose keep the three obvious missing spans in the thread. Keep blank green gutters, outlines, flat #00FF00 chroma key in the negative spaces, no shadows or glow, and all of the central ornaments unchanged.
```

</details>

<details>
<summary>Захват, кадры 0–1</summary>

Две позы на одном листе, референс `_generated/traps120_root_imagegen.png`.

```text
Use case: stylized-concept. Production game sprite sheet for a dark fairy-tale action game on dark earth. Crisp chunky hand-pixeled clusters, deep almost-black single-pixel contours, cold slate blue steel, warm muted ochre, restrained simple flat material ramps. True transparent RGBA canvas, including gaps and holes, with no background, floor, shadow, gradient, glow, labels, or guides. Make all poses large, centered in their own equal-width column, with generous completely blank gutters, no overlaps and no clipped edges. Exactly two small matching sprites side-by-side, designs based on the input reference. A silhouette of a sprung steel bear-trap jaw overlay meant to be rendered over a monster's feet, no monster or feet included. The steel itself forms a solid closed horizontal ellipse, aspect 40:16, broad bands, 6–8 big visible triangular steel teeth total pointing into the elliptical hole, warm brass hinge at each narrow end. The entire middle of the ellipse must be fully transparent, with clear space between top and bottom teeth and absolutely no trigger or connecting bar across it. Exactly three short open chain links extend from the right hinge diagonally down and right to a distinct tiny brass anchoring stake; the chain descends in a short diagonal and fits within about 11 pixels beyond the 40-pixel oval. LEFT: normal capture overlay. RIGHT: literally the identical design and scale, nudged down very slightly as a single piece, as if the captured creature tugs it. Keep the ellipse and details identical, make both art poses the same size, they will ultimately be shown as two 64x64 cells.
```

</details>

<details>
<summary>Яма, кадры 0–1</summary>

Две позы на одном листе, референс `_generated/traps120_pit_imagegen.png`.

```text
Use case: stylized-concept. Production game sprite sheet for a dark fairy-tale action game on dark earth. Crisp chunky hand-pixeled clusters, deep almost-black single-pixel contours, cold slate blue steel, warm muted ochre, restrained simple flat material ramps. True transparent RGBA canvas, including gaps and holes, with no background, floor, shadow, gradient, glow, labels, or guides. Make all poses large, centered in their own equal-width column, with generous completely blank gutters, no overlaps and no clipped edges. Exactly two matching poses side-by-side in a landscape sprite sheet. Use the reference as the design, materials and view reference for a round wolf pit trap from directly overhead. Both have a truly circular low jagged dark reddish-earth rim with highlights, a very dark opaque brown-black recessed interior, around ten to twelve individual light sharp wooden stakes attached to the walls and pointing INWARD over the dark pit, two sharp triangular stakes visible deep in the bottom. Two or three sparse thin crooked camouflage branches jut partway over the opening at varied angles; keep most of the dark cavity visible. The exterior outside the earth rim is fully transparent. Both columns show the same rim, moss highlights, stakes and dark floor, with the same scale and circumference. Only the two overhanging twig branches sway a couple of pixels from their LEFT pose to their RIGHT pose. Large pixel clusters and readable wooden stakes. Do not draw bundled sticks, fences or any scenery.
```

</details>

<details>
<summary>Мина, яркость огонька и число заклёпок</summary>

Референс `_generated/traps120_mine_rev3_wire_imagegen.png`. Пробный вывод `_generated/traps120_mine_rev3_lens_imagegen.png`.

```text
Revise only the face of the central magic medallion in this exact decorative fantasy game sprite sheet. Keep all three perimeter rings and the sizes, positions, green background, three wire gaps, and all other original details in the exact same locations as the input. Preserve the central medallion sizes, raised offset lid in frame 3, and gray vapor. The red lens in frames 1 and 2 stays the same small square size, about 23 source pixels on this large sheet. In the first lens make a clear WHITE 7x7 square specular pixel in the upper-left quadrant of the red square, large enough to survive a 6:1 nearest-neighbor shrink, vivid red elsewhere, with a one-pixel dark red border at native game scale. In the second lens only deep muted burgundy #611B25, no bright red or highlight whatsoever, and with same lens size and placement as the first. Keep third lens charcoal gray without red. To make the medallion less noisy at gameplay scale, retain only eight evenly separated round rim rivets, on the eight cardinal and diagonal points of each iron disk, and no small bolts in the middle bars. Do not make any other changes. Make the first two frames identical except for their lens color. Pure flat bright chroma green everywhere behind art and within open spaces. No glow, no shadow and no text.
```

</details>

<details>
<summary>Мина, размер квадрата</summary>

Референс `_generated/traps120_mine_rev3_lens_imagegen.png`. Пробный вывод `_generated/traps120_mine_rev3_size_imagegen.png`.

```text
Shrink the red square pixel in both left and middle icons on this exact three-icon fantasy alarm ward sprite sheet to seventy percent of its present width and height in place. The outer dark red rim and the interior red fill together must be a tiny square approximately 23 source pixels on this large canvas; retain the visible 7x7 white glint INSIDE the much smaller bright square on the left. The middle square remains a flat very dark burgundy with no highlight. In the unaffected right icon keep the dull charcoal lens. Fill the narrow area exposed by shrinking the red square with the existing dark steel bezel texture from immediately around the square. Keep perimeter rings, pegs, cap, rivets, holes, smoke and all other features exactly the same shapes, positions, proportions and colors as the reference. Keep all outlines and all of the perfectly flat green chroma-key background. No text. This is a purely decorative fantasy game art sheet.
```

</details>

<details>
<summary>Мина, восемь заклёпок</summary>

Референс `_generated/traps120_mine_rev3_wire_imagegen.png`. Итоговый лист целиком сохранён под тремя покадровыми именами.

```text
A strictly local pixel-art revision to this existing fantasy game alarm-ward sheet. Edit only the rim rivets and interior bolt heads of the three ornaments: keep exactly eight rivets around each dark iron rim at the four cardinal and four intercardinal points, and remove the extra little bolt heads from the metal crossbars. Preserve the existing small square lights in the middle pixel-for-pixel, including the exact current small size, dark bezel, red and white glint on the left, dim red in the middle, and dark gray on the right. Leave all artwork outside the disk untouched including every peg, dark brass thread, three large ring gaps, gray vapor, chroma-green fill, and the same crisp outline. Hold the three sprite bounding boxes perfectly fixed and preserve the original palette and shapes. Flat saturated chroma key green backdrop for game transparency, no text.
```

</details>

<details>
<summary>Захват, проба звеньев</summary>

Референс `_generated/traps120_root_0_imagegen.png`. Пробный вывод `_generated/traps120_root_rev3_links_imagegen.png`.

```text
Make a careful matched animation sheet from this exact two-frame pixel art reference. Both pictures show the same squat steel elliptical bear-trap cuff sprite, with the same clear transparent foot opening and same 40:16 ratio, with brass hinges and seven large inward steel teeth. Change only the chain on the right, and keep the two cuffs identical. Make the chain consist of exactly THREE short, distinct visibly linked open steel oval links of equal size, each at least 4x3 pixels at the final game size, with a small bright gray-blue metal edge along the top of each so all three stay readable when small. The three links angle right and down toward the tiny solid brass stake from the reference, with a snug compact silhouette. Preserve all colors, crisp strong dark outlines around the cuff and links, authentic block pixel art, and a genuinely transparent canvas and both interior holes. Match the hinge locations and shape between the two poses. In the right column move the entire cuff and chain down by roughly one final game pixel (a little less than 6 percent of cuff height), same scale and design. No object in the center, no text, no ground or shadows.
```

</details>

