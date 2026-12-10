# Лавка Свечника — проверка спрайтов для Issue #139

| Файл | Проверено |
|---|---|
| [Атлас](out/shop139.png) и [порядок кадров](out/shop139.json) | 352×32 px, 11 клеток по 32×32 px в порядке брифа. 14 непрозрачных цветов на атлас, максимум 8 на клетку. Большая сторона силуэта 25–28 px, минимальное поле 1 px. |
| [Вывеска](out/shop139_board.png) | 96×32 px, габарит силуэта 85×28 px, 9 непрозрачных цветов, минимальное поле 2 px. Две цепи сверху, огарок слева, поле под текст справа. |
| [Лист проверки](shots/shop139-check.png) | Все 11 кадров при 16 и 32 px на `#151827`, при 16 px в градациях серого и при 16 px на `#2a2e44`. Индексы от 00 до 10 вынесены под клетки. Вывеска показана ×1 и ×2. |

У атласа и вывески только альфа 0/255. Все непрозрачные пиксели на границе с прозрачным фоном по четырём сторонам имеют цвет контура `#151320`.

В трёх кадрах огарка воск и фитиль совпадают попиксельно. Во втором кадре верх пламени смещён на пиксель влево и вниз, в третьем кончик пламени поднят на пиксель. Во втором кадре ворона поднятое крыло находится за базовой позой. Все непрозрачные пиксели базовой позы, включая голову, блик и лапы, совпадают в обоих кадрах.

## Различимость при 16 px

Пары проверены на обоих фонах и в градациях серого.

| Пара | Признак |
|---|---|
| Свеча ↔ огарок-валюта (03 ↔ 00–02) | Высокая тонкая свеча на ножке и низкий широкий оплывший воск. |
| Месяц ↔ Сова (06 ↔ 05) | Открытый вправо серп со звездой-крестиком и симметричная голова с ушками и двумя светлыми глазами. |
| Фонарь-череп ↔ Кружка (08 ↔ 07) | Узкий светлый череп с дужкой сверху и широкая кружка с паром и ручкой справа. |

## Сборка

`python3 -B build_shop139.py` на Python 3.9.6. Сборщик читает исходники [`_generated/shop139_*.png`](_generated/), полученные встроенным ImageGen, и сводит их к пиксельной сетке и палитре. Масштабирование выполнено ближайшим соседом. Для стилевой сверки использованы доступные образцы из `out/`. Файл `shots/icons121-check.png` в рабочей копии отсутствовал.

<details>
<summary>Промпты ImageGen</summary>

Первая часть повторяется для каждого из десяти исходников.

