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

def combine(tiles, slots, count, size, colors):
    sheet=Image.new('P',(count*size[0],size[1]))
    for tile,slot in zip(tiles,slots):
        pic=indexed(tile,colors)
        sheet.putpalette(pic.getpalette())
        sheet.paste(pic,(slot*size[0],0))
    sheet.info['transparency']=0
    return sheet

for path in sorted((root / 'boss-items').glob('*.png')):
    im = Image.open(path)
    width = {'bi_wave':96,'bi_ward':48,'bi_ward_shard':16,'bi_icons':32,'bi_blood_step':48,'bi_sand':48,'bi_aegis':48,'bi_sand_grain':8}.get(path.stem, 64)
    size = (width, im.height)
    count = im.width // width
    cells = [im.crop((i*width, 0, (i+1)*width, im.height)) for i in range(count)]
    limit = 10 if path.stem in ('bi_cards','bi_icons') else 20
    combine(cells, range(count), count, size, limit).save(
        root.parent / 'app/public/sprites' / path.name, optimize=True, transparency=0)
