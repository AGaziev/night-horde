"""Сборка палитровых PNG из исходных клеток предметов босса (#865, #886)."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent
colors = '151320 4e4b62 81879d c5cfdb f6f2e7 80521f c99643 f5d68a 472a29 9b6244 d85e28 ff9c42 45305a 825bac be95db 571c23 3f354a 7a6385 c9baab 746569'
palette = [tuple(bytes.fromhex(c)) for c in colors.split()]
second_palette = palette + [tuple(bytes.fromhex(c)) for c in
    '392d4a 624c77 967bab cbb7e2 f2e1f9 332c29 554131 af926d dac6a8 f6e5c9'.split()]

def indexed(im, maxcolors, available):
    a=im.getchannel('A').point(lambda x: 255 if x>=124 else 0)
    mapped=Image.new('P',im.size,0)
    pal=Image.new('P',(1,1))
    pal.putpalette([v for c in available for v in c]+[0]*(768-3*len(available)))
    rgb=im.convert('RGB')
    # Pick only the source cell's most frequent master colours.
    q=rgb.quantize(palette=pal,dither=Image.Dither.NONE)
    hist=q.histogram(mask=a)
    chosen=sorted(range(len(available)), key=lambda k:-hist[k])[:maxcolors]
    def index(px):
        return min(chosen,key=lambda j:sum((c-d)**2 for c,d in zip(px,available[j])))+1
    mapped.putdata([index(px) if op else 0 for px,op in zip(rgb.getdata(),a.getdata())])
    mapped.putpalette([0,0,0]+[v for c in second_palette for v in c])
    mapped.info['transparency']=0
    return mapped

# Размер клетки в сжатых исходниках. Пустых мест и неиспользуемых поз в них нет.
widths = {
    'bi_aegis': 48, 'bi_anchor': 64, 'bi_blood_step': 48, 'bi_cards': 64,
    'bi_souls': 64, 'bi_swarm': 32, 'bi_horns': 64, 'bi_horns_dust': 48,
    'bi_rope': 128, 'bi_vigil': 32, 'bi_spirit_tail': 48, 'bi_rope_hook': 32,
    'bi_mask': 32, 'bi_soul_lantern': 32, 'bi_echoes': 96, 'bi_pipes': 64,
    'bi_icons': 32, 'bi_sand': 48, 'bi_sand_grain': 8, 'bi_ward': 48, 'bi_wave': 96,
}
first = {'bi_aegis', 'bi_anchor', 'bi_blood_step', 'bi_sand', 'bi_sand_grain', 'bi_ward', 'bi_wave'}
for name, width in widths.items():
    source = Image.open(root / 'boss-items' / (name + '.png'))
    sheet = Image.new('P', source.size)
    limit = 10 if name in ('bi_cards', 'bi_icons') else 20
    for x in range(0, source.width, width):
        old = name in first or (name in ('bi_cards', 'bi_icons') and x < 8 * width)
        colors = palette if old else second_palette
        if name in ('bi_cards', 'bi_icons'):
            colors = colors[:24]
        tile = indexed(source.crop((x, 0, x + width, source.height)), limit, colors)
        sheet.putpalette(tile.getpalette())
        sheet.paste(tile, (x, 0))
    used = [i for i, n in enumerate(sheet.histogram()) if n]
    sheet = sheet.remap_palette(used)
    sheet.save(root.parent / 'app/public/sprites' / (name + '.png'),
               optimize=True, transparency=used.index(0))