```text
Use case: stylized-concept. A single isolated original pixel-art icon for a dark medieval fairy-tale
action game's compact HUD. True clear chunky low-resolution pixel-art clusters, like a native
26-pixel sprite enlarged by nearest neighbor. The design must be instantly identifiable at 16 pixels
and in grayscale. Orthographic icon, upper-left lighting, friendly gothic folklore, bold compact
silhouette, almost-black thin staircase outline, 2–3 well separated solid shades per material.
Center it with generous transparent margin. Crisp opaque flat colors, no antialias, no gradients, no
dithering. No lettering, no floor, no shadow, no aura, no framing, no extra props. Actual alpha
transparency.

[shop139_coin.png]
A SHORT WIDE melted ivory candle stub, without any holder. Wide squat lump of bone-colored wax
#e8dcc0, shaded #a8977a, asymmetric drips down both sides, flat base. The wax is about 1.8 times
wider than tall. A clearly visible short dark vertical wick above the top surface, with one tiny
warm ochre-to-amber teardrop flame just above it. Keep the flame close to the wick, and make the wax
silhouette the largest part. Total subject wider than tall.

[shop139_candle.png]
A tall elegant slender ivory wax taper in a shallow antique dull-brass chamberstick, clearly visible
ring handle on the right, and one small warm orange-ochre flame at the wick. Near-frontal
three-quarter view. Tall straight stem and small wide foot. The slim candle body is much taller than
its width, the handle is big enough to read as a loop at 16px. Bone ivory #e8dcc0, wax shade
#a8977a, tarnished brass #b08d57.

[shop139_key.png]
One old medieval tarnished brass key, oriented on a strong diagonal from a large round open ring in
the upper left to a clearly stepped two-tooth bit in the lower right. Simple readable keyhole void
in the round ring, a thick sturdy shaft, few antique dark brass highlights. Palette #b08d57 with
brown shadow and muted cream highlights.

[shop139_owl.png]
A compact folk-tale owl seen exactly from the front. Whole owl with short folded wings, two defined
pointed feather ears, two giant circular bone ivory discs with distinct near-black pupils, tiny
muted brass beak and two subtle little feet. Chunky squat silhouette, ash gray #8d92ad feathers with
charcoal gray shading, eye discs #e8dcc0. Minimal broad feather clusters.

[shop139_moon.png]
A bold clean bone-ivory crescent moon, its concavity opening RIGHT and both horns pointing RIGHT,
accompanied by exactly ONE small plus-shaped four-point star in the negative space to its right. The
crescent is the dominant shape, smooth stair-step arc and chunky enough to stay readable at 16px,
with subtle bone shadow #a8977a and body #e8dcc0. The plus star has short broad arms.

[shop139_mug.png]
A rustic oak tankard with one big loop handle on the RIGHT, three clearly separated simple steam
curls above the rim. Wide horizontal rim and squat rounded body, in frontal slight top view. Use
charcoal wood darks, chestnut wood and restrained light wood marks, with ash gray steam. Three small
chunky staggered wisps are separated from the mug and each other.

[shop139_lantern.png]
A small ivory skull hanging from a clearly visible simple semicircular dark tarnished brass bail
handle above the cranium. Face straight forward. Two large distinct dark eye sockets with small warm
amber fires inside, small triangular black nose, with a lumpy separate jaw and sparse square teeth.
Warm bone colors #e8dcc0 #a8977a; no cage, no body under the skull. The dark handle can have a muted
brass highlight.

[shop139_raven.png]
A black raven in strict RIGHT-facing profile. Whole bird, perched with both feet visible, its wings
folded smoothly against the body and long angled tail dropping toward lower left. Strong
recognizable thick pointed beak, bone-colored single glint in one eye. Charcoal black #17151e
outline and ash navy-gray feather planes #3a3d52 and #5b5f78 with a little #8d92ad for rim markings.
The bird looks elegant, slightly hunched, gothic, with strong readable outline, good contrast
against a dark background. Full silhouette with legs and toes.

[shop139_wing.png]
An isolated raised RAVEN WING ONLY, for the lifted wing frame of a right-facing black raven. This is
a standalone sprite piece of feather anatomy: the wing's root at the BOTTOM RIGHT is a compact
rounded joint and it sweeps up and dramatically back towards the UPPER LEFT, fanning out into 4 long
stepped feather tips. No other bird anatomy: no head, no feet, no body, no tail. Flat chunky
charcoal grey plumage with #3a3d52 and #5b5f78 feather bands, a little #8d92ad edging, nearly black
outline. Clear low-resolution pixel clusters and simple feather silhouettes. It will be layered
behind a black raven.

[shop139_board.png]
An unusually wide, squat wooden medieval shop sign with TWO short chain hangers above, near its
ends. The silhouette with chains is approximately 3.2 times wider than tall. Viewed exactly
front-on. The body is a single horizontal, dark chestnut wooden board assembled from 2 or 3
close-fitted horizontal planks, subtly chipped corners, 2 or 3 sparse quiet little knots in the dark
grain. Entire face EMPTY, particularly its right two thirds which will receive overlay text and
should be flat, low-contrast wood. Left quarter also empty for a separate medallion. Short dark gray
chains have subtle ash highlights, simple bold links. Flat deep desaturated brown planks and warm
worn edge highlights, near-black outline. Wide landscape composition. No letters, no symbols, no
candles.
```

</details>
