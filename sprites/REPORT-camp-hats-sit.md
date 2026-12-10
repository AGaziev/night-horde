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
| `hat_hood_sit_herald.png` | 25×25 | 375 | 4 | та же палитра |
| `hat_hood_sit_ranger.png` | 27×23 | 441 | 4 | та же палитра |
| `hat_hood_sit_spearmaiden.png` | 27–28×19–20 | 534 | 4 | та же палитра |
| `hat_hood_sit_stormcaller.png` | 30×23 | 436 | 4 | та же палитра |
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

## Проверка

[Сравнение с HEAD `c889be8` в ×4 и ×8](shots/camp-hats-sit-fix.png) показывает все четыре кадра каждого из пяти героев до и после. В ×8 просмотрены посадка, край ткани, проём лица и складки в каждом кадре. [Общий лист — 192 сочетания в ×4 и ×2](shots/camp-hats-sit.png) · [Ряд кадра 1](shots/camp-hats-sit-row.png)

В каждом кадре проверены один связный тёмный участок складки и один короткий блик из 1–4 пикселей. Альфа и краевой контур Ranger, Herald и Stormcaller совпадают с HEAD. Размер листов **128×32 px**, альфа **0/255**, прозрачное поле — минимум 1 px. Кадры 1 и 2 используют одинаковую клетку и сдвиг точки `[0, 1]`. Якорь `[16,11]`, имена вариантов и точки других шапок совпадают с HEAD. **216** остальных файлов в `out/` побайтно совпадают с `c889be8`.

Число пикселей с изменившейся альфой в координатах листа и точки `place.<hero>.hood` после пересчёта.

| Герой | Кадр 0 | Кадр 1 | Кадр 2 | Кадр 3 | Точки по кадрам |
|---|---:|---:|---:|---:|---|
| smith | 87 | 178 | 178 | 181 | `[55,47]` · `[51,54]` · `[51,55]` · `[53,54]` |
| ranger | 0 | 0 | 0 | 0 | `[54,47]` · `[51,52]` · `[51,53]` · `[48,51]` |
| herald | 0 | 0 | 0 | 0 | `[54,47]` · `[50,52]` · `[50,53]` · `[49,54]` |
| stormcaller | 0 | 0 | 0 | 0 | `[54,46]` · `[50,52]` · `[50,53]` · `[50,53]` |
| spearmaiden | 119 | 99 | 99 | 145 | `[53,47]` · `[53,52]` · `[53,53]` · `[52,49]` |

## Исходники и сборка

Все контуры и ткань получены во встроенном ImageGen. Для Ranger, Herald и Stormcaller входом были принятые игровые листы из `c889be8`. Каждая клетка увеличена ближайшим соседом до 512×512 и уложена в сетку 2×2. Для Кузнеца и Копейщицы использованы кропы поз 32×32 по точкам HEAD с тем же увеличением. Дополнительными референсами стали кадр 0 принятого капюшона Кузнеца и первый кадр капюшона Herald для манеры края и проёма Копейщицы.

| Исходник ImageGen | Игровой лист | Референс |
|---|---|---|
| [base rev3](_generated/camp_hat_sit_hood_base_rev3.png) | [Кузнец](out/hat_hood_sit.png) | [Поза](out/smith_sit.png) и кадр 0 капюшона из HEAD |
| [ranger rev3](_generated/camp_hat_sit_hood_ranger_rev3.png) | [Ranger](out/hat_hood_sit_ranger.png) | Капюшон Ranger из HEAD |
| [herald rev3](_generated/camp_hat_sit_hood_herald_rev3.png) | [Herald](out/hat_hood_sit_herald.png) | Капюшон Herald из HEAD |
| [stormcaller rev3](_generated/camp_hat_sit_hood_stormcaller_rev3.png) | [Stormcaller](out/hat_hood_sit_stormcaller.png) | Капюшон Stormcaller из HEAD |
| [spearmaiden rev3](_generated/camp_hat_sit_hood_spearmaiden_rev3.png) · [ready rev3](_generated/camp_hat_sit_hood_spearmaiden_ready_rev3.png) | [Копейщица](out/hat_hood_sit_spearmaiden.png), кадры 0–2 и 3 соответственно | [Поза](out/spearmaiden_sit.png), край и проём Herald из HEAD |

