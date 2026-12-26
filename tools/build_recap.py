#!/usr/bin/env python3
"""python tools/build_recap.py ПАПКА_С_ЭКСПОРТАМИ [voice_stats.json] > data/recap.json
Экспорты нужны в JSON, в UTC, с тродами."""
import json, sys, glob, re, random, collections as C
from datetime import date, datetime, timedelta
sys.stdout.reconfigure(encoding='utf-8')
STOP = set('это как что так для или его она они было были если когда тоже просто только можно есть ещё еще нет вот уже тебя меня тут там весь всё все чего чтобы потому'.split())
msgs = []
for f in glob.glob(sys.argv[1] + '/*.json'):
    j = json.load(open(f, encoding='utf-8'))
    if 'messages' not in j: continue
    for m in j['messages']:
        if m['timestamp'] < '2026-01-01T00:00:00': continue # ISO в UTC; граница без Z, т.к. у DCE хвост '+00:00' лексически больше 'Z'
        m['_ch'] = j['channel']['name']; m['_cid'] = j['channel']['id']; msgs.append(m)
by = {m['id']: m for m in msgs}
V = json.load(open(sys.argv[2], encoding='utf-8')) if len(sys.argv) > 2 else {'users': {}, 'peak_concurrent': {'count': 0}}
nm = lambda a: a['name'] # discord-никнейм (username), не серверный ник
# DCE рендерит пинг как @Ник — и юзернейм, и серверный никнейм — вычистим их, чтобы ники не считались как слова
_names = sorted({s for m in msgs for x in (m['author'], *m.get('mentions', []))
                 for s in ((x.get('name') or '').strip(), (x.get('nickname') or '').strip()) if s}, key=len, reverse=True)
MRE = re.compile(r'@(' + '|'.join(map(re.escape, _names)) + r')', re.I) if _names else None
U = C.defaultdict(lambda: dict(name='', avatar='', n=0, att=0, ment=0, repl_in=0, rx_in=0, rx_out=0,
                               hours=[0]*24, ch=C.Counter(), w=C.Counter(), rp=C.Counter(), rpid=C.Counter(), best=None, cand=[], first=None))
