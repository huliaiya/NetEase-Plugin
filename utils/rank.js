import fs from 'node:fs'
import path from 'node:path'
import { PluginPath } from '#components'

const CFG = path.join(PluginPath, 'config', 'gok', 'combat_config.json')
const ICON_MAP = path.join(PluginPath, 'config', 'gok', 'icon_map.json')

let cfgCache = null
let iconCache = null

function load () {
  if (cfgCache) return
  try {
    cfgCache = JSON.parse(fs.readFileSync(CFG, 'utf8'))
    iconCache = JSON.parse(fs.readFileSync(ICON_MAP, 'utf8'))
  } catch {
    cfgCache = { levelInfoMap: {}, highestRankList: [] }
    iconCache = {}
  }
}

/** 本地图标相对路径（模板里拼 _res_path） */
function iconPath (url) {
  if (!url || !iconCache) return ''
  const name = iconCache[url]
  return name ? `gok/levels/${name}` : ''
}

/** 按 pvp_level（段位等级 0-27）取段位名 + 图标 */
export function byLevel (level) {
  load()
  const item = cfgCache.levelInfoMap?.[String(level)]
  if (!item) return { name: '', icon: '' }
  return { name: item.name, icon: iconPath(item.icon) }
}

/** 按巅峰分数取段位名 + 图标（最高段位） */
export function byScore (score) {
  load()
  const s = Number(score)
  if (Number.isNaN(s)) return { name: '', icon: '' }
  const hit = (cfgCache.highestRankList || []).find(r => s >= r.range[0] && s <= r.range[1])
  if (!hit) return { name: '', icon: '' }
  return { name: hit.name, icon: iconPath(hit.icon) }
}

/** 好友榜综合：pvp_level>=28 才用分数判巅峰段，否则用等级段位 */
export function friendRank (fr) {
  const lv = Number(fr?.pvp_level)
  const score = fr?.pvp_level_score
  if (lv >= 28 && score != null && score !== '') {
    const hi = byScore(score)
    return { name: hi.name || lv.name, icon: hi.icon || lv.icon, score: Number(score) }
  }
  const low = byLevel(lv)
  return { name: low.name, icon: low.icon, score: (score != null && score !== '') ? Number(score) : null }
}


/** 赛季最高段位：官方逻辑（<28 查 levelInfoMap；>=28 按分数查 highestRankList，>=2500 为凤凰蛋） */
export function seasonRank (level, score) {
  load()
  const lv = Number(level)
  if (!Number.isFinite(lv)) return { name: '', shortName: '', icon: '', isPhoenix: false, score: null }
  if (lv < 28) {
    const it = cfgCache.levelInfoMap?.[String(lv)]
    if (!it) return { name: '', shortName: '', icon: '', isPhoenix: false, score: null }
    return { name: it.name, shortName: it.name.split('蛋').pop(), icon: iconPath(it.icon), isPhoenix: false, score: null }
  }
  const sc = Number(score)
  const hit = (cfgCache.highestRankList || []).find(r => sc >= r.range[0] && sc <= r.range[1])
  if (!hit) return { name: '', shortName: '', icon: '', isPhoenix: false, score: Number.isFinite(sc) ? sc : null }
  const isPhoenix = sc >= 2500
  return {
    name: hit.name,
    shortName: isPhoenix ? hit.name : hit.name.split('蛋').pop(),
    icon: iconPath(hit.icon),
    isPhoenix,
    score: Number.isFinite(sc) ? sc : null
  }
}

export default { byLevel, byScore, friendRank, seasonRank }
