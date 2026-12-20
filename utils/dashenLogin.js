import crypto from 'node:crypto'

const jf = (url, opts = {}) => fetch(url, { ...opts, signal: AbortSignal.timeout(15000) })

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

function parseCookieExpiry (line) {
  const m = /;\s*max-age=(\d+)/i.exec(line)
  if (m) return Date.now() + Number(m[1]) * 1000
  const e = /;\s*expires=([^;]+)/i.exec(line)
  if (e) {
    const t = Date.parse(e[1])
    if (Number.isFinite(t)) return t
  }
  return 0
}

function absorbCookies (jar, cookies, meta) {
  for (const line of (cookies || [])) {
    const [kv] = line.split(';')
    const eq = kv.indexOf('=')
    if (eq <= 0) continue
    const k = kv.slice(0, eq).trim()
    const v = kv.slice(eq + 1).trim()
    if (!v || /Expires=Thu, 01 Jan 1970/i.test(line)) delete jar[k]
    else jar[k] = v
    const exp = parseCookieExpiry(line)
    if (exp && meta && exp > (meta.expiresAt || 0)) meta.expiresAt = exp
  }
}

/**
 * 网易大神网页扫码登录（网页协议，无 App 签名）。
 * 完整链路实测跑通：二维码 → 授权 → Cookie → web 登录 → 战绩 token → 绑定角色列表。
 */
class DashenLogin {
  async createQrcode () {
    const res = await jf(`${QR_BASE}/getqrcodeid/?product=${PRODUCT}`, { headers: { referer: 'https://ds.163.com/', 'user-agent': UA } })
    const json = parseLoose(await res.text())
    const uuid = json?.l?.i
    if (!uuid) throw new Error(`获取二维码失败: ${JSON.stringify(json).slice(0, 160)}`)
    return { uuid, qrUrl: this.qrUrl(uuid) }
  }

  qrUrl (uuid, size = 200) {
    return `${QR_BASE}/getGeneralUrlQrcode?uuid=${uuid}&size=${size}&url=${encodeURIComponent('https://ds.163.com')}&url2=${encodeURIComponent('https://ds.163.com')}&product=${PRODUCT}`
  }

  async qrcodeImage (uuid, size = 200) {
    const res = await jf(this.qrUrl(uuid, size), { headers: { referer: 'https://ds.163.com/', 'user-agent': UA } })
    if (!res.ok) throw new Error(`二维码图片 HTTP ${res.status}`)
    return Buffer.from(await res.arrayBuffer())
  }

  /** 轮询扫码状态：waiting / confirmed / expired */
  async poll (uuid) {
    const res = await jf(`${QR_BASE}/qrcodeauthstatus?product=${PRODUCT}&uuid=${uuid}`, { headers: { referer: 'https://ds.163.com/', 'user-agent': UA } })
    const json = parseLoose(await res.text())
    const code = String(json.retCode)
    if (code === '408') return 'waiting'   // 未扫
    if (code === '409') return 'scanned'   // 已扫，待在 App 里点确认
    if (code === '200') return 'confirmed' // 已确认
    if (code === '401' || code === '403' || code === '404') return 'expired'
    return { code, raw: json }
  }

  /** 带 SHA1 签名的 web POST（网页协议统一签名方式） */
  async signedPost (path, body, jar, extra = {}) {
    const bodyStr = JSON.stringify(body)
    const xsrf = jar['GL-XSRF-TOKEN'] || ''
    const checksum = crypto.createHash('sha1').update(bodyStr + xsrf).digest('hex')
    const res = await jf(`${INF_BASE}${path}`, {
      method: 'POST',
      headers: {
        'user-agent': UA,
        'content-type': 'application/json;charset=UTF-8',
        origin: 'https://ds.163.com',
        referer: 'https://ds.163.com/',
        cookie: cookieHeader(jar),
        'GL-ClientType': '60',
        'GL-Uid': extra.uid || jar['GOD_UUID'] || '',
        'GL-DeviceId': jar['GOD_UUID'] || '',
        'GL-X-XSRF-TOKEN': xsrf,
        'GL-CheckSum': checksum,
        'GL-Nonce': String(Date.now())
      },
      body: bodyStr
    })
    return res.json().catch(() => ({}))
  }

