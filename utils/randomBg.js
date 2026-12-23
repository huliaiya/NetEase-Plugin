/**
 * 拉一张随机背景图，转成 base64 data URI 直接给模板用。
 * 不落盘、不缓存 —— 每次渲染都重新请求，天然"用完就删"。
 * 失败返回空串，模板回退默认渐变背景。
 */
const BG_API = 'https://t.alcy.cc/mp'
const BG_MAX_BYTES = 1024 * 1024
const BG_HARD_MAX_BYTES = 4 * 1024 * 1024
const BG_ATTEMPTS = 3

async function fetchOnce (timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${BG_API}?t=${Date.now()}`, { signal: controller.signal, redirect: 'follow', cache: 'no-store' })
    if (!res.ok) return null
    const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!mime.startsWith('image/')) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (!buf.length) return null
    return { mime, buf }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchRandomBg (timeoutMs = 5000) {
  let fallback = null
  for (let i = 0; i < BG_ATTEMPTS; i++) {
    const img = await fetchOnce(timeoutMs)
    if (!img || img.buf.length > BG_HARD_MAX_BYTES) continue
    if (img.buf.length <= BG_MAX_BYTES) {
      return `data:${img.mime};base64,${img.buf.toString('base64')}`
    }
    // 偶发超大图（常见 3~4MB）：优先重试换一张小图，全部偏大时仍用最小的一张，避免整页回退成固定渐变
    if (!fallback || img.buf.length < fallback.buf.length) fallback = img
  }
  if (!fallback) return ''
  return `data:${fallback.mime};base64,${fallback.buf.toString('base64')}`
}

export default fetchRandomBg
