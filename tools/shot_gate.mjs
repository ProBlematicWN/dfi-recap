// скриншоты экранов входа и приветствия на 375/1440: node tools/shot_gate.mjs
// нужен стаб: node tools/visual_stub.mjs [ник]
import {chromium} from 'playwright-core'
import fs from 'fs'
const NAME = process.argv[2]
fs.mkdirSync('/tmp/dfi-shots', {recursive: true})
const b = await chromium.launch({executablePath: fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':'/usr/bin/google-chrome-stable', headless: true})
for (const [w, h] of [[1440, 900], [375, 812]]) {
  // вход (с ошибкой — чтобы видеть её стиль)
  const p = await b.newPage({viewport: {width: w, height: h}})
  await p.goto(`http://127.0.0.1:3210/?as=${encodeURIComponent(NAME || '425189732494999552')}&error=not_member`) // дефолт — id fijiwj
  await p.waitForSelector('.gate-h')
  let ov = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  console.log(`login ${w}px: горизонт.скролл=${ov}`)
  await p.screenshot({path: `/tmp/dfi-shots/gate-login-${w}.png`})
  // приветствие
  await p.goto(`http://127.0.0.1:3210/?as=${encodeURIComponent(NAME || '425189732494999552')}`)
  await p.waitForSelector('.gate-h')
  await p.waitForTimeout(300)
  ov = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  console.log(`hello ${w}px: горизонт.скролл=${ov}`)
  await p.screenshot({path: `/tmp/dfi-shots/gate-hello-${w}.png`})
  await p.close()
}
await b.close()