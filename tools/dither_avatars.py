# Дизеринг аватарок для свисс-стиля: тянет ?size=128 с CDN Discord (UA как в download_media.py),
# переводит в 1 бит (gray → ~64px → convert('1')), красит тёмно-синим + лавандовым, ×4 NEAREST → avatars/<id>.png (256×256).
# python3 tools/dither_avatars.py   — идемпотентно: существующие файлы пропускает; лишние из avatars/ удаляет.
import json
import re
import sys
import urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'avatars'
RECAP = ROOT / 'data' / 'recap.json'
INK = (14, 20, 69)    # --ink
LAV = (201, 208, 242) # --lav

def need():
    """{id: cdn_url} — все аватарки из recap.json (пользователи + ноды графа)."""
    d = json.load(open(RECAP))
    src = [u.get('avatar') for u in d['users'].values()] + [n.get('avatar') for n in d['global'].get('graph', {}).get('n', [])]
    out = {}
    for a in src:
        m = re.search(r'cdn\.discordapp\.com/avatars/(\d+)/[0-9a-f]+', a or '')
        if m:
            out[m.group(1)] = a.split('?')[0] + '?size=128'
    return out

def one(item):
    aid, url = item
    path = OUT / f'{aid}.png'
    if path.exists() and path.stat().st_size > 0:
        return aid, path.name
    try:
        data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read()
        im = Image.open(__import__('io').BytesIO(data)).convert('L').resize((64, 64))
        bw = im.convert('1')  # 1 бит: чёрный текст/тень → лаванда, белый фон → тёмно-синий
        px = bw.load()
        out = Image.new('RGB', (64, 64))
        o = out.load()
        for y in range(64):
            for x in range(64):
                o[x, y] = INK if px[x, y] else LAV
        out.resize((256, 256), Image.NEAREST).save(path, 'PNG')
        return aid, path.name
    except Exception as e:
        print('FAIL', aid, e)
        return aid, None

def main():
    ids = need()
    OUT.mkdir(exist_ok=True)
    with ThreadPoolExecutor(8) as ex:
        got = {aid for aid, name in ex.map(one, sorted(ids.items())) if name}
    for f in OUT.glob('*.png'):  # лишнее удаляем (как media в download_media)
        if f.stem not in ids:
            f.unlink()
    print(f'{len(got)}/{len(ids)} аватарок в {OUT}')
    return 0 if len(got) == len(ids) else 1

if __name__ == '__main__':
    sys.exit(main())