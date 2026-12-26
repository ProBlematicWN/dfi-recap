# Скачивает в media/ только медиа, на которое ссылается data/recap.json (best-сообщения).
# python3 tools/download_media.py
import json
import glob
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / 'media'
RECAP = ROOT / 'data' / 'recap.json'

def need():
    """{aid: (url, fileName, fileSizeBytes)} — только то, что в рекапе."""
    ids = set()
    for u in json.load(open(RECAP))['users'].values():
        for a in (u.get('best') or {}).get('attachments', []):
            ids.add(a['id'])
        for t in u.get('top', []): # медиа из фоновых скелетонов (top) тоже качаем
            for a in t.get('att', []):
                ids.add(a['id'])
    out = {}
    for f in glob.glob(str(ROOT / 'exports' / '*.json')):
        for m in json.load(open(f)).get('messages', []):
            for a in [*m.get('attachments', []), *(m.get('forwardedMessage') or {}).get('attachments', [])]: # у форвардов URL живут в forwardedMessage
                if a['id'] in ids:
                    out[a['id']] = (a['url'], a.get('fileName', ''), a.get('fileSizeBytes'))
    return out

def one(item):
    aid, (url, name, size) = item
    ext = name.rsplit('.', 1)[-1].lower() if '.' in name else ''
    if not ext or not ext.isalnum() or len(ext) > 5:
        ext = 'bin'
    path = MEDIA / f'{aid}.{ext}'
    if path.exists() and path.stat().st_size > 0:
        return aid, path.name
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
            return aid, path.name
        except Exception as e:
            if attempt == 2:
                print('FAIL', aid, e)
            else:
                time.sleep(2 * (attempt + 1))
                continue
    return aid, None

def main():
    if not RECAP.exists():
        sys.exit('нет data/recap.json — сначала python3 tools/build_recap.py exports voice_stats.json')
    atts = need()
    print(f'медиа в рекапе: {len(atts)}')
    # защита от стирания: если вложе́ний не нашлось (экспорты убрали), а media/ не пуст — выходим, иначе очистка снесёт всё скачанное
    if not atts and next(MEDIA.glob('*'), None):
        sys.exit('в рекапе/экспортах нет вложений, а media/ не пуст — выхожу, ничего не трогаю')
    MEDIA.mkdir(exist_ok=True)
    manifest, ok, fail = {}, 0, 0
    with ThreadPoolExecutor(8) as pool:
        for aid, fname in pool.map(one, list(atts.items())):
            if fname:
                ok += 1
                manifest[aid] = {'file': fname}
            else:
                fail += 1
    for p in list(MEDIA.iterdir()):
        if p.is_file() and p.name != 'manifest.json' and p.stem not in manifest:
            p.unlink()
            print('удалил из media:', p.name)
    json.dump(manifest, open(MEDIA / 'manifest.json', 'w'), ensure_ascii=False, indent=1)
    print(f'ок: {ok}, не вышло: {fail}')

if __name__ == '__main__':
    main()
