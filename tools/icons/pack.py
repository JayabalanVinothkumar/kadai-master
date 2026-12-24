"""python3 tools/icons/pack.py PNG_DIR   ->  public/icons/*.webp and the confetti colours"""
import sys, glob, os, json, colorsys
from PIL import Image
out = 'public/icons'; os.makedirs(out, exist_ok=True); colors = {}
for f in sorted(glob.glob(sys.argv[1] + '/*.png')):
    k = os.path.basename(f)[:-4]; im = Image.open(f).convert('RGBA'); im.save(f'{out}/{k}.webp', quality=86, method=6)
    px = [p[:3] for p in im.resize((48, 48)).getdata() if p[3] > 200]
    q = Image.new('RGB', (len(px), 1)); q.putdata(px); q = q.quantize(6); pal = q.getpalette()
    cs = [(n, tuple(pal[i * 3:i * 3 + 3])) for n, i in q.getcolors()]
    # lively first: common and saturated, then lifted so they show on black
    cs.sort(key=lambda c: -c[0] ** .5 * (.25 + colorsys.rgb_to_hsv(*[x / 255 for x in c[1]])[1]))
    best = []
    for _, c in cs:
        h, s, v = colorsys.rgb_to_hsv(*[x / 255 for x in c]); c = tuple(round(x * 255) for x in colorsys.hsv_to_rgb(h, s, max(v, .72)))
        if all(sum(abs(a - b) for a, b in zip(c, d)) > 50 for d in best): best.append(c)
    colors[k] = ['#%02x%02x%02x' % c for c in best[:3]]
json.dump(colors, open('src/lib/iconColors.json', 'w'), indent=0)
print(len(colors), 'icons', sum(os.path.getsize(f) for f in glob.glob(out + '/*.webp')) // 1024, 'KB')
