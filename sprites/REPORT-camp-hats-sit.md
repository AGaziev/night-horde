# Шапки для сидячих героев · #452

Шесть шапок, 12 листов. Каждый лист — **128×32 px**, четыре клетки **32×32 px**. Общий якорь **[16,30]**, у капюшона **[16,11]**. Альфа 0/255, прозрачное поле от края клетки — минимум 1 px.

| Лист в `out/` | Силуэт Ш×В, px | Байт | Цветов с контуром | Цвета помимо контура |
|---|---:|---:|---:|---|
| `hat_banner_sit.png` | 10×18 | 292 | 5 | `#8a92a0` `#4c525e` `#b8562e` `#e08a50` |
| `hat_crown_sit.png` | 10×6 | 220 | 5 | `#c99a3b` `#7a5520` `#3a2a5c` `#ffe8a0` |
| `hat_crown_sit_mount.png` | 13×5 | 233 | 5 | `#c99a3b` `#7a5520` `#3a2a5c` `#ffe8a0` |
| `hat_feather_sit.png` | 9–10×8–9 | 228 | 5 | `#2c3a6e` `#4a5c9e` `#f4f4f0` `#b8c4d0` |
| `hat_halo_sit.png` | 10×5 | 206 | 5 | `#fff4c0` `#ffd66a` `#b08a2a` `#a8946c` |
| `hat_hood_sit.png` | 23×23 | 376 | 5 | `#3a3440` `#5c5466` `#9a8fb0` `#c8c8d0` |
| `hat_hood_sit_herald.png` | 27×23 | 385 | 5 | та же палитра |
| `hat_hood_sit_ranger.png` | 27×23 | 368 | 5 | та же палитра |
| `hat_hood_sit_spearmaiden.png` | 25×24 | 493 | 5 | та же палитра |
| `hat_hood_sit_stormcaller.png` | 27×24 | 379 | 5 | та же палитра |
| `hat_horns_sit.png` | 10×7 | 219 | 6 | `#e8dcc0` `#a8946c` `#5a5a68` `#521f27` `#d0342c` |
| `hat_horns_sit_mount.png` | 16×8 | 220 | 5 | `#e8dcc0` `#a8946c` `#5a5a68` `#d0342c` |

Контур `#1b1424` и материальные цвета взяты из палитр стоящих шапок. На тонких частях пера, кольца и рогов цветные пиксели образуют внешний край. В четырёх фазах движутся вымпел и перо, меняются блики на венце, нимбе и застёжке капюшона. Руна рогов загорается в кадре 3.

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

Капюшон накрывает макушку и ниспадает к плечам. Для каждой из пяти посадок вырез справа подогнан под глаза, щёку и подбородок. У Копейщицы прозрачная полоса оставляет перед капюшоном острие и древко. Капюшон рисуется своим цветом. Точки привязаны к `top` с поправками на наклон головы. Между кадрами дыхания 1 и 2 точка опускается на один пиксель вместе с героем.

Для капюшона берётся `hats.hood.anchor` **[16,11]**, чтобы ткань продолжалась ниже точки посадки. `sheet: "base"` у Кузнеца ссылается на `hats.hood.file`, четыре именных ключа `sheet` — на `hats.hood.variants`. Координаты левого верхнего угла клетки получаются вычитанием якоря из точки кадра. [Точки и листы](out/hats-sit.json)

Рога в варианте `part` заходят на непрозрачную строку `row` минимум на 2 px с каждой стороны. Низ нимба — на `top.y - 3`. Для пар `no` превью показывает героя с серым крестиком. По §10 это относится к капюшону у Стража, Ведьмы и Алхимика.

## Проверка

На сравнении ×4 просмотрены все 20 кадров капюшона на героях. Слева — Git HEAD `2417c86`, справа — новый арт. Вырезы оставляют лица открытыми, родные капюшоны Ranger и Herald укрыты, копьё остаётся перед тканью. В кадрах 1–2 капюшоны опускаются вместе с головами на 1 px. [Сравнение ×4](shots/camp-hats-sit-fix.png)

Общий лист содержит 192 сочетания в ×4 и ×2. В ряду кадра 1 видны пять применимых капюшонов в ×2. [Общий лист](shots/camp-hats-sit.png) · [Ряд кадра 1](shots/camp-hats-sit-row.png)

У всех 12 листов проверены размер, прозрачные поля, альфа и вес. У пяти капюшонов альфа каждого кадра совпадает с HEAD. Якорь `[16,11]`, варианты и точки посадки сохранились, поэтому `hats-sit.json` совпадает с HEAD побайтно. Семь остальных сидячих листов шапок и листы героев также совпадают побайтно.

## Исходники и сборка

ImageGen получил два референса на вариант. Первый подготовлен из соответствующего листа капюшона из HEAD и задаёт принятый силуэт. Второй подготовлен из четырёх кадров сидячего героя и задаёт посадку. Оба референса увеличены ближайшим соседом и разложены в сетку 2×2. Исходники ниже — прозрачные листы ImageGen в той же раскладке. Порядок кадров слева направо, сверху вниз.

