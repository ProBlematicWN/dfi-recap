#!/usr/bin/env python3
"""
Выгрузка логов войса MEE6 (Components V2) через токен БОТА и подсчёт статистики.

Использование:
    токен бота — в .env (DISCORD_BOT_TOKEN=...) или в переменной окружения   # не вставляйте токен в код и в чаты
    python voice_logs.py fetch --channel 548804452325523478 --after 2026-12-01 --out voice_events.json
    python voice_logs.py stats --events voice_events.json --out voice_stats.json

Даты считаются по UTC. Зависимости: pip install requests
"""
import argparse
import json
import os
import re
import sys
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

API = "https://discord.com/api/v10"

# ---------- разбор текста ----------

RE_USER = re.compile(r"<@!?(\d+)>")
RE_NAME = re.compile(r"<@!?\d+>\s*\(([^)]*)\)")
RE_CHAN = re.compile(r"<#(\d+)>(?:\s*\((.*?)\))?\s*\**\s*$", re.S)
RE_CHAN_ANY = re.compile(r"<#(\d+)>")
RE_TIME = re.compile(r"<t:(\d+)(?::\w)?>")
RE_MOVE_NEW = re.compile(r"\*\*Канал:\*\*\s*<#(\d+)>(?:\s*\((.*?)\))?\s*(?=\*\*Предыдущий|-#|\n|$)", re.S)
RE_MOVE_PREV = re.compile(r"\*\*Предыдущий канал:+\*\*\s*<#(\d+)>(?:\s*\((.*?)\))?\s*(?=-#|\n|$)", re.S)
RE_FOOTER_ID = re.compile(r"ID участника:\s*`?(\d+)`?")


def collect_text(node, out):
    """Рекурсивно собирает текст из components (type 10 = Text Display) и обычных полей."""
    if isinstance(node, dict):
        if node.get("type") == 10 and isinstance(node.get("content"), str):
            out.append(node["content"])
        for key in ("components", "accessory"):
            if key in node:
                collect_text(node[key], out)
    elif isinstance(node, list):
        for item in node:
            collect_text(item, out)


def message_text(msg):
    parts = []
    if msg.get("content"):
        parts.append(msg["content"])
    for e in msg.get("embeds", []) or []:
        for k in ("title", "description"):
            if e.get(k):
                parts.append(e[k])
    collect_text(msg.get("components", []), parts)
    return "\n".join(parts)


def parse_event(msg):
    """Возвращает dict события или None, если сообщение не про войс."""
    text = message_text(msg)
    if not text:
        return None
    low = text.lower()
    if "голосов" not in low:
        return None

    if "перешел" in low or "перешёл" in low:
        action = "move"
    elif "зашел" in low or "зашёл" in low:
        action = "join"
    elif "покинул" in low:
        action = "leave"
    else:
        action = "other"

    m_user = RE_USER.search(text)
    user_id = m_user.group(1) if m_user else None
    if not user_id:
        m = RE_FOOTER_ID.search(text)
        user_id = m.group(1) if m else None

    m_name = RE_NAME.search(text)
    username = m_name.group(1) if m_name else None
    # MEE6 логирует Components V2 — Discord экранирует markdown в нике (franken\_stein), слэши убираем
    if username:
        username = re.sub(r'\\([*_~`|])', r'\1', username)

    prev_id = prev_name = None
    if action == "move":
        m_new = RE_MOVE_NEW.search(text)
        m_prev = RE_MOVE_PREV.search(text)
        channel_id = m_new.group(1) if m_new else None
        channel_name = (m_new.group(2) or "").strip() if m_new else None
        if m_prev:
            prev_id, prev_name = m_prev.group(1), (m_prev.group(2) or "").strip()
    else:
        first_line = text.split("\n", 1)[0]
        m_chan = RE_CHAN.search(first_line.strip())
        channel_id = m_chan.group(1) if m_chan else None
        channel_name = (m_chan.group(2) or "").strip() if m_chan else None
        if channel_id is None:
            ids = RE_CHAN_ANY.findall(text)
            channel_id = ids[0] if ids else None

    m_time = RE_TIME.search(text)
    if m_time:
        ts = int(m_time.group(1))
    else:
        ts = int(datetime.fromisoformat(msg["timestamp"]).timestamp())

    return {
        "action": action,
        "user_id": user_id,
        "username": username,
        "channel_id": channel_id,
        "channel_name": channel_name,
        "prev_channel_id": prev_id,
        "prev_channel_name": prev_name,
        "ts": ts,
        "message_id": msg.get("id"),
        "raw": text if action == "other" or not user_id or not channel_id or (action == "move" and not prev_id) else None,
    }


