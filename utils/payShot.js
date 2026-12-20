import puppeteer from 'puppeteer'

// 大神充值中心 → 蛋仔派对充值助手活动页（umi 单页应用，需要真浏览器跑 JS）
const PAGE_URL = 'https://pay.ds.163.com/activity/u5'
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
const CACHE_MS = 10 * 60 * 1000

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function getBrowser () {
  const g = (globalThis.__gokPayBrowser ||= { promise: null })
  if (g.promise) {
    const b = await g.promise.catch(() => null)
    if (b && b.connected) return b
    g.promise = null
  }
  g.promise = puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars']
  })
  return g.promise
}

function parseCookies (cookie) {
  return String(cookie || '').split(';').map(s => s.trim()).filter(Boolean).flatMap(kv => {
    const i = kv.indexOf('=')
    if (i <= 0) return []
    return [{ name: kv.slice(0, i), value: kv.slice(i + 1), domain: '.163.com', path: '/' }]
  })
}

export async function shotRecharge (cookie = '') {
  const caches = (globalThis.__gokPayShot ||= new Map())
  const hit = caches.get(cookie)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.buf

  const browser = await getBrowser()
  const page = await browser.newPage()
  try {
    await page.setUserAgent(UA)
    await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const cookies = parseCookies(cookie)
    if (cookies.length) await page.setCookie(...cookies)
    await page.goto(PAGE_URL, { waitUntil: 'networkidle2', timeout: 60000 })
    await sleep(1200)

    // 列表是懒加载的：滚到底把后面的商品和图片都触发出来，直到高度不再变化
    let last = -1
    for (let i = 0; i < 8; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      await sleep(800)
      const h = await page.evaluate(() => document.body.scrollHeight)
      if (h === last) break
      last = h
    }
    await page.evaluate(async () => {
      await Promise.all([...document.images].map(img => (img.complete ? null : new Promise(res => {
        img.addEventListener('load', res, { once: true })
        img.addEventListener('error', res, { once: true })
        setTimeout(res, 5000)
      }))))
    })
    await page.evaluate(() => window.scrollTo(0, 0))
    await sleep(300)

    const buf = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 92 })
    if (caches.size >= 8) caches.delete(caches.keys().next().value)
    caches.set(cookie, { buf, at: Date.now() })
    return buf
  } finally {
    await page.close().catch(() => {})
  }
}