| Исходник ImageGen | Игровой лист | Референс посадки | Дополнение к заданию |
|---|---|---|---|
| [`camp_hat_sit_hood_base.png`](_generated/camp_hat_sit_hood_base.png) | `out/hat_hood_sit.png` | `out/smith_sit.png` | Fit the seated Smith. Keep the low modest brow extension and the deeply scooped cutout exposing his eye, cheek and beard. |
| [`camp_hat_sit_hood_ranger.png`](_generated/camp_hat_sit_hood_ranger.png) | `out/hat_hood_sit_ranger.png` | `out/ranger_sit.png` | Fit the seated Ranger. Preserve the especially wide overhanging brow and generous back coverage from image 1, so that the green native hood in image 2 will be entirely covered. |
| [`camp_hat_sit_hood_herald.png`](_generated/camp_hat_sit_hood_herald.png) | `out/hat_hood_sit_herald.png` | `out/herald_sit.png` | Fit the seated Herald. Preserve the long pointed upper rim, tall open notch and lower corner of image 1, so that the burgundy native hood in image 2 will be entirely covered. |
| [`camp_hat_sit_hood_stormcaller.png`](_generated/camp_hat_sit_hood_stormcaller.png) | `out/hat_hood_sit_stormcaller.png` | `out/stormcaller_sit.png` | Fit the seated Stormcaller. Preserve the sweeping wider left back edge and the open face nook from image 1. Blue hair and face are in the pose reference only. |
| [`camp_hat_sit_hood_spearmaiden.png`](_generated/camp_hat_sit_hood_spearmaiden.png) | `out/hat_hood_sit_spearmaiden.png` | `out/spearmaiden_sit.png` | Отдельный запрос ниже. |

Общий запрос для первых четырёх строк. К нему добавлялась фраза из таблицы.

```text
Redraw this hood as fresh production pixel art. Image 1 supplies the ACCEPTED OUTER STENCIL and 2×2 sprite grid. Image 2 shows the corresponding seated hero poses and is placement reference only. Keep the outside edge and the open face notch in all four quadrants pixel-locked to image 1. Repaint the INSIDE of the stencil: make a new chunky branching cloth crease with one dark plum fold and one short broken muted lavender highlight, following cloth from the crown toward the falling back panel. Place the new crease INSIDE the silhouette and take out the original isolated three-step highlight on the crown. Give the tiny silver clasp a one-pixel highlight motion across the four frames. Repaint the main field in the same restrained purple-grey pixel palette: #1b1424 near-black outline, #3a3440 shadow, #5c5466 fabric, #9a8fb0 dim bevel, #c8c8d0 clasp. The difference in cloth shading should read plainly after reduction back to 32×32 per quadrant. The alpha silhouette is exactly the same as image 1: the scoop is open to the outer background on the RIGHT so it will reveal the hero's face, the fabric rises in a stepped rounded crown and drapes down and left over the shoulders, the dark outline and all empty space stay aligned. Preserve the same dimensions, scale, cell offsets, silhouette, and unpainted margins in the four quadrants. Frame order is top-left settling down, top-right inhale, bottom-left exhale, bottom-right warming hands. Frame 1 and 2 hold the same hood shape in local space, with tiny changes to the clasp. Return only these four isolated repainted cloth pieces on a genuinely transparent square RGBA background, with hard square pixel clusters. No visible checkerboard, body, face, spear, text, gradients or cast shadow.
```

Запрос для Копейщицы.

```text
Precisely repaint only the fully opaque fabric in the center of the MAIN RIGHT-HAND PIECE in each quadrant of image 1. Image 1 is the approved isolated hood overlay for Spearmaiden; image 2 is the corresponding seated character pose and is for fit reference. Keep the four quadrant positions, outer silhouette, face opening, left-hand back flap, negative space and spear slit pixel-for-pixel aligned to image 1. Trace the existing alpha boundary exactly. The slit is an actual clear vertical gap between the main right-hand piece and the unchanged small left-hand piece. Its walls and width follow the original artwork individually in each of the four poses. This is a material-only repaint and you must leave the entire left half and both walls of the slit untouched. Inside the main right piece, replace the existing three-step light mark at the crown with a short downward branch, adding a chunky shadow-purple crease beneath it; place it well away from every edge. The silhouette stays fixed so the face and spear in image 2 remain visible through their respective transparent cutouts. Preserve the four tiny clasp glint positions, the subdued gray-purple fabric palette #1b1424 #3a3440 #5c5466 #9a8fb0 #c8c8d0 and the pixel aesthetic with square blocks. Return the same four positions as a 2×2 square sprite sheet of the hood alone with a genuinely transparent RGBA background, no checkerboard, body, text, spear, or effects.
```

Процедурной отрисовки нет. При сборке капюшона скрипт переносит каждый кадр ImageGen на сетку по прямоугольнику посадки, сводит альфу к 0/255 и квантует цвет в палитру стоящего `hat_hood.png`. У Копейщицы убраны три лишних пикселя по краям прорези для древка.

Из `sprites/` запустить `python3 build_camp_hats_sit.py --compare 2417c86`. Без `--compare` скрипт собирает листы, данные, общий превью-лист и ряд кадра 1. Для сборки нужны Python со стандартной библиотекой и пять исходников из таблицы. Для сравнения также нужен Git.
