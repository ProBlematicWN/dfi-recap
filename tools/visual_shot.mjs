// визуальная проверка: headless-скриншоты на 375px и 1440px — слайд 1 при top=0/1/8 плюс остальные слайды (top=8).
// нужен поднятый стаб: node tools/visual_stub.mjs [ник]  → потом: node tools/visual_shot.mjs [id]
// скриншоты в /tmp/dfi-shots/, в консоль — число карточек и наличие горизонтального скролла
import {chromium} from 'playwright-core'
import fs from 'fs'
const NAME = process.argv[2]
fs.mkdirSync('/tmp/dfi-shots', {recursive: true})
const b = await chromium.launch({executablePath: fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':'/usr/bin/google-chrome-stable', headless: true})
for (const [w, h] of [[375, 812], [1440, 900]]) {
  for (const c of ['0', '1', '8']) {
    await fetch(`http://127.0.0.1:3210/setcase/${c}`)
    const p = await b.newPage({viewport: {width: w, height: h}})
    await p.goto(`http://127.0.0.1:3210/?as=${encodeURIComponent(NAME || '425189732494999552')}`) // дефолт — id fijiwj
    await p.click('button:has-text("Получить рекап")')
    await p.waitForSelector('.frame')
    await p.waitForTimeout(2200)
    const cards = await p.locator('.bbg-msg').count() // скелетоны в колонках водопада
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    console.log(`${w}px case=${c}: карточек=${cards}, горизонт.скролл=${overflow}`)
    await p.screenshot({path: `/tmp/dfi-shots/slide-${w}-case${c}.png`})
    // остальные слайды: кликаем вправо и снимаем каждый (только при полном наборе карточек, чтобы не плодить файлы)
    if (c === '8') {
      for (let k = 1; k < 40; k++) {
        await p.keyboard.press('ArrowRight')
        // плавный скролл: ждём, пока .f-body доедет, иначе снимем в полёте
        let prev = -1, stable = 0
        for (let t = 0; t < 25; t++) {
          await p.waitForTimeout(80)
          const top = await p.$eval('.f-body', el => el.scrollTop)
          if (top === prev) { if (++stable >= 3) break } else stable = 0
          prev = top
        }
        const ov = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
        if (ov) console.log(`${w}px слайд ${k + 2}: ГОРИЗОНТАЛЬНЫЙ СКРОЛЛ`)
        await p.screenshot({path: `/tmp/dfi-shots/slide-${w}-${String(k + 2).padStart(2, '0')}.png`})
        if (await p.$eval('.f-body', el => el.scrollTop >= el.scrollHeight - el.clientHeight - 2)) break // дошли до конца
      }
    }
    await p.close()
  }
}
await b.close()