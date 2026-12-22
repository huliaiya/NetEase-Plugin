import fs from 'node:fs'
import path from 'node:path'
import { PluginData } from '#components'
import { readYamlFile, writeYamlFile, ensureFile } from './yamlUtils.js'

const BIND_FILE = path.join(PluginData, 'Bindings.yaml')

// 绑定表结构：
// { [QQ号]: { list: [ { roleId, uid, nickname, avatar, game, appKey, server } ], current: 0, creds: {...} } }

let cache = { stamp: '', data: null }

function all () {
  ensureFile(BIND_FILE, {})
  let stamp = ''
  try { stamp = String(fs.statSync(BIND_FILE).mtimeMs) } catch {}
  if (cache.data && cache.stamp === stamp) return cache.data
  const data = readYamlFile(BIND_FILE, {}) || {}
  cache = { stamp, data }
  return data
}

function save (data) {
  writeYamlFile(BIND_FILE, data)
  cache = { stamp: '', data: null }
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

export function addBindings (qq, bindings) {
  const data = all()
  const key = String(qq)
  if (!data[key]) data[key] = { list: [], current: 0 }
  const list = data[key].list
  for (const binding of (bindings || [])) {
    const exist = list.findIndex(b => String(b.roleId) === String(binding.roleId) && String(b.uid) === String(binding.uid))
    if (exist >= 0) list[exist] = { ...list[exist], ...binding }
    else list.push(binding)
    data[key].current = list.length - 1
    const gk = bindingGameKey(list[data[key].current])
    if (gk) {
      data[key].currents = data[key].currents || {}
      data[key].currents[gk] = data[key].current
    }
  }
  save(data)
  return list.length
}

export function addBinding (qq, binding) {
  return addBindings(qq, [binding])
}

/** 任意用户下某游戏的绑定（无 QQ 上下文时用，如自动签到） */
export function anyBindingForGame (appKey) {
  const data = all()
  const key = String(appKey).toLowerCase()
  for (const qq of Object.keys(data)) {
    const list = data[qq]?.list || []
    const i = list.findIndex(b => bindingGameKey(b) === key)
    if (i >= 0) return { ...list[i], _owner: qq, _creds: data[qq]?.creds || null }
  }
  return null
}

/** 所有用户下某游戏的全部绑定（无 QQ 上下文时用，如自动签到按角色领福利） */
export function allBindingsForGame (appKey) {
  const data = all()
  const key = String(appKey).toLowerCase()
  const out = []
  for (const qq of Object.keys(data)) {
    const list = data[qq]?.list || []
    list.forEach(b => {
      if (bindingGameKey(b) === key) out.push({ ...b, _owner: qq, _creds: data[qq]?.creds || null })
    })
  }
  return out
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

/** 锅巴账号管理：列出绑定表里的所有账号（QQ → 角色列表与凭据） */
export function listAccounts () {
  const data = all()
  return Object.keys(data).map(qq => ({ qq, ...data[qq] }))
}

/** 锅巴账号管理：按编辑后的行更新绑定表。
 *  rows 每行 { orig: 原归属人 QQ, owner: 新归属人 QQ }；
 *  行缺失 = 删除该账号；owner 变化 = 凭据和角色转给新 QQ（目标已有账号时合并角色）。
 */
export function applyAccountEdits (rows) {
  const data = all()
  const list = (Array.isArray(rows) ? rows : [])
    .map(r => ({ orig: String(r?.orig ?? '').trim(), owner: String(r?.owner ?? '').trim() }))
    .filter(r => r.orig && data[r.orig])
  const kept = new Set(list.map(r => r.orig))
  const next = {}
  for (const qq of Object.keys(data)) if (kept.has(qq)) next[qq] = data[qq]
  for (const { orig, owner } of list) {
    if (!owner || owner === orig || !next[orig]) continue
    const src = next[orig]
    const target = next[owner]
    if (target) {
      target.list = target.list || []
      for (const b of src.list || []) {
        if (!target.list.some(x => String(x.roleId) === String(b.roleId) && String(x.uid || '') === String(b.uid || ''))) target.list.push(b)
      }
      if (!target.creds && src.creds) target.creds = src.creds
    } else {
      next[owner] = src
    }
    delete next[orig]
  }
  save(next)
  return next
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

export default { listBindings, getBinding, currentIndexOf, bindingGameKey, anyBindingForGame, allBindingsForGame, listAccounts, applyAccountEdits, addBinding, addBindings, switchBinding, setCreds, getCreds, setPendingNotice, takePendingNotice, removeBinding, clearUser }
