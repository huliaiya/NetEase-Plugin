/**
 * 拉一张随机背景图，转成 base64 data URI 直接给模板用。
 * 不落盘、不缓存 —— 每次渲染都重新请求，天然"用完就删"。
 * 失败返回空串，模板回退默认渐变背景。
 */
const BG_API = 'https://t.alcy.cc/mp'

export async function fetchRandomBg (timeoutMs = 5000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(BG_API, { signal: controller.signal, redirect: 'follow' })
    if (!res.ok) return ''
    const buf = Buffer.from(await res.arrayBuffer())
    const mime = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim()
    // 太大的图塞进 HTML 会拖慢截图，超过 1MB 就回退默认背景
    if (!buf.length || buf.length > 1024 * 1024) return ''
    return `data:${mime};base64,${buf.toString('base64')}`
  } catch {
    return ''
  } finally {
    clearTimeout(timer)
  }
}

export default fetchRandomBg
