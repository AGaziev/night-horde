# Предметы второй волны · #151

## Атлас

`out/icons.png` — 1280×32, 40 клеток 32×32. В атласе 23 непрозрачных цвета и одна прозрачная запись RGBA. Новые клетки используют исходную палитру. Первые 36 клеток попиксельно совпадают с исходным атласом по всем четырём каналам. Индексы 11 и 14 получили ключи `item:lantern` и `item:ward`.

| Клетка | Предмет | Габарит силуэта, px | Непрозрачных цветов | Поля слева / сверху / справа / снизу, px |
| --- | --- | --- | ---: | --- |
| 36 | Соляной круг | 27×27 | 9 | 3 / 3 / 2 / 2 |
| 37 | Костёр привала | 28×28 | 9 | 2 / 2 / 2 / 2 |
| 38 | Бастион | 26×26 | 10 | 4 / 3 / 2 / 3 |
| 39 | Маяк | 28×26 | 9 | 2 / 3 / 2 / 3 |

## Ленты

| Лист | Размер, px | Клетка, px | Кадры | FPS | Anchor | bodyRadius | Непрозрачных цветов |
| --- | --- | --- | ---: | ---: | --- | ---: | ---: |
| `salt_pile.png` | 64×16 | 16×16 | 4 | 0 | [8, 12] | 4 | 5 |
| `campfire.png` | 192×48 | 48×48 | 4 | 10 | [24, 40] | 12 | 10 |

У соли четыре формы с полями от 2 px, нижний непрозрачный ряд на `y = 13`. У костра поля от 4 px, нижний непрозрачный ряд на `y = 43`. У поленьев, углей и основания пламени совпадают пиксели во всех четырёх кадрах. Меняются верхние языки пламени.

У обеих лент альфа 0/255, RGB прозрачных пикселей обнулён. Граница силуэта по четырём соседям имеет цвет `#151320`. Непрозрачные цвета входят в общую палитру атласа.

## Исходники

| Лист встроенного ImageGen | Кадры в порядке чтения |
| --- | --- |
| [Соль](_generated/items151w2_salt_src.png) | Вершина слева, вершина справа, две вершины, компактная кучка |
| [Костёр](_generated/items151w2_campfire_src.png) | Пламя влево, прямо, вправо, низкое |

У каждого листа четыре равных квадранта 2×2. Сборка берёт их слева направо и сверху вниз. У соли каждый квадрант обрезается по альфе отдельно. У костра нижние строки с поленьями и углями берутся из верхнего левого квадранта от строки 331 включительно. Это убирает небольшие различия исходной прорисовки поленьев. Все четыре кадра костра используют общую рамку непрозрачности и один масштаб.

Порог альфы — 128. Сборка пропорционально уменьшает кадр ближайшим соседом, ставит силуэт по центру клетки и прижимает его к нижнему полю. Непрозрачные пиксели приводятся к ближайшему цвету из подходящих оттенков атласа. Граничные пиксели получают цвет контура, сохраняя маску силуэта из выборки.

<details>
<summary>Запросы к ImageGen для воспроизведения</summary>

Параметр встроенного инструмента `transparent_background` установлен в `true` для обоих листов.

Общая часть

```text
Create a production sprite SOURCE SHEET for an original dark medieval nocturnal fairy-tale RPG. Square 2 by 2 grid, exactly four isolated sprites, one in each equal quadrant, evenly spaced, with ample transparent gutters. Real transparent RGBA clear alpha outside each silhouette, no checkerboard drawn into the image. Native low resolution pixel art magnified by nearest-neighbor with visibly blocky hard square pixels and a single bold silhouette per cell, large flat meaningful color clusters, 3-tone shading, upper-left lighting, dark bottom/right, solid near-black #151320 1-pixel edge. No antialias, blur, gradient, glow, cast shadow, background, ground plane, text, numbers, labels, borders, extra objects, or stray pixels. Shared palette: #151320 #4e4b62 #81879d #c5cfdb #80521f #c99643 #f5d68a #942d27 #d85e28 #ff9c42 #34638c #66a6cd #b8e5f1 #244e34 #2f8548 #76be74 #45305a #825bac #be95db #472a29 #9b6244 #d33b4d #f6f2e7.
```

Дополнение для листа соли

```text
Game prop sprite sheet, viewed from above in 3/4. Four different small piles of coarse white salt on a bare transparent background, one pile per quadrant. Each pile is a low dense irregular mound with several chunky white and pale gray angular crystal blocks touching and clustered together. No loose grains outside the mound. Broad flat facets in #f6f2e7, #c5cfdb and #81879d, slate #4e4b62 shadow accents, dark #151320 outer contour. Top-left pile peaks left of center, top-right peaks right of center, bottom-left low with two shoulders, bottom-right compact with a single sloped shoulder. Simple silhouettes legible in a 12 by 9 opaque pixel footprint inside a 16 by 16 game cell. Leave wide empty transparent margins between the four piles.
```

Дополнение для листа костра

```text
World prop animation sheet, viewed from above in 3/4. Four consecutive frames of THE SAME small medieval campfire, in reading order top-left, top-right, bottom-left, bottom-right. Exact same camera and grid-relative placement, same bottom baseline and same overall scale throughout. The lower half is exactly three crossed split wooden logs on a compact contiguous bed of dark glowing coals. Use a copy of the exact same base pixels in each frame: each log end, every angular wood highlight and every ember stays at the same relative coordinates with identical colors and outline. Three distinct log ends, warm brown end grain, dark bark and a few small red embers. Only the attached orange and yellow flame above the logs animates: leans left, rises upright, leans right, settles a little lower. Flame emerges from the identical narrow central contact area in every frame. Keep the lower flame at the junction with the logs identical. No detached sparks, rings, stones, smoke, or glow. Use brown #472a29 #9b6244 #80521f #c99643 for wood, muted grays and red #942d27 for coals, #d85e28 #ff9c42 #f5d68a for the flame. Aim for a broad, low, stable base with a distinct bright upright flame, visually legible at 36 by 36 native pixels in a 48 by 48 game cell. Each of the four sprites has ample clear alpha around it.
```

</details>

## Визуальная проверка

[Контрольный лист](shots/items151w2-check.png) показывает иконки на HUD `#1b1d26` в размере 16 и 32 px и в градациях серого при 16 px. На земле показаны все варианты соли и кадры костра при ×1 (средний блок) и ×2 (нижний блок).

- Соляной круг выделяется зернистой белой дугой вокруг мешочка. Для сравнения рядом клетка 33 с грузом.
- У Костра привала широкое основание из перекрещенных поленьев. В клетке 12 у «Пламенного следа» основание узкое и горизонтальное.
- У Бастиона сохранились форма и знак Оберега. На 16 px в сером различим дополнительный силуэт справа, в цвете заметен золотой обод.
- У Маяка читаются корпус исходного Фонаря и две светлые боковые полосы. Полосы различимы и в сером при 16 px.

## Воспроизведение

Из `sprites/` запустить `python3 -B build_items151w2.py`. Для сборки нужны два листа ImageGen, мастер иконок `_generated/items151w2_icons.png`, локальный атлас, манифест и тайл земли. Ленты для игры берутся из `out/` и копируются в `../app/public/sprites/`.

Чистая сборка на исходном атласе и повторная сборка дали побайтово одинаковые ленты и контрольный лист. Атлас, его порядок, манифесты и остальные файлы в `out/` сохранили исходные байты.
