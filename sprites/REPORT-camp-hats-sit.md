# Шапки для сидячих героев · #452

Шесть шапок, 12 листов. Каждый лист — **128×32 px**, четыре клетки **32×32 px**. Общий якорь **[16,30]**, у капюшона **[16,11]**. Альфа 0/255, прозрачное поле от края клетки — минимум 1 px.

| Лист в `out/` | Силуэт Ш×В, px | Байт | Цветов с контуром | Цвета помимо контура |
|---|---:|---:|---:|---|
| `hat_banner_sit.png` | 10×18 | 292 | 5 | `#8a92a0` `#4c525e` `#b8562e` `#e08a50` |
| `hat_crown_sit.png` | 10×6 | 220 | 5 | `#c99a3b` `#7a5520` `#3a2a5c` `#ffe8a0` |
| `hat_crown_sit_mount.png` | 13×5 | 233 | 5 | `#c99a3b` `#7a5520` `#3a2a5c` `#ffe8a0` |
| `hat_feather_sit.png` | 9–10×8–9 | 228 | 5 | `#2c3a6e` `#4a5c9e` `#f4f4f0` `#b8c4d0` |
| `hat_halo_sit.png` | 10×5 | 206 | 5 | `#fff4c0` `#ffd66a` `#b08a2a` `#a8946c` |
| `hat_hood_sit.png` | 23×25 | 633 | 5 | `#3a3440` `#5c5466` `#9a8fb0` `#c8c8d0` |
| `hat_hood_sit_herald.png` | 25×25 | 548 | 5 | та же палитра |
| `hat_hood_sit_ranger.png` | 27×23 | 643 | 5 | та же палитра |
| `hat_hood_sit_spearmaiden.png` | 29×20 | 661 | 5 | та же палитра |
| `hat_hood_sit_stormcaller.png` | 30×23 | 606 | 5 | та же палитра |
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

Капюшон накрывает макушку и ниспадает к плечам. Для каждой из пяти посадок вырез справа подогнан под глаза, щёку и подбородок. У Копейщицы прозрачная прорезь оставляет перед капюшоном острие и древко. Капюшон рисуется своим цветом. Точки привязаны к `top` с поправками на наклон головы. Между кадрами дыхания 1 и 2 точка опускается на один пиксель вместе с героем.

Для капюшона берётся `hats.hood.anchor` **[16,11]**, чтобы ткань продолжалась ниже точки посадки. `sheet: "base"` у Кузнеца ссылается на `hats.hood.file`, четыре именных ключа `sheet` — на `hats.hood.variants`. Координаты левого верхнего угла клетки получаются вычитанием якоря из точки кадра. [Точки и листы](out/hats-sit.json)

Рога в варианте `part` заходят на непрозрачную строку `row` минимум на 2 px с каждой стороны. Низ нимба — на `top.y - 3`. Для пар `no` превью показывает героя с серым крестиком. По §10 это относится к капюшону у Стража, Ведьмы и Алхимика.

## Проверка

Просмотрены все 20 кадров в сравнении ×4 и крупно в ×8. Слева базовый `HEAD` `450148c`, справа новые листы. Ткань прилегает к голове и уходит на плечо. В проёмах читаются лицо, глаза и бороды Кузнеца и Герольда. У Ranger и Herald края родных капюшонов не выступают за новый силуэт. В проёме Ranger местами остаются тёмно-оливковые пиксели у глаза и щеки. Острие и древко Копейщицы читаются поверх ткани во всех четырёх позах. [Сравнение ×4 и ×8](shots/camp-hats-sit-fix.png)

Общий лист содержит 192 сочетания в ×4 и ×2. Ряд кадра 1 показывает пять героев в капюшонах и три другие посадки. [Общий лист](shots/camp-hats-sit.png) · [Ряд кадра 1](shots/camp-hats-sit-row.png)

Доля изменившейся альфы рассчитана для каждого кадра как число различий из 1024 пикселей клетки. Последний столбец использует только объединение непрозрачных областей двух версий. Сравнение сделано по координатам листа.

| Лист | Кадр 0 | Кадр 1 | Кадр 2 | Кадр 3 | Весь лист | Среди непрозрачных в любой из версий |
|---|---:|---:|---:|---:|---:|---:|
| `hat_hood_sit.png` | 16,7 % | 19,1 % | 19,1 % | 19,1 % | 759/4096 · 18,5 % | 45,0 % |
| `hat_hood_sit_ranger.png` | 10,1 % | 9,2 % | 9,2 % | 9,3 % | 386/4096 · 9,4 % | 21,4 % |
| `hat_hood_sit_herald.png` | 10,4 % | 10,6 % | 10,6 % | 12,2 % | 449/4096 · 11,0 % | 25,9 % |
| `hat_hood_sit_stormcaller.png` | 9,8 % | 10,3 % | 10,3 % | 8,7 % | 399/4096 · 9,7 % | 21,0 % |
| `hat_hood_sit_spearmaiden.png` | 21,1 % | 20,1 % | 20,4 % | 21,8 % | 854/4096 · 20,8 % | 48,6 % |

