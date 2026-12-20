import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { PluginPath } from '#components'
import Config from '#components/Config.js'
import { readYamlFile } from './yamlUtils.js'

const REQUEST_DIR = path.join(PluginPath, 'config', 'requests')
const cache = new Map()
const REPORT_TOKEN_TTL = 6 * 60 * 60 * 1000

const GOD_BASE = 'https://god.gameyw.netease.com'
const BIGDATA_BASE = 'https://a19-v3-bigdata.gameyw.netease.com/a19-bigdata/apis/outer'

function cfg () { return Config.get('config') || {} }

function glHeaders () {
  const c = cfg().dashen || {}
  return {
    'content-type': 'application/json',
    'gl-nonce': String(crypto.randomBytes(8).readBigInt64BE()),
    'gl-uid': c.glUid || '',
    'gl-token': c.glToken || '',
    'gl-version': c.glVersion || '4.28.0',
    'gl-clienttype': c.glClientType || '50',
    'gl-source': c.glSource || 'URS',
    'gl-deviceid': c.glDeviceId || '',
    'user-agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
    'x-requested-with': 'com.netease.gl',
    origin: 'https://god.gameyw.netease.com'
  }
}

/**
 * 第一步：用 GL 会话 token 换取战绩专用 token + dts(day)。
 * 第二步的 a19 大数据接口只认这个，不需要 GL 签名头。
 */
async function getReportToken (binding, type = 'weekly') {
  const key = `reportToken:${binding._owner || 'global'}:${binding.roleId}:${type}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < REPORT_TOKEN_TTL) return hit.data

  const c = cfg()
  // 优先用当前角色专属 token（扫码时按角色换的，最准）
  if (binding?.reportToken && binding?.dts) {
    const data = { token: binding.reportToken, dts: binding.dts }
    cache.set(key, { at: Date.now(), data })
    return data
  }
  // 回落用户级凭据
  const own = binding?._creds
  if (own?.reportToken && own?.dts) {
    const data = { token: own.reportToken, dts: own.dts }
    cache.set(key, { at: Date.now(), data })
    return data
  }
  // 回落全局配置（主人账号 / 手动填的）
  if (c.dashen?.reportToken && c.dashen?.dts) {
    const data = { token: c.dashen.reportToken, dts: c.dashen.dts }
    cache.set(key, { at: Date.now(), data })
    return data
  }
  const body = {
    appKey: binding.appKey || c.gameId || 'u5',
    roleId: String(binding.roleId),
    server: String(c.server || '1'),
    source: 1,
    type
  }
  const res = await fetch(`${GOD_BASE}/v1/app/gameData/getReportToken`, {
    method: 'POST',
    headers: glHeaders(),
    body: JSON.stringify(body)
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`getReportToken HTTP ${res.status}: ${text.slice(0, 160)}`)
  let json
  try { json = JSON.parse(text) } catch { throw new Error(`getReportToken 非 JSON: ${text.slice(0, 160)}`) }
  if (json.code !== 200 || !json.result?.token) {
    throw new Error(`getReportToken 失败: code=${json.code} errmsg=${json.errmsg || ''}`)
  }
  const data = { token: json.result.token, dts: json.result.day }
  cache.set(key, { at: Date.now(), data })
  return data
}

/** 取当前赛季信息（ID + 名称）：按服务端时间落在哪个赛季区间判断 */
async function currentSeason () {
  const key = 'seasonInfo:current'
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < REPORT_TOKEN_TTL) return hit.data
  try {
    const res = await fetch(`${GOD_BASE}/v1/app/gameData/game-season-time/getByAppKey`, {
      method: 'POST', headers: glHeaders(),
      body: JSON.stringify({ appKey: 'u5' })
    })
    const json = JSON.parse(await res.text())
    const list = json.result || []
    const now = Date.now()
    const cur = list.find(s => now >= s.startTime && now <= s.endTime) || list[0]
    const data = { id: String(cur?.seasonId || ''), name: cur?.seasonName || '' }
    if (data.id) cache.set(key, { at: Date.now(), data })
    return data
  } catch {
    return { id: '', name: '' }
  }
}

async function currentSeasonId () {
  return (await currentSeason()).id
}

function fill (value, ctx) {
  if (typeof value !== 'string') return value
  return value.replace(/\{(\w+)\}/g, (w, k) => (ctx[k] === undefined || ctx[k] === null ? w : String(ctx[k])))
}

async function callTemplate (name, binding, ctx) {
  const file = path.join(REQUEST_DIR, `${name}.yaml`)
  const example = path.join(REQUEST_DIR, `${name}.example.yaml`)
  const tpl = fs.existsSync(file) ? readYamlFile(file, null) : readYamlFile(example, null)
  if (!tpl || !tpl.url) return null
  const params = {}
  for (const [k, v] of Object.entries(tpl.params || {})) params[k] = fill(v, ctx)
  const url = fill(tpl.url, ctx) + '?' + new URLSearchParams(params).toString()
  const headers = {}
  for (const [k, v] of Object.entries(tpl.headers || {})) headers[k] = fill(v, ctx)
  const res = await fetch(url, { method: tpl.method || 'GET', headers })
  const text = await res.text()
  try { return JSON.parse(text) } catch { throw new Error(`接口 ${name} 非 JSON: ${text.slice(0, 160)}`) }
}

/**
 * 查战绩数据（角色详情 / 好友 / 周报）。
 * @param {string} name role | friend | week
 * @param {object} binding 含 roleId
 */
export async function call (name, binding, opts = {}) {
  const c = cfg()
  const ttl = Number(c.cacheMinutes || 10) * 60 * 1000
  const key = `${name}:${binding._owner || 'global'}:${binding.roleId}`
  if (!opts.noCache && ttl > 0) {
    const hit = cache.get(key)
    if (hit && Date.now() - hit.at < ttl) return hit.data
  }

  const rep = await getReportToken(binding, 'weekly')
  const seasonId = cfg().seasonId || await currentSeasonId()
  const ctx = {
    token: rep.token,
    dts: rep.dts,
    game: binding.appKey || c.gameId || 'u5',
    server: c.server || '1',
    role_id: binding.roleId,
    season_id: seasonId,
    now: Date.now(),
    nonce: crypto.randomUUID()
  }

  // 优先用自定义模板覆盖；没有模板则走内置真实接口
  const custom = await callTemplate(name, binding, ctx)
  let data
  if (custom) {
    data = custom
  } else {
    const endpoints = { role: 'u5/battle/role/detail', friend: 'u5/battle/friend/detail', week: 'u5/week/report' }
    const ep = endpoints[name]
    if (!ep) throw new Error(`未知接口 ${name}`)
    const url = `${BIGDATA_BASE}/${ep}?${new URLSearchParams({
      dts: ctx.dts, server: ctx.server, role_id: ctx.role_id, token: ctx.token,
      game: ctx.game, season_id: ctx.season_id
    }).toString()}`
    const res = await fetch(url, {
      headers: { 'user-agent': ctx['user-agent'] || 'Mozilla/5.0', origin: 'https://ds.163.com', referer: 'https://ds.163.com/' }
    })
    const text = await res.text()
    if (!res.ok) throw new Error(`${name} HTTP ${res.status}: ${text.slice(0, 160)}`)
    try { data = JSON.parse(text) } catch { throw new Error(`${name} 非 JSON: ${text.slice(0, 160)}`) }
  }
  if (ttl > 0) cache.set(key, { at: Date.now(), data })
  return data
}

export default { call, currentSeason }