  /**
   * 扫码确认后完成登录。
   * @returns { glToken, reportToken, glUid, dts, cookie, roles:[{roleId,appKey,game,nick,server,serverName}] }
   */
  async finish (uuid) {
    const jar = {}
    const meta = { expiresAt: 0 }
    const common = { referer: 'https://ds.163.com/', 'user-agent': UA }

    // 1. 授权确认（newQrCode=1 不能少，否则 Cookie 全空）
    const auth = await jf(`${QR_BASE}/qrcodeauth?product=${PRODUCT}&uuid=${uuid}&newQrCode=1`, { headers: common })
    const authJson = parseLoose(await auth.text())
    if (String(authJson.retCode) === '409') {
      // 已扫但还没在 App 里点确认，属中间态，让轮询继续等
      const err = new Error('扫码待确认')
      err.code = 409
      throw err
    }
    if (String(authJson.retCode) !== '200') throw new Error(`扫码授权失败: ${JSON.stringify(authJson).slice(0, 160)}`)

    // 2. 换登录 Cookie
    const sc = await jf(`${QR_BASE}/qrcodeSetCookie?product=${PRODUCT}&uuid=${uuid}&url=${encodeURIComponent('https://ds.163.com')}&url2=${encodeURIComponent('https://ds.163.com')}`, { headers: common })
    absorbCookies(jar, sc.headers.getSetCookie?.() || [], meta)

    // 3. web 登录，拿 uid
    const login = await jf(`${INF_BASE}/v1/web/base/login`, {
      method: 'POST',
      headers: { ...common, 'content-type': 'application/json', origin: 'https://ds.163.com', cookie: cookieHeader(jar) },
      body: '{}'
    })
    absorbCookies(jar, login.headers.getSetCookie?.() || [], meta)
    const loginJson = await login.json().catch(() => ({}))
    const uid = loginJson?.result?.user?.uid
    if (!uid) throw new Error(`web 登录失败: ${JSON.stringify(loginJson).slice(0, 160)}`)

    // 4. SHA1 签名换战绩 token
    const repJson = await this.signedPost('/v1/web/game/report/getReportToken', {
      appKey: 'u5', roleId: String(uid), server: '1', source: 1, type: 'weekly'
    }, jar, { uid })
    if (repJson.code !== 200 || !repJson.result?.token) {
      throw new Error(`换战绩 token 失败: code=${repJson.code} ${repJson.errmsg || ''}`)
    }

    // 5. 趁登录态新鲜，拉账号绑定的所有游戏角色，并为每个角色换专属 token
    const roles = await this.fetchRoles(jar, uid)
    for (const role of roles) {
      try {
        const roleToken = await this.signedPost('/v1/web/game/report/getReportToken', {
          appKey: role.appKey || 'u5',
          roleId: role.roleId,
          server: role.server || '1',
          source: 1,
          type: 'weekly'
        }, jar, { uid })
        if (roleToken.code === 200 && roleToken.result?.token) {
          role.reportToken = roleToken.result.token
          role.dts = roleToken.result.day
        }
      } catch (err) {
        globalThis.logger?.warn?.(`[网易扫码] 角色 ${role.game} 换 token 失败：${err?.message || err}`)
      }
    }

    return {
      glToken: repJson.result.token,
      reportToken: repJson.result.token,
      glUid: uid,
      dts: repJson.result.day,
      cookie: cookieHeader(jar),
      cookieExpiresAt: meta.expiresAt || 0,
      roles
    }
  }

  /** 获取当前账号绑定的所有游戏角色（网页接口，同一套 SHA1 签名） */
  async fetchRoles (jar, uid) {
    try {
      const json = await this.signedPost('/v1/web/role-list-query/getBindList', {}, jar, { uid })
      if (json.code !== 200 || !Array.isArray(json.result)) return []
      return json.result.map(r => ({
        roleId: String(r.roleId || ''),
        appKey: r.appKey || '',
        game: r.game || '',
        nick: r.nick || '',
        server: String(r.server || ''),
        serverName: r.serverName || ''
      })).filter(r => r.roleId)
    } catch {
      return []
    }
  }

  async setCookie (uuid) {
    const jar = {}
    const common = { referer: 'https://ds.163.com/', 'user-agent': UA }
    await jf(`${QR_BASE}/qrcodeauth?product=${PRODUCT}&uuid=${uuid}&newQrCode=1`, { headers: common })
    const sc = await jf(`${QR_BASE}/qrcodeSetCookie?product=${PRODUCT}&uuid=${uuid}&url=${encodeURIComponent('https://ds.163.com')}&url2=${encodeURIComponent('https://ds.163.com')}`, { headers: common })
    absorbCookies(jar, sc.headers.getSetCookie?.() || [])
    return { status: sc.status, cookies: Object.entries(jar).map(([k, v]) => `${k}=${v}`) }
  }
}

export default new DashenLogin()
