import crypto from 'node:crypto'
import Config from '#components/Config.js'
import { signUrl } from './appSigner.js'

const CHECKSUM_SECRET = 'affa62e3b7376a0cbd20ea2f6c07072f'

export function appCreds () {
  const d = Config.get('config', 'dashen', {}) || {}
  return {
    uid: String(d.glUid || ''),
    token: String(d.glToken || ''),
    deviceId: String(d.glDeviceId || ''),
    version: String(d.glVersion || '4.28.0'),
    clientType: String(d.glClientType || '50')
  }
}

export function hasAppCreds () {
  const c = appCreds()
  return !!(c.uid && c.token && c.deviceId)
}

/** 大神 App 协议 POST：GL 头 + URL 签名（走手机端签名服务） */
export async function appPost (url, bodyObj, opts = {}) {
  const c = appCreds()
  if (!c.uid || !c.token) throw new Error('缺少大神登录凭据，请先发 #网易登录 扫码登录。')
  if (!c.deviceId) throw new Error('缺少设备 ID（dashen.glDeviceId），请在锅巴面板配置。')
  const curtime = Date.now()
  const nonce = `${curtime}_${BigInt.asIntN(64, crypto.randomBytes(8).readBigUInt64BE())}`
  const source = c.uid
  const checksum = crypto.createHash('sha1')
    .update(CHECKSUM_SECRET + c.clientType + curtime + c.deviceId + nonce + source + c.token + c.uid + c.version)
    .digest('hex')
  const body = JSON.stringify(bodyObj)
  const signedUrl = await signUrl(url, body, {
    'GL-ClientType': c.clientType,
    'GL-DeviceId': c.deviceId,
    'GL-Nonce': nonce,
    'GL-Token': c.token,
    'GL-Uid': c.uid
  })
  const headers = {
    'gl-clienttype': c.clientType,
    'gl-curtime': String(curtime),
    'gl-deviceid': c.deviceId,
    'gl-version': c.version,
    'gl-nonce': nonce,
    'gl-channel': 'lite_mi',
    'gl-uid': c.uid,
    'gl-token': c.token,
    'gl-source': source,
    'gl-checksum': checksum,
    'gl-requesttime': String(curtime + 115),
    'content-type': 'application/json; charset=utf-8',
    'user-agent': 'okhttp/4.9.1',
    'httpdns': 'false'
  }
  if (opts.squareId) headers['gl-activesquareid'] = opts.squareId
  const res = await fetch(signedUrl, { method: 'POST', headers, body })
  const text = await res.text()
  try { return JSON.parse(text) } catch { throw new Error(`接口返回异常（HTTP ${res.status}）：${text.slice(0, 160)}`) }
}

export default { appCreds, hasAppCreds, appPost }
