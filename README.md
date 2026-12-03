# Рекап сервера
1. Экспорт: положите JSON-экспорт чатов в `exports/` (UTC, с тродами; только каналы, которые можно показывать участникам).
2. Войс: `python tools/voice_logs.py fetch ...` затем `stats` (см. скрипт).
3. `python tools/build_recap.py exports voice_stats.json > data/recap.json`
4. Discord Developer Portal → OAuth2: Redirect = REDIRECT_URI из `.env`; секрет клиента в `.env`.
5. `cp .env.example .env`, заполнить; `npm i`.
6. Локально: `npm run server` и `npm run dev` (http://localhost:5173). Прод: `npm start` на хосте с Node 20+, REDIRECT_URI с https.
`data/recap.json` лежит только на сервере и отдаётся через API после проверки членства — в статику не кладите.