G_h = [0]*24; G_ch = C.Counter(); G_w = C.Counter(); G_rx = 0
# активность сервера по месяцам/неделям (пн) — питает график на слайде «Сервер в цифрах»
G_m = C.Counter(); G_wk = C.Counter()
_wk = lambda dstr: (datetime.strptime(dstr[:10], '%Y-%m-%d').date() - timedelta(days=datetime.strptime(dstr[:10], '%Y-%m-%d').weekday())).isoformat()
G_first = G_last = None
for m in msgs:
    f = m.get('forwardedMessage') # DCE кладёт оригинал пересланного сообщения сюда; верхнеуровневые content/attachments у форварда пустые
    if f:
        m['content'] = f.get('content') or m['content']
        m['attachments'] = f.get('attachments') or m['attachments']
        m['_fwd'] = 1
    a = m['author']
    ts = m['timestamp']
    G_first = ts if G_first is None or ts < G_first else G_first
    G_last = ts if G_last is None or ts > G_last else G_last
    u = U[a['id']]
    if u['first'] is None or ts < u['first']: u['first'] = ts
    if a.get('isBot') or m['type'] not in ('Default', 'Reply'): continue
    u = U[a['id']]; u['name'] = nm(a); u['avatar'] = a.get('avatarUrl', ''); u['n'] += 1; u['ch'][m['_ch']] += 1
    hr = int(m['timestamp'][11:13]); u['hours'][hr] += 1; G_h[hr] += 1; G_ch[m['_ch']] += 1
    G_m[ts[:7]] += 1; G_wk[_wk(ts)] += 1
    u['att'] += len(m['attachments'])
    if not m['attachments']: # гифка/картинка ссылкой с превью в embed: медиа.discordapp.net — считаем вложением, чтобы карточка рисовала превью (стат att не трогаем)
        mm = re.search(r'media\.discordapp\.(?:com|net)/attachments/\d+/(\d+)/([^?\s"\']+)',
                       (m['content'] or '') + ' ' + ' '.join((e.get('thumbnail') or {}).get('url', '') for e in m.get('embeds', [])))
        if mm: m['attachments'] = [{'id': mm.group(1), 'fileName': mm.group(2)}]
    for x in m['mentions']: U[x['id']]['ment'] += 1
    txt = MRE.sub(' ', m['content']) if MRE else m['content']
    for t in re.findall(r'[^\W\d_]{4,}', re.sub(r'https?://\S+|<[^>]+>', '', txt).lower()):
        if t not in STOP: u['w'][t] += 1; G_w[t] += 1
    t = by.get((m.get('reference') or {}).get('messageId'))
    if m['type'] == 'Reply' and t:
        u['rp'][nm(t['author'])] += 1; u['rpid'][t['author']['id']] += 1; U[t['author']['id']]['repl_in'] += 1
    tot = 0
    rxr = []
    for r in m['reactions']:
        tot += r['count']
        for x in r.get('users', []): U[x['id']]['rx_out'] += 1
        # рейтинг «популярности» сообщения — число РАЗНЫХ людей поставивших реакцию; у автора его собственную реакцию не считаем (при равенстве это решает)
        others = {x['id'] for x in r.get('users', []) if x['id'] != m['author']['id']}
        rxr.append({'emoji': r['emoji']['name'], 'emojiImg': r['emoji']['imageUrl'], 'count': len(others) or r['count']})
    u['rx_in'] += tot; G_rx += tot
    pop = sum(r['count'] for r in rxr)
    # кандидаты в фоновые сообщения первого слайда: всё, что с реакциями, текстом или вложениями — снежинки будут разными
    if pop or txt.strip() or m['attachments']: u['cand'].append((pop, rxr, txt, [{'id': a['id'], 'name': a.get('fileName', '')} for a in m['attachments']], m['timestamp']))
    if pop and (not u['best'] or pop > u['best']['rx']):
        r0 = max(rxr, key=lambda r: r['count']) # реакция с наибольшим числом людей — покажем на карточке best
        u['best'] = {'rx': pop, 'emoji': r0['emoji'], 'emojiImg': r0['emojiImg'], 'reactions': sorted(rxr, key=lambda r: -r['count']), 'ts': m['timestamp'], 'text': m['content'][:500] + ('...' if len(m['content']) > 500 else ''), 'ch': m['_ch'], 'mid': m['id'], 'chid': m['_cid'], 'fwd': m.get('_fwd', 0),
                    'attachments': [{'id': a['id'], 'name': a.get('fileName', '')} for a in m['attachments']]}
# общий пул сообщений всех авторов — чужие снежинки в фоне каждого юзера; по месяцам, чтобы семплинг был дёшевым
pool_m = C.defaultdict(list)
for uid, u in U.items():
    for c in u['cand']: pool_m[c[4][:7]].append((uid, c))
months = sorted(pool_m)
act = sorted([(k, u) for k, u in U.items() if u['n']], key=lambda x: -x[1]['n'])
rank = {k: i+1 for i, (k, _) in enumerate(act)}
# «кто с кем»: вес ребра = ответы в обе стороны, у каждого не больше 3 связей
active = {k for k, _ in act}
pairs = C.defaultdict(int)
for k, u in act:
    for tid, c in u['rpid'].items():
        if tid in active and tid != k: pairs[tuple(sorted((k, tid)))] += c
g_e, deg = [], C.defaultdict(int)
for (a, b), w in sorted(pairs.items(), key=lambda x: -x[1]):
    if deg[a] < 3 and deg[b] < 3: g_e.append([a, b, w]); deg[a] += 1; deg[b] += 1
