"""Сборка палитровых PNG из исходных клеток первой партии (#865)."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent
colors = '151320 4e4b62 81879d c5cfdb f6f2e7 80521f c99643 f5d68a 472a29 9b6244 d85e28 ff9c42 45305a 825bac be95db 571c23 3f354a 7a6385 c9baab 746569'
palette = [tuple(bytes.fromhex(c)) for c in colors.split()]
def indexed(im, maxcolors):
    a=im.getchannel('A').point(lambda x: 255 if x>=124 else 0)
    mapped=Image.new('P',im.size,0)
    pal=Image.new('P',(1,1))
    pal.putpalette([v for c in palette for v in c]+[0]*(768-3*len(palette)))
    rgb=im.convert('RGB')
    # Pick only the source cell's most frequent master colours.
    q=rgb.quantize(palette=pal,dither=Image.Dither.NONE)
    hist=q.histogram(mask=a)
    chosen=sorted(range(len(palette)), key=lambda k:-hist[k])[:maxcolors]
    def index(px):
        return min(chosen,key=lambda j:sum((c-d)**2 for c,d in zip(px,palette[j])))+1
    mapped.putdata([index(px) if op else 0 for px,op in zip(rgb.getdata(),a.getdata())])
    mapped.putpalette([0,0,0]+[v for c in palette for v in c])
    mapped.info['transparency']=0
    return mapped

# Размер клетки в сжатых исходниках. Пустых мест и неиспользуемых поз в них нет.
widths = {
    'bi_aegis': 48, 'bi_anchor': 64, 'bi_blood_step': 48, 'bi_cards': 64,
    'bi_icons': 32, 'bi_sand': 48, 'bi_sand_grain': 8, 'bi_ward': 48, 'bi_wave': 96,
}
for name, width in widths.items():
    source = Image.open(root / 'boss-items' / (name + '.png'))
    sheet = Image.new('P', source.size)
    limit = 10 if name in ('bi_cards', 'bi_icons') else 20
    for x in range(0, source.width, width):
        tile = indexed(source.crop((x, 0, x + width, source.height)), limit)
        sheet.putpalette(tile.getpalette())
        sheet.paste(tile, (x, 0))
    used = [i for i, n in enumerate(sheet.histogram()) if n]
    sheet = sheet.remap_palette(used)
    sheet.save(root.parent / 'app/public/sprites' / (name + '.png'),
               optimize=True, transparency=used.index(0))