У трёх принятых капюшонов сборка переносит новый цвет ткани внутрь альфы прежнего исходника ImageGen. У Кузнеца и Копейщицы масштаб и положение выбраны по альфе новых исходников и поз. Две панели Копейщицы переносились на сетку по отдельности, чтобы подогнать сгенерированную прорезь по древку. После квантования исправлены шесть пикселей с цветом случайной тени в исходных клетках. Полные исходные PNG лежат в локальной папке `_generated/`.

```sh
python3 build_camp_hats_sit.py --compare HEAD
```

## Задания ImageGen

### Smith

```text
Create one transparent 2×2 sprite sheet of four compact fitted cloth hood overlays for a right-facing seated
blacksmith. Image 1 shows his actual four pose crops (quadrants 0,1,2,3) on the 32×32 logical grid at 16×
scale and is for registration only, never paint the underlying man. Image 2 is the accepted pose-0 hood
profile and is the form reference: brow forward over the brown scalp, clear deep right-facing face and beard
opening, and a shallow arched bottom with two short ends at the shoulder. Make a newly drawn interpretation of
that SAME form in all poses. Keep the brow above the eye around logical y15, leave his eye, beard, broad pale
gray shoulder armor and brown arm clear and the chest uncovered. The back hem arcs up from the shoulder and
must hug the head, especially in frames 1–3. Place the crown near x15 y7 in all four, outer bounding region
about x2..24 y6..29. DO NOT stretch the hood down over his silhouette. Four aligned isolated hood cutouts
only, no body, face, background, or grid, true alpha. Flat blocky 32×32 game pixel art. Mostly solid muted
purple gray #5c5466, 1-pixel dark plum outline #1b1424, ONE short connected dark fold #3a3440 at shoulder, ONE
small dim #9a8fb0 glint at crown (two or three pixels). No diagonal stripes, no hatching, no other lighting.
```

### Ranger, Herald и Stormcaller

```text
Edit this transparent 2×2 pixel-art hood sprite sheet, identical square canvas and registration (four 32×32
frames enlarged by nearest neighbour). Preserve every exterior silhouette and face opening exactly, and keep
the outline in dark aubergine #1b1424. Replace the fabric decoration with an almost completely flat muted
solid purple-gray #5c5466. Exactly ONE small contiguous low-contrast curved fold in #3a3440 at the shoulder
and ONE very short subdued 2–3 logical pixel glint #9a8fb0 near the brow or crown, in each frame. At least 85%
of the cloth interior is a single solid midtone. The fold is a short local shape, never a ribbon across the
hood. Remove the old diagonal bands, hatching, silver dots, glows, gradients, and extra creases. Maintain any
true transparent hole and the transparent canvas, return hood art alone as alpha PNG. No characters, shadows,
text, frame divisions, or other objects. Same fabric shading locations across the breathing frames.
```

### Ranger, уточнение

Входом был [первый проход Ranger](_generated/camp_hat_sit_hood_ranger_pass1_rev3.png).

```text
Edit the attached pixel art for the production Ranger hood sprite, 2×2 square, preserve all 4 silhouettes and
the right face hole. The entire current bright LAVENDER RIM around the face opening must be painted the same
exact flat gray-purple #5c5466 as the large hood surface; the only outline is dark #1b1424. No light rim
whatsoever around the hole. Keep exactly ONE tiny crown glint (a single 2×1-pixel dash) and ONE small dark
fold at the bottom, as already placed. Nothing else changes. Transparent RGBA background and through all 4
face holes. The midtone fabric occupies all remaining interior pixels. Keep exact hard pixel blocks, no
gradients. Return the isolated four hoods only.
```

### Spearmaiden, первый лист

```text
Draw a NEW dark gray-violet cloth hood for the right-facing seated spear maiden. Return just a transparent
alpha 2×2 sprite sheet with four hood-only cells aligned to image 1. Image 1 shows four original poses at 16×
scale (logical 32×32 pixels, frames 0,1,2,3). Image 2 shows Herald's hood solely as inspiration for a calm
rounded cloth edge with a clean deep right-side crescent opening, not a tracing stencil. The crown must wrap
Spearmaiden's existing brown hair and finish cleanly at the shoulder. Place the rounded main cap right of her
spear; include one broad simple back panel left of the shaft. Across the two cloth panels there is an
uninterrupted narrow transparent slit following the exact light spearpoint and wood shaft in each crop (tip
around x12–14 y5–12, shaft slopes from x13 to x9 or 10 by y29). Keep that tip and shaft fully visible through
alpha and leave a large smooth right cutout around the exposed skin and eye at x19–24 y22–27. No painted spear
or character pixels. A dark single stepped outer rim #1b1424, big flat solid gray-violet #5c5466 panels, one
dark plum #3a3440 short fold and one very short muted #9a8fb0 glint in each frame. The cloth is dark, matte,
smooth, continuous and visibly hood-shaped. No white or gray hairlike filaments, stripes, serrations, tufts,
dense detail, highlights along the rim, gradients, shadows or background. Retain the four canvas positions
exactly. Use true pixel stairs on the same logical grid.
```