# ---------- загрузка ----------

def fetch_messages(channel_id, after_ts, token):
    import requests  # импорт здесь, чтобы stats работал без requests

    headers = {"Authorization": f"Bot {token}", "User-Agent": "voice-recap (script)"}
    before = None
    total = 0
    while True:
        params = {"limit": 100}
        if before:
            params["before"] = before
        r = requests.get(f"{API}/channels/{channel_id}/messages", headers=headers, params=params, timeout=30)
        if r.status_code == 429:
            wait = float(r.json().get("retry_after", 1)) + 0.5
            print(f"rate limit, жду {wait:.1f}с", file=sys.stderr)
            time.sleep(wait)
            continue
        if r.status_code in (401, 403):
            sys.exit(f"Ошибка {r.status_code}: {r.text}\nПроверьте токен и права бота (Просматривать канал, Читать историю сообщений).")
        r.raise_for_status()
        batch = r.json()
        if not batch:
            return
        for msg in batch:
            msg_ts = datetime.fromisoformat(msg["timestamp"]).timestamp()
            if msg_ts < after_ts:
                return
            yield msg
            total += 1
        before = batch[-1]["id"]
        print(f"загружено сообщений: {total}", file=sys.stderr)
        time.sleep(0.3)


def get_token():
    token = os.environ.get("DISCORD_BOT_TOKEN")
    if not token:
        env = Path(__file__).resolve().parents[1] / ".env"
        if env.exists():
            for line in env.read_text(encoding="utf-8").splitlines():
                if line.startswith("DISCORD_BOT_TOKEN="):
                    token = line.split("=", 1)[1].strip().strip('"')
                    break
    return token


