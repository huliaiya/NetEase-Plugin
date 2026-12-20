import fs from 'node:fs'
import path from 'node:path'
import { PluginData } from '#components'
import { readYamlFile, writeYamlFile, ensureFile } from './yamlUtils.js'

const BIND_FILE = path.join(PluginData, 'Bindings.yaml')

// 绑定表结构：
// { [QQ号]: { list: [ { roleId, uid, nickname, avatar, game, appKey, server } ], current: 0, creds: {...} } }

function all () {
  ensureFile(BIND_FILE, {})
  return readYamlFile(BIND_FILE, {})
}

function save (data) {
  writeYamlFile(BIND_FILE, data)
}

export function listBindings (qq) {
  const entry = all()[String(qq)]
  return entry?.list || []
}

export function getBinding (qq, index) {
  const entry = all()[String(qq)]
  const list = entry?.list || []
  const i = Number.isInteger(index) ? index : (entry?.current ?? 0)
  const b = list[i]
  if (!b) return null
  // 带上 owner 与本人凭据供 api 层按用户隔离使用
  return { ...b, _owner: String(qq), _creds: entry?.creds || null }
}

export function currentIndex (qq) {
  return all()[String(qq)]?.current ?? 0
}

/** 角色所属游戏的键（appKey），老数据没 appKey 时从 game 名推 */
export function bindingGameKey (b) {
  const k = String(b?.appKey || '').toLowerCase()
  if (k) return k
  const g = String(b?.game || '')
  if (g.includes('蛋仔')) return 'u5'
  if (g.includes('光')) return 'ma75'
  return ''
}

/** 某游戏当前选中的角色序号（每个游戏各自一个） */
export function currentIndexOf (qq, appKey) {
  const entry = all()[String(qq)]
  const list = entry?.list || []
  const key = String(appKey).toLowerCase()
  const saved = entry?.currents?.[key]
  if (Number.isInteger(saved) && list[saved] && bindingGameKey(list[saved]) === key) return saved
  const idx = list.findIndex(b => bindingGameKey(b) === key)
  if (idx >= 0) return idx
  return entry?.current ?? 0
}

export function addBinding (qq, binding) {
  const data = all()
  const key = String(qq)
  if (!data[key]) data[key] = { list: [], current: 0 }
  const list = data[key].list
  const exist = list.findIndex(b => String(b.roleId) === String(binding.roleId) && String(b.uid) === String(binding.uid))
  if (exist >= 0) list[exist] = { ...list[exist], ...binding }
  else list.push(binding)
  data[key].current = list.length - 1
  const gk = bindingGameKey(list[data[key].current])
  if (gk) {
    data[key].currents = data[key].currents || {}
    data[key].currents[gk] = data[key].current
  }
  save(data)
  return list.length
}

export function switchBinding (qq, index) {
  const data = all()
  const key = String(qq)
  const list = data[key]?.list || []
  if (index < 0 || index >= list.length) return null
  data[key].current = index
  const gk = bindingGameKey(list[index])
  if (gk) {
    data[key].currents = data[key].currents || {}
    data[key].currents[gk] = index
  }
  save(data)
  return list[index]
}

/** 保存某用户的登录凭据（按 QQ 隔离，各用各的 token） */
export function setCreds (qq, creds) {
  const data = all()
  const key = String(qq)
  if (!data[key]) data[key] = { list: [], current: 0 }
  data[key].creds = creds
  save(data)
}

export function getCreds (qq) {
  return all()[String(qq)]?.creds || null
}

/** 待补推的通知（异步登录成功后官方机器人被动回复窗口可能已过，等用户下次发消息时补推） */
export function setPendingNotice (qq, text) {
  const data = all()
  const key = String(qq)
  if (!data[key]) data[key] = { list: [], current: 0 }
  data[key].pendingNotice = text
  save(data)
}

export function takePendingNotice (qq) {
  const data = all()
  const key = String(qq)
  const text = data[key]?.pendingNotice
  if (text) { delete data[key].pendingNotice; save(data) }
  return text || null
}

/** 按游戏 appKey / 名称找绑定角色，找不到回落当前角色 */
export function findByGame (qq, appKey) {
  const entry = all()[String(qq)]
  const list = entry?.list || []
  const match = b => String(b.appKey || '').toLowerCase() === String(appKey).toLowerCase() ||
    String(b.game || '').includes('蛋仔')
  const cur = list[entry?.current ?? 0]
  const hit = (cur && match(cur)) ? cur : list.find(match)
  if (hit) return { ...hit, _owner: String(qq), _creds: entry?.creds || null }
  return getBinding(qq)
}

/** 彻底退出登录：清掉该用户的凭据、绑定角色与待补推通知 */
export function clearUser (qq) {
  const data = all()
  const key = String(qq)
  if (!data[key]) return false
  delete data[key]
  save(data)
  return true
}

export function removeBinding (qq, index) {
  const data = all()
  const key = String(qq)
  const list = data[key]?.list || []
  if (index < 0 || index >= list.length) return false
  list.splice(index, 1)
  if (data[key]) {
    data[key].current = 0
    const cur = data[key].currents || {}
    for (const gk of Object.keys(cur)) {
      const i = cur[gk]
      if (!list[i] || bindingGameKey(list[i]) !== gk) {
        const ni = list.findIndex(b => bindingGameKey(b) === gk)
        if (ni >= 0) cur[gk] = ni
        else delete cur[gk]
      }
    }
    data[key].currents = cur
  }
  save(data)
  return true
}

export default { listBindings, getBinding, findByGame, currentIndex, currentIndexOf, bindingGameKey, addBinding, switchBinding, setCreds, getCreds, setPendingNotice, takePendingNotice, removeBinding, clearUser }
