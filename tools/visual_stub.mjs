// заглушка сервера для визуальных проверок: отдаёт dist, фейковые /api/me и /api/recap (данные из data/recap.json),
// фейковое медиа на /media/:id и /setcase/:c — обрезать top до N карточек для краевых случаев.
// запуск: node tools/visual_stub.mjs [ник]  → сервер на :3210
import express from 'express'
import fs from 'fs'
import path from 'path'
const NAME = process.argv[2]
const D = JSON.parse(fs.readFileSync('data/recap.json', 'utf-8'))
const app = express()
let CASE = null
app.get('/api/me', (req, res) => res.json({id: Object.keys(D.users)[0], name: NAME || 'тест', avatar: '/media/av'}))
app.get('/setcase/:c', (req, res) => { CASE = req.params.c; res.send('ok') })
app.get('/api/recap', (req, res) => {
  // как на проде: ?as= — id или имя (lower), иначе ник из argv
  const as = req.query.as
  let u = as ? (D.users[as] || Object.values(D.users).find(x => x.name?.toLowerCase() === String(as).toLowerCase())) : null
  u = u || Object.values(D.users).find(x => !NAME || x.name === NAME) || Object.values(D.users).find(x => x.top?.length)
  const me = {...u}
  if (CASE === '0') me.top = []
  else if (CASE === '1') me.top = me.top.slice(0, 1)
  if (me.best) me.best.link = 'https://example.com'
  res.json({me, global: D.global})
})
// события года — как на проде, из data/events.json (читаем на каждый запрос: правки видны без рестарта)
app.get('/api/events', (req, res) => {
  let E = {events: []}
  try { E = JSON.parse(fs.readFileSync('data/events.json', 'utf-8')) } catch {}
  res.json(E)
})
const FAKE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="140"><rect width="200" height="140" fill="#6655aa"/><circle cx="60" cy="70" r="40" fill="#aa88dd"/><rect x="110" y="40" width="70" height="60" rx="8" fill="#44ddaa"/></svg>'
app.get('/media/:id', (req, res) => res.type('image/svg+xml').send(FAKE_SVG))
app.use(express.static('dist'))
app.listen(3210, () => console.log('визуальный стаб на :3210'))