g_graph = dict(n=[dict(id=k, name=u['name'], avatar=u['avatar'], n=u['n']) for k, u in act], e=g_e)
vu = V['users']; vrank = {k: i+1 for i, k in enumerate(sorted(vu, key=lambda k: -vu[k]['seconds']))}
top = lambda c, n: [[k, v] for k, v in c.most_common(n)]
users = {}
for k, u in U.items():
    # аддитивно: кому чаще всего отвечал — id/аватар для UserChip; у rp остаётся только имя+число
    rp0 = top(u['rpid'], 1)
    rp_u = None
    if rp0:
        tid = rp0[0][0]; tu = U.get(tid)
        if tu: rp_u = dict(id=tid, name=tu['name'], avatar=tu['avatar'])
    # фон BlurBg: свои 8 горячих по популярности + 8 чужих с всего сервера (по одному из 8 случайных месяцев, сид на id юзера — микс у каждого свой, но пересборки детерминированы)
    cs = sorted(u['cand'], key=lambda c: (c[0], c[4]), reverse=True)[:8]
    rng = random.Random(k)
    others = []
    for mth in rng.sample(months, min(8, len(months))):
        p = next((p for p in rng.sample(pool_m[mth], min(5, len(pool_m[mth]))) if p[0] != k), None)
        if p: others.append(p)
    d = dict(id=k, name=u['name'], avatar=u['avatar'], n=u['n'], rank=rank.get(k), att=u['att'], ment=u['ment'], repl_in=u['repl_in'], rx_in=u['rx_in'], rx_out=u['rx_out'], first_ts=u['first'],
             hours=u['hours'], ch=top(u['ch'], 5), w=top(u['w'], 5), rp=top(u['rp'], 1), rp_u=rp_u, best=u['best'],
             # топ для BlurBg: rx, реакции [{emoji,emojiImg,count}], длина текста, вложения, author (карточка фона рисует его аватар/ник). При равенстве — более свежее выше
             top=[dict(rx=c[0], reactions=c[1], len=len(c[2]), att=c[3], text=c[2][:80], author=dict(id=uid, name=U[uid]['name'], avatar=U[uid]['avatar'])) for uid, c in [(k, c) for c in cs] + others])
    if k in vu:
        v = vu[k]; d['voice'] = dict(h=round(v['seconds']/3600, 1), rank=vrank[k], sessions=v['sessions'], top=next(iter(v['channels']), None))
    users[k] = d
tl = V.get('timeline', {})
MON = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек']
# h — войс-часы в периоде; месяцы сортируются по календарю, недели — дате понедельника
ser = lambda gm, tlm, lbl: [dict(k=k, label=lbl(k), n=gm.get(k, 0), h=round(tlm.get(k, 0)/3600, 1)) for k in sorted(set(gm) | set(tlm))]
series = {'m': ser(G_m, tl.get('m', {}), lambda k: f'{MON[int(k[5:7])-1]} {k[2:4]}'), 'w': ser(G_wk, tl.get('w', {}), lambda k: MON[int(k[5:7])-1])}
g = dict(n=sum(u['n'] for _, u in act), members=len(act), rx=G_rx, hours=G_h, graph=g_graph, ch=top(G_ch, 5), w=top(G_w, 8), series=series, period={'from': G_first, 'to': G_last},
         top=[dict(id=k, name=u['name'], avatar=u['avatar'], n=u['n']) for k, u in act[:5]],
         voice=dict(h=round(sum(x['seconds'] for x in vu.values())/3600, 1), peak=V['peak_concurrent']['count'],
                    top=[dict(id=k, name=v.get('name'), h=round(v['seconds']/3600, 1), avatar=U[k]['avatar'] if k in U else '') for k, v in sorted(vu.items(), key=lambda kv: -kv[1]['seconds'])[:5]]))
json.dump({'users': users, 'global': g}, sys.stdout, ensure_ascii=False)
