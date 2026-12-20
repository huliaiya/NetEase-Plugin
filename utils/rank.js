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

export default { byLevel, byScore, friendRank }
