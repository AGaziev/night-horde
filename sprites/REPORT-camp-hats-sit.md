# Шапки для сидячих героев · #452

Шесть шапок, 12 листов. Каждый лист — **128×32 px**, четыре клетки **32×32 px**. Общий якорь **[16,30]**, у капюшона **[16,11]**. Альфа 0/255, прозрачное поле от края клетки — минимум 1 px.

| Лист в `out/` | Силуэт Ш×В, px | Байт | Цветов с контуром | Цвета помимо контура |
|---|---:|---:|---:|---|
| `hat_banner_sit.png` | 10×18 | 292 | 5 | `#8a92a0` `#4c525e` `#b8562e` `#e08a50` |
| `hat_crown_sit.png` | 10×6 | 220 | 5 | `#c99a3b` `#7a5520` `#3a2a5c` `#ffe8a0` |
| `hat_crown_sit_mount.png` | 13×5 | 233 | 5 | `#c99a3b` `#7a5520` `#3a2a5c` `#ffe8a0` |
| `hat_feather_sit.png` | 9–10×8–9 | 228 | 5 | `#2c3a6e` `#4a5c9e` `#f4f4f0` `#b8c4d0` |
| `hat_halo_sit.png` | 10×5 | 206 | 5 | `#fff4c0` `#ffd66a` `#b08a2a` `#a8946c` |
| `hat_hood_sit.png` | 23–24×19–24 | 436 | 4 | `#3a3440` `#5c5466` `#9a8fb0` |
| `hat_hood_sit_herald.png` | 25×25 | 403 | 4 | та же палитра |
| `hat_hood_sit_ranger.png` | 23–25×20–22 | 449 | 4 | та же палитра |
| `hat_hood_sit_spearmaiden.png` | 27–28×19–20 | 534 | 4 | та же палитра |
| `hat_hood_sit_stormcaller.png` | 22–24×19–22 | 446 | 4 | та же палитра |
| `hat_horns_sit.png` | 10×7 | 219 | 6 | `#e8dcc0` `#a8946c` `#5a5a68` `#521f27` `#d0342c` |
| `hat_horns_sit_mount.png` | 16×8 | 220 | 5 | `#e8dcc0` `#a8946c` `#5a5a68` `#d0342c` |

Контур `#1b1424` и материальные цвета взяты из палитр стоящих шапок. На тонких частях пера, кольца и рогов цветные пиксели образуют внешний край. В четырёх фазах движутся вымпел и перо, меняются блики на венце и нимбе. Руна рогов загорается в кадре 3.

## Посадка по варианту 2

| Герой | Стяг | Венец | Перо | Нимб | Капюшон | Рога |
|---|---|---|---|---|---|---|
| knight | no | part | full | float | no | part |
| witch | no | part | no | float | no | part |
| ranger | cover | part | full | float | cover | part |
| herald | cover | part | full | float | cover | part |
| smith | full | full | full | float | full | full |
| stormcaller | full | full | full | float | full | full |
| alchemist | no | part | no | float | no | part |
| spearmaiden | full | full | full | float | full | full |

Точки рассчитаны по `out/hat-fit-sit.json` и альфе сидячих кадров. Венец Ведьмы центрируется по непрерывному срезу конуса двумя строками выше начала полей. Его обод ложится на переднюю часть полей. У Алхимика срез тульи берётся на строку ниже `top`, обод садится над очками. Задняя дужка раскрыта, чтобы конус и тулья были видны внутри кольца.

Капюшон накрывает макушку и заканчивается у плеч. У Кузнеца в кадрах 1–3 укорочен подол, в проёме видны щека и борода, ниже читаются плечо, рука и грудь. У Копейщицы скруглённый край и крупные плоские участки ткани. Наконечник и древко выходят на передний план через прозрачную прорезь. Между кадрами дыхания 1 и 2 точка опускается на один пиксель вместе с героем.

