import Config from '#components/Config.js'
import { appPost, signerSession } from './appApi.js'

const GOD = 'https://god.gameyw.netease.com'
const GODACT = 'https://god-act.gameyw.netease.com'
const ACT_ID = '61b6ec878cb1e54f4d9379f0'
const PAGE_ID = '61b6ecaf58d6d517c1fafcc0'
const UA = 'Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile Safari/537.36'

const skyTokens = new Map()
const SKY_TOKEN_TTL = 30 * 60 * 1000

/** 王国日记 token 按角色发放：用签名服务按 roleId 调 getToken，失败回落配置里的 skyToken */
async function getSkyToken (binding, force) {
  const key = String(binding.roleId)
  if (!force) {
    const hit = skyTokens.get(key)
    if (hit && Date.now() - hit.at < SKY_TOKEN_TTL) return hit.token
  }
  try {
    const j = await appPost(`${GOD}/v1/app/gameData/ma75/getToken`, { roleId: key, server: String(binding.server || '8000') })
    if (j?.code === 200 && typeof j.result === 'string' && j.result) {
      skyTokens.set(key, { token: j.result, at: Date.now() })
      return j.result
    }
  } catch (err) {
    globalThis.logger?.warn?.(`[光遇王国日记] getToken 失败：${err?.message || err}`)
  }
  return String(Config.get('config', 'skyToken', '') || '')
}

async function postJson (url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': UA, origin: 'https://act.ds.163.com', referer: 'https://act.ds.163.com/' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  })
  return res.json()
}

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

let wingCfgCache = null
async function getWingConfig () {
  if (wingCfgCache && Date.now() - wingCfgCache.at < 24 * 3600 * 1000) return wingCfgCache.list
  const res = await fetch('https://s.166.net/config/ds_yy_02/ma75_wing_wings.json', { signal: AbortSignal.timeout(15000) })
  const list = await res.json()
  wingCfgCache = { at: Date.now(), list: Array.isArray(list) ? list : [] }
  return wingCfgCache.list
}

function pickItem (list, name) {
  return (list || []).find(it => it.name === name) || null
}

function parseExt (it) {
  try { return typeof it.ext === 'string' ? JSON.parse(it.ext) : (it.ext || {}) } catch { return {} }
}

/** 光·遇「我的王国日记」数据：账号概况 + 累计成就 + 季节点亮图纹 + 旅人勋章 */
export async function fetchSkyDiary (binding, creds) {
  const token = await getSkyToken(binding)
  if (!token) throw new Error('还没有光·遇王国日记的 token，请在锅巴的「光·遇王国日记 token」里填写（抓包 getToken 返回值）。')

  // 1. 王国日记页面配置（公开）：勋章列表 / 星期配置 / 当前季节
  const cfgRes = await postJson(`${GODACT}/v1/act/pageConf/commonAppConfig`, { id: PAGE_ID })
  const items = cfgRes?.result?.itemList || []
  const medalItem = pickItem(items, '勋章列表')
  const weekItem = pickItem(items, '星期配置')
  const seasonItem = pickItem(items, '当前季节')
  const seasonCode = seasonItem?.content || ''
  const medals = (medalItem?.itemList || []).map(m => ({ ...m, ext: parseExt(m) }))

  // 2. 账号概况（王国日记 token）
  let achRes = await postJson(`${GOD}/v1/app/gameData/ma75/KingdomDiary/getRoleAchievement`, { token })
  if (achRes?.code === 900) {
    const fresh = await getSkyToken(binding, true)
    if (fresh && fresh !== token) achRes = await postJson(`${GOD}/v1/app/gameData/ma75/KingdomDiary/getRoleAchievement`, { token: fresh })
  }
  if (achRes?.code === 900) throw new Error('王国日记 token 已过期，请重新抓包 getToken 并更新配置。')
  if (achRes?.code !== 200 || !achRes.result) throw new Error(`王国日记接口返回 code=${achRes?.code} ${achRes?.errmsg || ''}`)
  const w = achRes.result

  // 3. 已点亮的勋章（content 列表）
  let got = []
  try {
    const sess = await signerSession()
    const uid = sess?.uid || creds?.glUid || ''
    const mres = await postJson(`${GODACT}/v1/act/module/task/game/getMyMedals`, { actId: ACT_ID, uid })
    if (Array.isArray(mres?.result)) got = mres.result
  } catch {}
  const gotSet = new Set(got)

  // 4. 献祭重生 / 光翼（App 签名接口，走签名服务；拿不到时回落 0）
  let totalReborn = 0
  let foreverWings = 0
  let commonWings = 0
  try {
    const e = await appPost(`${GOD}/v1/app/gameData/ma75/eden/getEdenIndexData`, { roleId: String(binding.roleId), server: String(binding.server || '8000') })
    if (e?.code === 200) totalReborn = Number(e.result?.totalReborn) || 0
  } catch {}
  try {
    const wb = await appPost(`${GOD}/v1/app/gameData/queryRoleWingBuff`, { roleId: String(binding.roleId), server: String(binding.server || '8000') })
    if (wb?.code === 200) {
      const arr = typeof wb.result === 'string' ? JSON.parse(wb.result || '{}') : (wb.result || {})
      const buffs = Array.isArray(arr.wing_buffs) ? arr.wing_buffs : []
      const got = new Set(buffs.filter(b => b.collected).map(b => b.name))
      const wings = await getWingConfig()
      for (const w of wings) {
        if (!got.has(w['光翼名字'])) continue
        if (/永久/.test(w['一级标签'] || '')) foreverWings++
        else commonWings++
      }
    }
  } catch {}

  // 5. 星期配置（今天的地点 / 天气 / 背景）
  const now = new Date(Date.now() + 8 * 3600 * 1000) // 东八区
  const weekName = WEEK[now.getUTCDay()]
  const weekConf = (weekItem?.itemList || []).find(x => x.name === weekName) || {}
  const wk = weekConf.itemList || []
  const location = pickItem(wk, '地点')?.content || ''
  const weather = pickItem(wk, '天气')
  const bg = pickItem(wk, '背景图')

  const dateText = `${now.getUTCMonth() + 1}月${now.getUTCDate()}日 ${weekName}`

  const achievements = medals.filter(m => m.ext.medalType === 'TRAVELER_ACHIEVEMENT')
    .map(m => ({ name: m.name, icon: m.icon, got: gotSet.has(m.content) }))
  const seasonMedals = medals.filter(m => m.ext.medalType === 'TRAVELER_SEASON')
    .map(m => ({ name: m.name, icon: m.icon, got: gotSet.has(m.content) }))
  const seasonPicRaw = medals.filter(m => m.ext.medalType === 'SEASON_PICTURE' && m.ext.season === seasonCode)
  const seasonPics = seasonPicRaw.map(m => ({ name: m.name, icon: m.icon, got: gotSet.has(m.content) }))
  const seasonName = seasonPicRaw[0]?.ext?.seasonName || ''

  return {
    header: {
      dateText, weekName, location, weather: weather?.content || '', weatherIcon: weather?.icon || '',
      nick: w.godNick || binding.nickname || '', days: w.registeredDays ?? 0,
      avatar: w.godAvatar || '', bgImg: bg?.icon || '', bgColor: ''
    },
    achieve: {
      totalLogin: w.totalLogin ?? 0,
      totalSeasonFinished: w.totalSeasonFinished ?? 0,
      totalAddFriend: w.totalAddFriend ?? 0,
      totalReborn, foreverWings, commonWings
    },
    seasonName,
    seasonPics: seasonPics.filter(p => p.got),
    achievements,
    seasonMedals
  }
}
