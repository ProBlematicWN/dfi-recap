# dfi-recap

Сайт - итоги года по Discord-серверу: статистика сообщений, войса, лучшие сообщения, граф общения и пин-секция "События года". React + Vite на фронте, node js на бэке.

## Стек

- **Фронт**: React 18 + Vite (SPA, без роутера)
- **Бэк**: Node.js (express-style сервер `server.js`), читает `data/recap.json` один раз при старте
- **Пайплайн данных**: Python-скрипты в `tools/`

## Запуск

```bash
cp .env.example .env   # заполнить (см. ниже)
npm i
npm run server         # бэк на :3000
npm run dev            # фронт на :5173 (или npm run devall)
```

Прод: `npm run build` → `npm start` (нужен Node 20+, REDIRECT_URI с https).

## Переменные окружения (`.env`)

| Переменная | Что это |
|---|---|
| `DISCORD_BOT_TOKEN` | токен бота (для экспорта и войс-статей) |
| `CLIENT_ID` / `CLIENT_SECRET` | OAuth2-приложение из [Developer Portal](https://discord.com/developers/applications) |
| `REDIRECT_URI` | должен ТОЧНО совпадать с Redirect URI в Portal, иначе Discord молча не отдаст код |
| `GUILD_ID` | id сервера (нужен для ссылок «Посмотреть») |
| `GUEST_TOKEN` | секрет гостевого входа `/?guest=<token>` (cookie `g` на 30 дней, без аккаунта) |

## Пайплайн данных (порядок важен)

1. **JSON-экспорт чатов** через [DCE CLI](https://github.com/tyrrrz/discordchatexporter) в `exports/` — БЕЗ тредов. Для дельты использовать `--after` по концу прошлого экспорта.
2. **Войс-логи** — MEE6 пишет их в Components V2, которые DCE не видит, поэтому отдельно:
   ```bash
   python3 tools/voice_logs.py fetch --channel <id войс-канала> --after <дата экспорта> --out voice_events.json
   python3 tools/voice_logs.py stats --events voice_events.json --out voice_stats.json
   ```
3. **Рекап**:
   ```bash
   python3 tools/build_recap.py exports voice_stats.json > data/recap.json
   ```
4. **Медиа** — ссылки от CDN Discord живы ~сутки, поэтому качать сразу после экспорта:
   ```bash
   python3 tools/download_media.py
   ```
   Качает только медиа из best/top-сообщений рекапа в `media/`, идемпотентно (пропускает скачанное, сносит лишнее, пересобирает `media/manifest.json`).
5. **Рестарт сервера** — `server.js` читает `data/recap.json` один раз при старте.

## Структура

```
exports/        JSON-экспорты чатов (приватное, в .gitignore)
data/recap.json собранный рекап (приватное)
data/events.json события года (правится вручную)
src/            фронт (App.jsx — все слайды)
tools/          скрипты сборки + визуальная проверка
server.js       прод-сервер (auth, API, медиа, кеширование аватарок)
media/          скачанные вложения (manifest.json, в .gitignore)
events-media/   фотки событий года (в .gitignore)
```

## Тонкости

- **Данные приватные**: `exports/`, `data/*.json` (кроме `events.json`), `voice_*.json`, `.env`.
- **Тест-режим**: `?as=<discord id>` — рекап от лица другого участника (принимаются только id).
- **Гостевой режим**: `/?guest=<GUEST_TOKEN>` — вход без аккаунта; дальше `/api/*` видит гостя (без `?as=` — только глобальный рекап).
- Пинги в экспортах DCE рендерит как текст `@Ник` — `build_recap.py` вычищает их перед подсчётом слов, иначе ники уедут в топ-слов.