Для капюшона берётся `hats.hood.anchor` **[16,11]**, чтобы ткань продолжалась ниже точки посадки. `sheet: "base"` у Кузнеца ссылается на `hats.hood.file`, четыре именных ключа `sheet` — на `hats.hood.variants`. Координаты левого верхнего угла клетки получаются вычитанием якоря из точки кадра. [Точки и листы](out/hats-sit.json)

Рога в варианте `part` заходят на непрозрачную строку `row` минимум на 2 px с каждой стороны. Низ нимба — на `top.y - 3`. Для пар `no` превью показывает героя с серым крестиком. По §10 это относится к капюшону у Стража, Ведьмы и Алхимика.

## Проверка правок к `b75c765`

[Сравнение с HEAD в ×4 и ×8](shots/camp-hats-sit-fix.png) показывает все четыре кадра пяти героев до и после. [Общий лист — 192 сочетания в ×4 и ×2](shots/camp-hats-sit.png) · [Ряд кадра 1](shots/camp-hats-sit-row.png)

В ×8 просмотрены все 12 исправленных наложений. У Ranger шире проём, видны глаз, щека и нос. Новый край закрывает родной капюшон на макушке и у лба, серое плечо остаётся видно. У Stormcaller ткань заканчивается на плечах, в проёме читается лицо. Сзади видны синие пряди. У Herald сохранены форма, проём, складка и блик на макушке из HEAD. Вокруг проёма добавлена кромка.

У трёх исправленных шапок проверены связная кромка `#9a8fb0` в один пиксель без блоков 2×2 и одна связная тёмная складка. Альфа каждого листа 0/255, отступ от границы клетки — не меньше 1 px. Кадры дыхания 1 и 2 используют ту же клетку с шагом точки `[0,1]`. Принятые листы Кузнеца и Копейщицы и их исходники сверены побайтно. В `out/` с HEAD совпадают 218 остальных файлов. Точки других шапок и якорь капюшона `[16,11]` сохранены.

| Герой | Пикселей с изменившейся альфой по кадрам 0–3 | Точки `place.<hero>.hood` |
|---|---|---|
| smith | 0 · 0 · 0 · 0 | `[55,47]` · `[51,54]` · `[51,55]` · `[53,54]` |
| ranger | 159 · 118 · 118 · 160 | `[55,47]` · `[51,52]` · `[51,53]` · `[51,52]` |
| herald | 0 · 0 · 0 · 0 | `[54,47]` · `[50,52]` · `[50,53]` · `[49,54]` |
| stormcaller | 184 · 166 · 166 · 203 | `[54,47]` · `[52,53]` · `[52,54]` · `[52,54]` |
| spearmaiden | 0 · 0 · 0 · 0 | `[53,47]` · `[53,52]` · `[53,53]` · `[52,49]` |

## Исходники и сборка

Встроенный ImageGen заново нарисовал контуры Ranger и Stormcaller по их сидячим позам и открытому проёму Herald из `b75c765`. Для Herald генератор добавил кромку к принятому силуэту по образцу `c889be8`. Сборка переносит сгенерированные клетки на сетку, квантует цвета и альфу и убирает одиночные артефакты выборки. Для Herald переносится только лавандовый цвет с нового исходника внутри прежней альфы. Точки пересчитаны по альфа-границе клетки и отметке макушки позы.

| Вариант | Исходники ImageGen | Референс |
|---|---|---|
| Ranger | [Кадры 0–2](_generated/camp_hat_sit_hood_ranger_rev4.png) · [Кадр 3](_generated/camp_hat_sit_hood_ranger_ready_rev4.png) | [Поза](out/ranger_sit.png), Herald из HEAD |
| Herald | [Кромка](_generated/camp_hat_sit_hood_herald_rev4.png) · [Контур](_generated/camp_hat_sit_hood_herald.png) · [Ткань](_generated/camp_hat_sit_hood_herald_rev3.png) | Листы Herald из `b75c765` и `c889be8` |
| Stormcaller | [Кадры 0–3](_generated/camp_hat_sit_hood_stormcaller_rev4.png) | [Поза](out/stormcaller_sit.png), Herald из HEAD |
| Smith | [Принятый исходник](_generated/camp_hat_sit_hood_base_rev3.png) | [Поза](out/smith_sit.png) |
| Spearmaiden | [Принятые кадры 0–2](_generated/camp_hat_sit_hood_spearmaiden_rev3.png) · [Принятый кадр 3](_generated/camp_hat_sit_hood_spearmaiden_ready_rev3.png) | [Поза](out/spearmaiden_sit.png) |