def cmd_fetch(args):
    token = get_token()
    if not token:
        sys.exit("Задайте токен бота в .env (DISCORD_BOT_TOKEN=...) или в переменной окружения.")
    after_ts = datetime.strptime(args.after, "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp()

    events, skipped = [], 0
    for msg in fetch_messages(args.channel, after_ts, token):
        ev = parse_event(msg)
        if ev:
            events.append(ev)
        else:
            skipped += 1
    events.sort(key=lambda e: e["ts"])
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump({"fetched_at": int(time.time()), "after": int(after_ts), "events": events}, f, ensure_ascii=False, indent=1)

    other = [e for e in events if e["action"] == "other" or e["raw"]]
    print(f"событий: {len(events)} (join/leave/move/other: "
          f"{sum(e['action']=='join' for e in events)}/{sum(e['action']=='leave' for e in events)}/"
          f"{sum(e['action']=='move' for e in events)}/{len(other)}), "
          f"не про войс: {skipped}. Сохранено в {args.out}")
    if other:
        print("\nНераспознанные события (покажите примеры, добавлю разбор):")
        for e in other[:5]:
            print(" -", (e["raw"] or "").replace("\n", " ")[:200])


# ---------- статистика ----------

def build_sessions(events, end_ts, max_hours):
    cap = max_hours * 3600
    open_s = {}  # user_id -> (channel_id, channel_name, start)
    sessions, dropped = [], defaultdict(int)

    expanded = []
    for e in events:
        if e["action"] == "move" and e.get("prev_channel_id") and e.get("channel_id"):
            expanded.append({**e, "action": "leave", "channel_id": e["prev_channel_id"], "channel_name": e.get("prev_channel_name")})
            expanded.append({**e, "action": "join"})
        else:
            expanded.append(e)

    for e in expanded:
        uid = e["user_id"]
        if not uid or e["action"] not in ("join", "leave"):
            continue
        if e["action"] == "join":
            if uid in open_s:
                dropped["join_without_leave"] += 1  # пропущен leave, прошлую сессию не доверяем
            open_s[uid] = (e["channel_id"], e["channel_name"], e["ts"])
        else:
            if uid not in open_s:
                dropped["leave_without_join"] += 1  # вход был до начала периода
                continue
            ch, name, start = open_s.pop(uid)
            dur = e["ts"] - start
            if dur < 0 or dur > cap:
                dropped["too_long_or_negative"] += 1
                continue
            sessions.append({"user_id": uid, "channel_id": ch, "channel_name": name, "start": start, "end": e["ts"]})

    for uid, (ch, name, start) in open_s.items():  # всё ещё в войсе на конец данных
        dur = end_ts - start
        if 0 <= dur <= cap:
            sessions.append({"user_id": uid, "channel_id": ch, "channel_name": name, "start": start, "end": end_ts, "ongoing": True})
        else:
            dropped["unclosed_too_long"] += 1
    return sessions, dict(dropped)


def overlap(a, b):
    return max(0, min(a["end"], b["end"]) - max(a["start"], b["start"]))


def cmd_stats(args):
    data = json.load(open(args.events, encoding="utf-8"))
    events = data["events"]
    end_ts = args.end_ts or data.get("fetched_at") or int(time.time())
    sessions, dropped = build_sessions(events, end_ts, args.max_hours)

    names = {}
    for e in events:
        if e["user_id"] and e["username"]:
            names[e["user_id"]] = e["username"]

    per_user = defaultdict(lambda: {"seconds": 0, "sessions": 0, "longest": 0, "channels": defaultdict(int), "hours": [0] * 24})
    per_chan = defaultdict(lambda: {"name": None, "seconds": 0, "sessions": 0})
    for s in sessions:
        d = s["end"] - s["start"]
        u = per_user[s["user_id"]]
        u["seconds"] += d
        u["sessions"] += 1
        u["longest"] = max(u["longest"], d)
        u["channels"][s["channel_name"] or s["channel_id"]] += d
        c = per_chan[s["channel_id"]]
        c["name"] = s["channel_name"]
        c["seconds"] += d
        c["sessions"] += 1
        t = s["start"]
        while t < s["end"]:  # разложим время по часам суток (UTC)
            nxt = min(s["end"], (t // 3600 + 1) * 3600)
            u["hours"][datetime.fromtimestamp(t, timezone.utc).hour] += nxt - t
            t = nxt

    # таймлайн: секунды войса по месяцам и неделям (пн) — питает график активности на слайде «Сервер в цифрах»
    timeline = {"m": defaultdict(float), "w": defaultdict(float)}
    for s in sessions:
        t = s["start"]
        while t < s["end"]:
            nxt = min(s["end"], (t // 3600 + 1) * 3600)
            d = datetime.fromtimestamp(t, timezone.utc)
            timeline["m"][d.strftime("%Y-%m")] += nxt - t
            timeline["w"][(d - timedelta(days=d.weekday())).date().isoformat()] += nxt - t
            t = nxt

    pair = defaultdict(int)  # кто с кем сидел в одном канале одновременно
    by_chan = defaultdict(list)
    for s in sessions:
        by_chan[s["channel_id"]].append(s)
    for lst in by_chan.values():
        for i in range(len(lst)):
            for j in range(i + 1, len(lst)):
                if lst[i]["user_id"] != lst[j]["user_id"]:
                    o = overlap(lst[i], lst[j])
                    if o:
                        pair[tuple(sorted((lst[i]["user_id"], lst[j]["user_id"])))] += o

    # пик одновременного онлайна в войсе
    points = sorted([(s["start"], 1) for s in sessions] + [(s["end"], -1) for s in sessions])
    cur = peak = peak_ts = 0
    for ts, d in points:
        cur += d
        if cur > peak:
            peak, peak_ts = cur, ts

    out = {
        "users": {
            uid: {
                "name": names.get(uid),
                "seconds": u["seconds"],
                "sessions": u["sessions"],
                "longest_session": u["longest"],
                "channels": dict(sorted(u["channels"].items(), key=lambda x: -x[1])),
                "hours_utc": u["hours"],
            } for uid, u in per_user.items()
        },
        "channels": {cid: c for cid, c in per_chan.items()},
        "pairs": [{"a": a, "b": b, "seconds": s} for (a, b), s in sorted(pair.items(), key=lambda x: -x[1])[:50]],
        "peak_concurrent": {"count": peak, "ts": peak_ts},
        "timeline": {"m": dict(timeline["m"]), "w": dict(timeline["w"])},
        "quality": {"sessions": len(sessions), "dropped": dropped, "max_session_hours": args.max_hours},
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)

    top = sorted(out["users"].items(), key=lambda x: -x[1]["seconds"])[:10]
    print(f"сессий: {len(sessions)}, отброшено: {dropped}")
    for uid, u in top:
        print(f"{(u['name'] or uid):25} {u['seconds']/3600:6.1f} ч  ({u['sessions']} сессий)")
    print(f"пик онлайна в войсе: {peak} чел.")


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--channel", required=True)
    f.add_argument("--after", required=True, help="YYYY-MM-DD (UTC)")
    f.add_argument("--out", default="voice_events.json")
    f.set_defaults(fn=cmd_fetch)
    s = sub.add_parser("stats")
    s.add_argument("--events", default="voice_events.json")
    s.add_argument("--out", default="voice_stats.json")
    s.add_argument("--max-hours", type=float, default=12, help="макс. длина сессии (защита от пропущенных leave)")
    s.add_argument("--end-ts", type=int, default=None, help="unix-время конца данных (по умолчанию время выгрузки)")
    s.set_defaults(fn=cmd_stats)
    args = p.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
