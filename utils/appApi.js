import { signerBase } from './appSigner.js'

export async function signerSession () {
  const base = signerBase()
  if (!base) return null
  try {
    const res = await fetch(`${base}/session`, { signal: AbortSignal.timeout(6000) })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

/** 大神 App 协议 POST：由签名服务持有会话并代发请求（824 时自动重新登录） */
export async function appPost (url, bodyObj, opts = {}) {
  const base = signerBase()
  if (!base) throw new Error('未配置签名服务地址')
  let res
  try {
    res = await fetch(`${base}/app`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url, body: JSON.stringify(bodyObj), squareId: opts.squareId || '' }),
      signal: AbortSignal.timeout(25000)
    })
  } catch (err) {
    throw new Error(`签名服务不可用（${base}）：${err?.message || err}`)
  }
  const text = await res.text()
  let json
  try { json = JSON.parse(text) } catch { throw new Error(`签名服务返回异常：${text.slice(0, 120)}`) }
  if (!json.ok) throw new Error(`签名服务代理失败：${json.error || text.slice(0, 120)}`)
  return json.data
}

export default { appPost, signerSession }