Исходные PNG сохранены в локальной папке `_generated/`.

```sh
python3 build_camp_hats_sit.py --compare HEAD
```

## Задания ImageGen

### Ranger

```text
Use case: stylized-concept. Production game pixel art, pixel-perfect hard nearest-neighbor pixels.
Draw a NEW fitted right-facing ranger cloth hood overlay, isolated and transparent. Output layout a
2×2 square, frames 0,1,2,3 in reading order. Image 1 shows the actual pose crops on four 32×32
logical cells enlarged ×16, for precise fit. Image 2 (Herald) is the hood form reference only,
including the big right-side C-shaped transparent face opening, curved crown, low shoulder and dark
outline. Image 3 rows show native unpainted pose, problematic large HEAD hood, older hood
respectively, across four frames. Ranger's current big purple hood (middle row of image 3) covers
the left part of his peach face and gray eye and hangs too far across the gray shoulder plate.
Replace the green native hood across its crown and back, including its little tawny brow tip, while
uncovering the original peach cheek, profile nose and gray eye. Keep the snug scale of the green
cap; the purple back hem ends above or at the small silver shoulder. Make a broad open face notch,
beginning high at the right brow and opening fully to the right, with the chin flap ending well
behind the cheek. In every pose the FACE NOTCH must contain all the skin and eye pixels of image 1
and be genuinely transparent, and the fabric should fit the pose directly. Draw big contiguous solid
#5c5466 muted gray-violet cloth, thin #1b1424 dark outline on OUTER perimeter, only ONE short small
contiguous dark #3a3440 fold low on the back of the hood. The ONLY light accent is an unbroken 1
logical pixel thick muted lavender #9a8fb0 tailored binding directly bordering the transparent face
notch, from the brow around behind the cheek, crisp angular right-facing crescent. Flat matte fills,
crisp squared pixel stairs, preserve a clear margin around each cell. Frames 1 and 2 have identical
art relative to the head; only the second shifts down one pixel with breathing. Frame 3 slightly
lifts the brim to expose the upward-looking profile. Return alpha PNG with four hoods ONLY, no face,
no underlying hair, no clothes, no shoulders, no character, no grid, no ground, no gradient, no
ornamental stripes and no highlights at the crown. Match the coarse logical pixels of the reference.
```

### Ranger, уточнение для кадра 3

```text
Use case: precise-object-edit. Return a transparent isolated 2×2 square four-frame pixel art cloth
hood overlay for the seated RANGER. Edit the clean lavender gray equipment art in image 1, each
32×32 logical frame magnified. Image 2 has the four actual Ranger pose crops to fit over, and image
3 is an 8× trial fit for breathing pose 1. In image 3 variant C is close. Preserve image 1's good
single thin single-pixel lavender binding and open C-shaped notch on the right, one tiny dark fold
and plain matte gray-violet cloth. Change the outline in all frames so the sloping crown front ends
in a lower, slightly pointed, forward-projecting brow that wraps over the native moss-green brim and
hides the little brown tip on both upright and lowered poses. Move the LAVENDER lip slant down by
about ONE logical pixel only at the forehead and open its middle curve around the exposed peach
cheek and gray eye, which stay fully uncovered. The outside rear indentation is too deep in image 1
and exposes a few green pixels halfway up behind the head; make the notch at the left back edge 1–2
logical pixels shallower and slightly rounder. Hem remains cropped to the shoulders with compact
overall mass. The face notch opens all the way to the right, light lavender line #9a8fb0 replacing
dark ink along the notch itself, a one-block-wide crisp pixel line. Flat #5c5466 base cloth; only
one small #3a3440 connected fold at the hem; #1b1424 thin crisp ink on exterior. Match the coarse
logical pixel grid of source reference. The reference pose has black and green art; draw NONE of
that, only lavender clothing with TRUE transparency through every face cutout. Four isolated
hood-only silhouettes, transparent outer canvas, same 2×2 layout, no shadows, gradients, face,
background, or other objects.
```

