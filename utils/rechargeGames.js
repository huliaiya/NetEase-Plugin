import fs from 'node:fs'
import path from 'node:path'
import { PluginPath } from '#components'

let list = null

export function rechargeGames () {
  if (!list) {
    try {
      list = JSON.parse(fs.readFileSync(path.join(PluginPath, 'config', 'gok', 'recharge_games.json'), 'utf8'))
    } catch {
      list = []
    }
  }
  return list
}

const norm = s => String(s || '').toLowerCase().replace(/[\s·.:：!\-_]/g, '')

/** 按 appKey 或游戏名（模糊）找充值活动页 */
export function findRechargeGame (key) {
  const k = norm(key)
  if (!k) return null
  const games = rechargeGames()
  return games.find(g => norm(g.appKey) === k || norm(g.name) === k) ||
    games.find(g => norm(g.name).includes(k) || k.includes(norm(g.name))) ||
    null
}

export function rechargeListText () {
  return rechargeGames().map(g => g.name).join('、')
}