Все пять листов имеют размер 128×32 px, используют пять цветов стоящего капюшона и альфу 0/255. Границы каждой клетки оставляют по 1 px или больше. Между кадрами 1 и 2 содержимое клетки совпадает побайтно, точка посадки смещается на `[0, 1]`. У всех пяти героев обновлены точки `place.<hero>.hood`. Проверены якорь `[16,11]`, имена вариантов и остальные точки. 216 остальных файлов `out/`, включая семь листов других шапок и листы героев, побайтно совпадают с `450148c`.

## Исходники и сборка

Встроенный ImageGen получил два изображения на героя. Первое содержит четыре позы из его `out/<hero>_sit.png`, кропы 32×32 без новой одежды, увеличенные ближайшим соседом до 512×512 и уложенные в сетку 2×2. Второе представляет прямоугольный фрагмент ткани из первого кадра `out/hat_hood.png`, область `(28,36)–(47,51)` без наружного края, с увеличением ×20. Предыдущие сидячие капюшоны использованы для сравнения готового результата с HEAD.

| Исходник ImageGen | Игровой лист | Референс посадки |
|---|---|---|
| [`camp_hat_sit_hood_base.png`](_generated/camp_hat_sit_hood_base.png) | `out/hat_hood_sit.png` | `out/smith_sit.png` |
| [`camp_hat_sit_hood_ranger.png`](_generated/camp_hat_sit_hood_ranger.png) | `out/hat_hood_sit_ranger.png` | `out/ranger_sit.png` |
| [`camp_hat_sit_hood_herald.png`](_generated/camp_hat_sit_hood_herald.png) | `out/hat_hood_sit_herald.png` | `out/herald_sit.png` |
| [`camp_hat_sit_hood_stormcaller.png`](_generated/camp_hat_sit_hood_stormcaller.png) | `out/hat_hood_sit_stormcaller.png` | `out/stormcaller_sit.png` |
| [`camp_hat_sit_hood_spearmaiden.png`](_generated/camp_hat_sit_hood_spearmaiden.png) | `out/hat_hood_sit_spearmaiden.png` | `out/spearmaiden_sit.png` |

Ниже задания для выбранных исходников. К общему тексту каждой группы добавлялся абзац соответствующего героя.

### Smith и Herald

```text
Full equipment overlay sheet, production pixel art. Image 1 shows the exact reference hero, four 32×32 pixel crops magnified in a 2×2 square, with anchor at local x16 y11. Draw a new fitted full purple hood over the existing head in EACH referenced crop. Keep the overlay registered to the existing top of the head, eye, face and shoulder in each crop. Output the hood layer alone in each quadrant on full alpha transparency, no hero. Same exact scale as reference, hard 32×32-like pixel cluster edges, modest peak or round crown rising only about 2–3 px above the referenced skull, finish by shoulder level, open face notch on RIGHT to show the actual eye and cheek. The hood must be large enough to wear over the original native hood. Material is dark plum outlines (#1b1424), drab gray-violet cloth (#5c5466), a chunky shadow-purple crease (#3a3440), very short dim lavender glint (#9a8fb0), a tiny silver (#c8c8d0) fastener. Image 2 informs only material. No characters, weapons, scene, text, backgrounds, soft shading or cast shadows. Four transparent quadrants 0,1,2,3 in reading order. Make 1 and 2 identical in local space, with a slight clasp glint variation only. The left edge must form a single full, continuous, rounded curtain from the crown down across the back of the old headgear to the shoulder. It has NO indentation or hook on the left of the skull. The face opening on the RIGHT should be a relatively low cutout around the exposed skin and beard only. Keep the entire old front brim hidden by the new purple brow right down to where the eye starts. Keep opaque cloth below the cheek where the old hood goes around the chin; it should end in a draped edge and hold the clasp beneath the face. The new form is a cloth hood physically worn over the old headgear, with a robust domed skull and a deep rounded scallop at the right. Image 2 is a rectangular crop of flat colors and fabric clusters, with no shape information.

smith — Smith has a bare brown scalp, eye, warm cheek and short full dark beard. Enclose the back of his bare head and cover his scalp upper half, give the silver clasp on his shoulder some clearance from the beard. Keep the face including its eye and beard visible in all four poses.

herald — Herald wears a burgundy hood with gold brim. Cover burgundy and gold from crown to neckline. The skin and beard are a small area toward the right. The right opening should reveal those existing facial features without disclosing the gold trim.
```

### Ranger и Stormcaller

