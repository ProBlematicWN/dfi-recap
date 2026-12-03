# Скачивает attachments из экспорта в media/ (пока подписанные ссылки не просрочились).
# python3 tools/download_media.py
import json
import glob
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / 'media'

def collect():
    seen = {}
    for f in glob.glob(str(ROOT / 'exports' / '*.json')):
        d = json.load(open(f))
        ch = (d.get('channel') or {}).get('id')
        for m in d.get('messages', []):
            for a in m.get('attachments', []):
                if a['id'] not in seen:
                    seen[a['id']] = (a, m['id'], ch)
    return seen

def one(item):
    aid, (a, mid, ch) = item
    fname, url, size = a.get('fileName', ''), a.get('url'), a.get('fileSizeBytes')
    ext = fname.rsplit('.', 1)[-1].lower() if '.' in fname else ''
    if not ext or not ext.isalnum() or len(ext) > 5:
        ext = 'bin'
    path = MEDIA / f'{aid}.{ext}'
    if path.exists() and path.stat().st_size > 0:
        return aid, path.name, mid, ch, size, True
    for attempt in range(3):
        try:
            data = urllib.request.urlopen(
                urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}),
                timeout=60
            ).read()
            if data[:1] == b'<':
                raise ValueError(f'{path.name}: HTML вместо файла')
            path.write_bytes(data)
            if size is not None and len(data) != size:
                print(f'WARN {path.name}: {len(data)} != {size} (размер в экспорте неверный, файл валидный)')
            return aid, path.name, mid, ch, size, True
        except Exception as e:
            if attempt == 2:
                print('FAIL', aid, e)
            else:
                time.sleep(2 * (attempt + 1))
                continue
        return aid, None, mid, ch, size, False

def main():
    atts = collect()
    print(f'attachments: {len(atts)}')
    MEDIA.mkdir(exist_ok=True)
    manifest = {}
    ok = fail = 0
    with ThreadPoolExecutor(8) as pool:
        for aid, fname, mid, ch, size, good in pool.map(one, list(atts.items())):
            if good:
                ok += 1
                manifest[aid] = {'file': fname, 'message_id': mid, 'channel_id': ch, 'size': size}
            else:
                fail += 1
    json.dump(manifest, open(MEDIA / 'manifest.json', 'w'), ensure_ascii=False, indent=1)
    print(f'ок: {ok}, не вышло: {fail}')

if __name__ == '__main__':
    main()