### Herald

```text
Use case: precise-object-edit. Edit reference 1, an isolated game pixel art hood sheet, four 32x32
frames displayed as a transparent 2x2 square with identical layout. Keep the outer contour,
transparent face cutout alpha, exact pixel stair-step grid, and the short dark fold at each left
shoulder. Add a connected single logical pixel wide muted lavender #9a8fb0 binding right along the
INNER curved C-shaped edge of the large transparent cheek notch on the right, coming diagonally down
from the brow and bending behind the cheek. The lavender pixels touch transparent pixels in the
right notch and never project into the transparent area. Image 2 is the historic same silhouette;
use it for the direction of the edge, omit its dark diagonal bands. Image 3 illustrates overlay fit
only. Remove the stray crown speck to make the rim the only light accent. Preserve the existing
gray-purple #5c5466 flat base cloth, black plum #1b1424 exterior, and one short #3a3440 shoulder
fold. Keep the angular grid exact, single pixel steps, no blur, no surface texture. Output four
isolated hoods on TRUE transparent alpha, no face, characters, shadows or backdrop.
```

### Stormcaller

```text
Use case: stylized-concept. Production game pixel art, pixel-perfect hard nearest-neighbor pixels.
Draw a NEW fitted right-facing stormcaller cloth hood overlay, isolated and transparent. Output
layout a 2×2 square, frames 0,1,2,3 in reading order. Image 1 shows the actual pose crops on four
32×32 logical cells enlarged ×16, for precise fit. Image 2 (Herald) is the hood form reference only,
including the big right-side C-shaped transparent face opening, curved crown, low shoulder and dark
outline. Image 3 rows show native unpainted pose, problematic large HEAD hood, older hood
respectively, across four frames. Stormcaller's current oversized hood (middle row of image 3)
balloons upward and trails too far onto the torso. Redraw it as a neat compact rounded crown at the
blue hairline, with a drape tapering at the shoulder and outer wisps of the native blue hair allowed
to emerge behind. Keep the turquoise eye, peach nose and cheek and cyan earring fully visible
through a generous right-facing notch. Keep silver armor and chest clear. Hood breadth about 21–24
logical pixels and height about 18–21, much smaller than the middle row. In every pose the FACE
NOTCH must contain all the skin and eye pixels of image 1 and be genuinely transparent, and the
fabric should fit the pose directly. Draw big contiguous solid #5c5466 muted gray-violet cloth, thin
#1b1424 dark outline on OUTER perimeter, only ONE short small contiguous dark #3a3440 fold low on
the back of the hood. The ONLY light accent is an unbroken 1 logical pixel thick muted lavender
#9a8fb0 tailored binding directly bordering the transparent face notch, from the brow around behind
the cheek, crisp angular right-facing crescent. Flat matte fills, crisp squared pixel stairs,
preserve a clear margin around each cell. Frames 1 and 2 have identical art relative to the head;
only the second shifts down one pixel with breathing. Frame 3 slightly lifts the brim to expose the
upward-looking profile. Return alpha PNG with four hoods ONLY, no face, no underlying hair, no
clothes, no shoulders, no character, no grid, no ground, no gradient, no ornamental stripes and no
highlights at the crown. Match the coarse logical pixels of the reference.
```