```text
Create a four-frame full head covering for a 32×32 pixel character, as a registered EQUIPMENT OVERLAY texture. First image: four actual pose cells enlarged, 2×2. Draw the new cloth shape above these skulls at the exact same position and pixel scale. Return ONLY the isolated new purple hood layer, no hero pixels whatsoever, and with authentic transparent alpha including the cheek opening. Second image: fabric swatch from inside a standing hood, material, shading and palette only. Five swatches: #1b1424 outline, #3a3440 deep plum fold, #5c5466 gray-purple fabric, tiny short muted #9a8fb0 highlight, tiny #c8c8d0 clasp. Low contrast cloth. Draw straightforward heavy round drape with no fancy tails, face turned right, top rounded or modestly peaked and 2-4 original pixels bigger than the head. All four 32×32 logical quadrants must be distinct and aligned to supplied poses. Same local geometry for quadrants 1 and 2. Solid transparent PNG surrounding every cloth shape. No props, character, text, labels, frame lines, or soft shading.

ranger — Ranger wears olive native hood that MUST be completely hidden by the overlay. Make the new exterior a rounded stepped dome continuing as a smooth back curtain over the shoulder, and include a thin purple near-side folded front rim descending at the far-right edge next to his cheek and connecting to the small clasp collar below. The face is still plainly visible through a small CLEAR oval opening entirely on the right, with opaque cloth on far right, below his cheek, and above the eyebrow. Side profile of a cloth hood closed around the neck. Pixel art face opening is about 6 to 8 native pixels wide and 6 pixels tall, leaving his real eye and cheek visible. In supplied 32-pixel crops the eye/cheek is around x19–24 and y17–23. The crown must cover the existing brim and shade above this window. All existing olive green cloth stays under the overlay, including to the right of the cheek. Can leave the olive shoulder visible.

stormcaller — Stormcaller has long blue hair that should be visible in trails passing OUT from underneath the cloth, so draw a simple solid rounded cap wrapping JUST the skull and forehead. The hood is a smooth domed hood without holes, strange jagged protrusions or windblown tails. Start the back of the hood at the back edge of the skull, near local x6, about 2–3 px left of the skull. Leave the actual flying blue ponytail/tresses well outside the hood. One continuous smooth stepped left contour, finishing as a short purple shoulder fold. It should read like a chunky fabric object, clearly discrete from her hair. Right-facing face is around x19–25 y16–22 in 32×32. Concave opening on RIGHT, leave the original blue eye and peach cheek clear. Silver clasp low near neck.
```

### Spearmaiden

```text
Draw a new full hood EQUIPMENT LAYER sprite sheet fitted directly onto Image 1, each 32×32 quadrant enlarged and in exact reading order. Image 1 is the pose/registration reference. Image 2 is a rectangular swatch of the standing hood's gray-purple material, not a silhouette. Draw one opaque purple cloth hood per quadrant, then export only that cloth silhouette with actual transparent background. Four quadrants, hard-edged stepped pixel clusters, 2–3 px outside the top and sides of the skull, suspended in the exact native crop positions from Image 1. Subtly pointed or rounded dome, gray purple #5c5466 with #1b1424 outline, short understated lavender #9a8fb0 highlight, dark plum #3a3440 crease and a tiny silver #c8c8d0 clasp. The back hangs below the head to the shoulder. Face opening smoothly scalloped on the right, with face, body, props and backdrop invisible in this output. No collar strip across the face. Keep the two middle poses identical locally, with tiny clasp lighting change permissible. Output 2×2 transparent square RGBA sheet.

spearmaiden — Spearmaiden has a pale spearpoint and a tan narrow shaft in the foreground, left of her face. The closest part of the spear runs around x8–12 (of 32) in the exact reference with slightly different slope in frame 0, and otherwise x9–11. The hood must be split into a back flap (left of shaft) and the main head-wrapping hood (right of shaft) with a 2 to 4 logical pixel truly clear nearly vertical channel between them, slightly slanted in frame 0, open at both ends. Include both fabric pieces, but do not paint the spear; the reference weapon shines through the clear slit. Keep the full tip region transparent as well. The other clear cutout, open at the right edge, follows the existing peach cheek and eye. Keep the main panel generously rounded around the skull and drape to shoulder level.
```

`load_hood` переносит альфу и цвет из исходников ImageGen в новые прямоугольники `HOOD_BOUNDS` штатным семплированием. Для обеих фаз дыхания берётся сгенерированный кадр 1, чтобы обеспечить точный сдвиг силуэта вместе с головой. Полные исходные PNG ImageGen сохранены. Попиксельных правок контура при сборке не потребовалось.

Команда сборки из `sprites/` с эталоном ревью.

```sh
python3 build_camp_hats_sit.py --compare 450148c
```