### Spearmaiden, ткань и прорезь

Входом был [первый проход Копейщицы](_generated/camp_hat_sit_hood_spearmaiden_pass1_rev3.png) вместе с позами и референсом Herald.

```text
Edit the first hood-only pixel sprite sheet for a 32×32 game. The second image shows the original cropped
seated spear maiden poses for alignment. The third is a reference for the way the face opening and the rounded
cloth edge should look. Keep 4 cells in a 2×2 square, with generous clear margins, and return transparent hood
overlay ONLY. In the first image, smooth the jagged back panel and round its upper left corner. It should be a
SINGLE big flat panel of #5c5466 with a crisp #1b1424 border, no interior shading or decoration at all on the
rear (left) of the spear. On the main panel use one SHORT dark fold close to the lower hem, around 4 logical
pixels long, and one 2-pixel muted crown glint. Erase both long dark diagonal stripes. The main panel retains
a large smooth right notch around the cheek. Tilt the spear channel so it runs from about x13 at crown height
towards x10 at shoulder height, as in the actual game poses. This is a true alpha slit, never draw any spear.
Let it be wider at the spearhead and narrow after it, with clear surrounding alpha. The two edges should be
smooth straight runs with just a few pixel steps. All four poses look like dark smooth thick cloth with large
matte panels, one fold and one glint per hood. Crisp logical pixel grid, no writing, text, guides, props,
bodies or background.
```

### Spearmaiden, отдельно кадр 3

```text
Draw a SINGLE transparent pixel art hood equipment overlay, fitted precisely over the game character in image
1. Image 1 is the exact 32×32 final seated pose crop, magnified 16×. It is the only registration reference.
Image 2 shows the desired rounded brim and matte cloth style only. The brown-haired woman looks RIGHT, up from
a seated position. Her pale face is positioned LOW, logical x19–22, y25–30. Draw a smooth rounded hood
wrapping the brown hair with an open crescent facing down and right: a cap over the head with broad side drape
down behind her ear. The hood must be open at the right and bottom around her pale face. There is NO
forward-pointing jaw flap at the bottom; the bottom right corner of the cloth ends behind the cheek at around
x17–18. Preserve the bottom-space silhouette of her face. Align left and right cloth masses behind her
vertical spear. The spear itself must be completely absent from this art, represented by a true alpha gap. The
spearhead is centered x13 and y10–16. At y17–28 the shaft goes from x12 to x11. The foreground slit should be
narrow and smooth, and the two opaque fabric masses should look like ONE rounded hood interrupted by that
spear. No ragged edges, tails, or multiple points. One thin ink outline #1b1424, one broad flat solid fill
#5c5466, one short #3a3440 fold low on the hood, one tiny muted #9a8fb0 glint near the crown. Clean hard pixel
stairs on the same logical 32px grid. Transparent background, isolated single overlay only, no face, weapon,
hair, body, text or decoration.
```

### Spearmaiden, уточнение прорези в кадре 3

Входом был [первый проход кадра 3](_generated/camp_hat_sit_hood_spearmaiden_ready_pass1_rev3.png) вместе с позой кадра 3.

```text
Edit this single transparent pixel-art hood overlay. Preserve the cap’s outer rounded contour, the exact low
right face opening, the lower hems and the two cloth colors and accent shapes. Change ONLY the transparent
spear slit. Open the slit ALL THE WAY THROUGH THE TOP contour so the hood is now TWO COMPLETELY DISCONNECTED
cloth panels, divided by true transparency. Erase the little bridge over the channel. The slit should be about
3 logical pixels wide all the way from above the crown through y16 to clear the wide bright spear tip, about
2–3 px wide below for the shaft. Its center slopes modestly LEFT going down, matching the spear reference in
image 2. Maintain same profile and palette, one dark fold at back hem, one tiny pale glint on right crown. The
original hero is for slit alignment only, output just the two cloth shapes on true transparent alpha. Do not
draw any spear effect or weapon itself.
```
