import puppeteer from 'puppeteer'

// 大神充值中心 → 蛋仔派对充值助手活动页（umi 单页应用，需要真浏览器跑 JS）
const PAGE_URL = 'https://pay.ds.163.com/activity/u5'
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
const CACHE_MS = 10 * 60 * 1000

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

export async function shotRecharge () {
  const cache = (globalThis.__gokPayShot ||= { buf: null, at: 0 })
  if (cache.buf && Date.now() - cache.at < CACHE_MS) return cache.buf

  const browser = await getBrowser()
  const page = await browser.newPage()
  try {
    await page.setUserAgent(UA)
    await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    await page.goto(PAGE_URL, { waitUntil: 'networkidle2', timeout: 60000 })
    await new Promise(r => setTimeout(r, 1500))
    const buf = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 92 })
    cache.buf = buf
    cache.at = Date.now()
    return buf
  } finally {
    await page.close().catch(() => {})
  }
}
