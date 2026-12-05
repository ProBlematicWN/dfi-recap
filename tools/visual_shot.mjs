// визуальная проверка: headless-скриншоты первого слайда на 375px и 1440px при top=0/1/8.
// нужен поднятый стаб: node tools/visual_stub.mjs [ник]  → потом: node tools/visual_shot.mjs [ник]
// скриншоты в /tmp/dfi-shots/, в консоль — число карточек и наличие горизонтального скролла
import {chromium} from 'playwright-core'
import fs from 'fs'
const NAME = process.argv[2]
fs.mkdirSync('/tmp/dfi-shots', {recursive: true})
const b = await chromium.launch({executablePath: '/usr/bin/chromium', headless: true})
for (const [w, h] of [[375, 812], [1440, 900]]) {
  for (const c of ['0', '1', '8']) {
    await fetch(`http://127.0.0.1:3210/setcase/${c}`)
    const p = await b.newPage({viewport: {width: w, height: h}})
    await p.goto(`http://127.0.0.1:3210/?as=${encodeURIComponent(NAME || 'fijiwj')}`)
    await p.click('button:has-text("Получить рекап")')
    await p.waitForSelector('.frame')
    await p.waitForTimeout(2200)
    const cards = await p.locator('.bbg-card').count()
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    console.log(`${w}px case=${c}: карточек=${cards}, горизонт.скролл=${overflow}`)
    await p.screenshot({path: `/tmp/dfi-shots/slide-${w}-case${c}.png`})
    await p.close()
  }
}
await b.close()