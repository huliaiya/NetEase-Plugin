import Config from '#components/Config.js'

export function signerBase () {
  return String(Config.get('config', 'appSignerUrl', '') || '').trim().replace(/\/+$/, '')
}

export async function signUrl (url, body, headers) {
  const base = signerBase()
  if (!base) throw new Error('未配置签名服务地址（锅巴面板 → 签名服务 → 签名服务地址）')
  let res
  try {
    res = await fetch(`${base}/sign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url, body: body || '', headers: headers || {} }),
      signal: AbortSignal.timeout(15000)
    })
  } catch (err) {
    throw new Error(`签名服务不可用（${base}）：${err?.message || err}`)
  }
  const text = await res.text()
  let json
  try { json = JSON.parse(text) } catch { throw new Error(`签名服务返回异常：${text.slice(0, 120)}`) }
  if (!json.ok || !json.signedUrl) throw new Error(`签名失败：${json.error || text.slice(0, 120)}`)
  return json.signedUrl
}

export default { signerBase, signUrl }
