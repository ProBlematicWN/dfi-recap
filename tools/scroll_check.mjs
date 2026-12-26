// Проверка скролл-механики (нужен `npm run build` и запущенный `node tools/visual_stub.mjs` на :3210):
// 1) колесо листает слайды вертикальным скроллом; 2) «События года» пиннится, вертикальный скролл
// сдвигает таймлайн вбок; 3) после конца секции скролл снова вертикальный. Запуск: node tools/scroll_check.mjs
import {chromium} from 'playwright-core'
import fs from 'fs'
const b = await chromium.launch({executablePath: fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':'/usr/bin/google-chrome-stable', headless: true, args: ['--no-sandbox']})
for (const vp of [{width: 1440, height: 900}, {width: 375, height: 812}]) {
  const p = await b.newPage({viewport: vp})
  const errs = []
  p.on('pageerror', e => errs.push(String(e)))
  await p.goto('http://127.0.0.1:3210')
  await p.click('button:has-text("Получить рекап")')
  await p.waitForSelector('.frame')
  await p.waitForTimeout(2200)
  const n = await p.$$eval('.f-body > *', els => els.length)
  // 1) листаем все слайды колесом до конца
  await p.mouse.move(vp.width / 2, vp.height / 2)
  for (let k = 0; k < n + 3; k++) { await p.mouse.wheel(0, 1000); await p.waitForTimeout(600) }
  const top = await p.$eval('.f-body', el => Math.round(el.scrollTop))
  const max = await p.$eval('.f-body', el => el.scrollHeight - el.clientHeight)
  console.log(`[${vp.width}] секций: ${n}, scrollTop после колёс: ${top}/${max}`)
  // 2) события: пин + горизонтальный сдвиг трека
  const ev = await p.evaluate(() => {
    const sec = document.querySelector('.ev-sec'), sc = document.querySelector('.f-body')
    const sr = sec.getBoundingClientRect(), cr = sc.getBoundingClientRect()
    return {top: sc.scrollTop + (sr.top - cr.top), h: sec.getBoundingClientRect().height}
  })
  await p.evaluate(t => document.querySelector('.f-body').scrollTo({top: t + 8, behavior: 'instant'}), ev.top)
  await p.waitForTimeout(350)
  const pin = await p.evaluate(() => Math.abs(
    document.querySelector('.ev-pin').getBoundingClientRect().top -
    document.querySelector('.f-body').getBoundingClientRect().top) < 2)
  const trMid = await p.evaluate(t => {
    document.querySelector('.f-body').scrollTo({top: t, behavior: 'instant'})
    return new Promise(r => setTimeout(() => r(document.querySelector('.ev-track').style.transform || '(нет)'), 350))
  }, ev.top + ev.h * 0.5)
  console.log(`[${vp.width}] пин держится: ${pin}, transform трека в середине секции: ${trMid}`)
  // 3) после секции — скролл снова вертикальный
  await p.mouse.move(vp.width / 2, vp.height / 2)
  for (let k = 0; k < 5; k++) { await p.mouse.wheel(0, 1200); await p.waitForTimeout(600) }
  const past = await p.evaluate(t => document.querySelector('.f-body').scrollTop > t.top + t.h + 40, ev)
  console.log(`[${vp.width}] проскроллили секцию событий до конца (вертикаль вернулась): ${past}`)
  await p.screenshot({path: `/tmp/dfi-shots/scroll-${vp.width}.png`})
  console.log(`[${vp.width}] pageerror: ${errs.length ? errs.join('; ') : 'нет'}`)
  await p.close()
}
await b.close()