import crypto from 'node:crypto'

const QR_BASE = 'https://q.reg.163.com/qrcode'
const INF_BASE = 'https://inf.ds.163.com'
const PRODUCT = 'godlike_web'
const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'

function parseLoose (text) {
  const i = text.indexOf('{')
  return i < 0 ? {} : JSON.parse(text.slice(i))
}

function cookieHeader (jar) {
  return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ')
}

/** 从 Set-Cookie 头数组里合并进 cookie jar */
function absorbCookies (jar, cookies) {
  for (const line of (cookies || [])) {
    const [kv] = line.split(';')
    const eq = kv.indexOf('=')
    if (eq <= 0) continue
    const k = kv.slice(0, eq).trim()
    const v = kv.slice(eq + 1).trim()
    // 值被清空 / 过期时间归零 = 服务端要删除这个 cookie
    if (!v || /Expires=Thu, 01 Jan 1970/i.test(line)) delete jar[k]
    else jar[k] = v
  }
}

/**
 * 网易大神网页扫码登录（网页协议，无 App 签名）。
 * 完整链路已实测跑通：
 *   getqrcodeid → 二维码 → qrcodeauthstatus → qrcodeauth(newQrCode) → qrcodeSetCookie
 *   → web/base/login（拿 uid + 登录态 Cookie）→ web/game/report/getReportToken（SHA1 签名换战绩 token）
 */
class DashenLogin {
  /** 第一步：申请二维码 */
  async createQrcode () {
    const res = await fetch(`${QR_BASE}/getqrcodeid/?product=${PRODUCT}`, { headers: { referer: 'https://ds.163.com/', 'user-agent': UA } })
    const json = parseLoose(await res.text())
    const uuid = json?.l?.i
    if (!uuid) throw new Error(`获取二维码失败: ${JSON.stringify(json).slice(0, 160)}`)
    return { uuid, qrUrl: this.qrUrl(uuid) }
  }

  qrUrl (uuid, size = 200) {
    return `${QR_BASE}/getGeneralUrlQrcode?uuid=${uuid}&size=${size}&url=${encodeURIComponent('https://ds.163.com')}&url2=${encodeURIComponent('https://ds.163.com')}&product=${PRODUCT}`
  }

  async qrcodeImage (uuid, size = 200) {
    const res = await fetch(this.qrUrl(uuid, size), { headers: { referer: 'https://ds.163.com/', 'user-agent': UA } })
    if (!res.ok) throw new Error(`二维码图片 HTTP ${res.status}`)
    return Buffer.from(await res.arrayBuffer())
  }

  /** 轮询扫码状态：waiting / confirmed / expired */
  async poll (uuid) {
    const res = await fetch(`${QR_BASE}/qrcodeauthstatus?product=${PRODUCT}&uuid=${uuid}`, { headers: { referer: 'https://ds.163.com/', 'user-agent': UA } })
    const json = parseLoose(await res.text())
    const code = String(json.retCode)
    if (code === '408') return 'waiting'
    if (code === '200' || code === '409') return 'confirmed'
    if (code === '401' || code === '403' || code === '404') return 'expired'
    return { code, raw: json }
  }

  /**
   * 扫码确认后完成登录，返回战绩需要的凭据。
   * 返回值可直接写进 config：{ glToken, glUid, dts, cookie }
   */
  async finish (uuid) {
    const jar = {}
    const common = { referer: 'https://ds.163.com/', 'user-agent': UA }

    // 1. 授权确认（关键步骤，带 newQrCode=1，之前漏这步导致 Cookie 全空）
    const auth = await fetch(`${QR_BASE}/qrcodeauth?product=${PRODUCT}&uuid=${uuid}&newQrCode=1`, { headers: common })
    const authJson = parseLoose(await auth.text())
    if (String(authJson.retCode) !== '200') throw new Error(`扫码授权失败: ${JSON.stringify(authJson).slice(0, 160)}`)

    // 2. 换登录 Cookie（同上一步的会话，Set-Cookie 里带真实登录态）
    const sc = await fetch(`${QR_BASE}/qrcodeSetCookie?product=${PRODUCT}&uuid=${uuid}&url=${encodeURIComponent('https://ds.163.com')}&url2=${encodeURIComponent('https://ds.163.com')}`, { headers: common })
    absorbCookies(jar, sc.headers.getSetCookie?.() || [])

    // 3. web 登录，拿 uid 和 ds.163.com 会话 Cookie
    const login = await fetch(`${INF_BASE}/v1/web/base/login`, {
      method: 'POST',
      headers: { ...common, 'content-type': 'application/json', origin: 'https://ds.163.com', cookie: cookieHeader(jar) },
      body: '{}'
    })
    absorbCookies(jar, login.headers.getSetCookie?.() || [])
    const loginJson = await login.json().catch(() => ({}))
    const uid = loginJson?.result?.user?.uid
    if (!uid) throw new Error(`web 登录失败: ${JSON.stringify(loginJson).slice(0, 160)}`)

    // 4. 用 SHA1 签名换战绩 token
    const body = { appKey: 'u5', roleId: String(uid), server: '1', source: 1, type: 'weekly' }
    const bodyStr = JSON.stringify(body)
    const xsrf = jar['GL-XSRF-TOKEN'] || ''
    const checksum = crypto.createHash('sha1').update(bodyStr + xsrf).digest('hex')
    const rep = await fetch(`${INF_BASE}/v1/web/game/report/getReportToken`, {
      method: 'POST',
      headers: {
        ...common,
        'content-type': 'application/json;charset=UTF-8',
        origin: 'https://ds.163.com',
        cookie: cookieHeader(jar),
        'GL-ClientType': '60',
        'GL-Uid': uid,
        'GL-DeviceId': jar['GOD_UUID'] || '',
        'GL-X-XSRF-TOKEN': xsrf,
        'GL-CheckSum': checksum,
        'GL-Nonce': String(Date.now())
      },
      body: bodyStr
    })
    const repJson = await rep.json().catch(() => ({}))
    if (repJson.code !== 200 || !repJson.result?.token) {
      throw new Error(`换战绩 token 失败: code=${repJson.code} ${repJson.errmsg || ''}`)
    }

    return {
      glToken: repJson.result.token,
      reportToken: repJson.result.token,
      glUid: uid,
      dts: repJson.result.day,
      cookie: cookieHeader(jar)
    }
  }

  // 兼容旧调用：setCookie 保留但只返回 Cookie
  async setCookie (uuid) {
    const jar = {}
    const common = { referer: 'https://ds.163.com/', 'user-agent': UA }
    await fetch(`${QR_BASE}/qrcodeauth?product=${PRODUCT}&uuid=${uuid}&newQrCode=1`, { headers: common })
    const sc = await fetch(`${QR_BASE}/qrcodeSetCookie?product=${PRODUCT}&uuid=${uuid}&url=${encodeURIComponent('https://ds.163.com')}&url2=${encodeURIComponent('https://ds.163.com')}`, { headers: common })
    absorbCookies(jar, sc.headers.getSetCookie?.() || [])
    return { status: sc.status, cookies: Object.entries(jar).map(([k, v]) => `${k}=${v}`) }
  }
}

export default new DashenLogin()
