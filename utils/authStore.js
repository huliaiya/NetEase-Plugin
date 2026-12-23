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

function sameRole (a, b) {
  const ra = String(a?.roleId ?? '')
  if (!ra || ra !== String(b?.roleId ?? '')) return false
  const ka = bindingGameKey(a)
  const kb = bindingGameKey(b)
  return !ka || !kb ? true : ka === kb
}

function bindingTime (entry, b) {
  return Number(b?.addedAt) || Number(entry?.creds?.loginAt) || 0
}

function refreshIndexes (entry) {
  const list = entry?.list || []
  if (!list.length) {
    entry.current = 0
    entry.currents = {}
    return
  }
  if (!Number.isInteger(entry.current) || entry.current < 0 || entry.current >= list.length) entry.current = 0
  const cur = entry.currents || {}
  for (const gk of Object.keys(cur)) {
    const i = cur[gk]
    if (Number.isInteger(i) && list[i] && bindingGameKey(list[i]) === gk) continue
    const ni = list.findIndex(b => bindingGameKey(b) === gk)
    if (ni >= 0) cur[gk] = ni
    else delete cur[gk]
  }
  entry.currents = cur
}

function dropRoleFromEntry (entry, pred) {
  const list = entry?.list || []
  if (!list.length) return 0
  const cur = entry.currents || {}
  const selected = {}
  for (const gk of Object.keys(cur)) selected[gk] = list[cur[gk]]
  const kept = list.filter(b => !pred(b))
  if (kept.length === list.length) return 0
  entry.list = kept
  for (const gk of Object.keys(cur)) {
    let i = kept.indexOf(selected[gk])
    if (i < 0) i = kept.findIndex(b => bindingGameKey(b) === gk)
    if (i >= 0) cur[gk] = i
    else delete cur[gk]
  }
  entry.currents = cur
  refreshIndexes(entry)
  return list.length - kept.length
}

export function addBindings (qq, bindings) {
  const data = all()
  const key = String(qq)
  if (!data[key]) data[key] = { list: [], current: 0 }
  const entry = data[key]
  entry.list = entry.list || []
  for (const raw of (bindings || [])) {
    const binding = { ...raw, addedAt: Number(raw?.addedAt) || Date.now() }
    // 同一游戏角色只归最后一次登录的账号：从其他用户名下摘掉旧绑定，列表空了连凭据一起清掉（需重新扫码）
    for (const other of Object.keys(data)) {
      if (other === key) continue
      const o = data[other]
      if (!o || !Array.isArray(o.list)) continue
      const removed = dropRoleFromEntry(o, b => sameRole(b, binding))
      if (removed && o.list.length === 0) delete data[other]
    }
    dropRoleFromEntry(entry, b => sameRole(b, binding))
    const idx = entry.list.length
    entry.list.push(binding)
    entry.current = idx
    const gk = bindingGameKey(binding)
    if (gk) {
      entry.currents = entry.currents || {}
      entry.currents[gk] = idx
    }
  }
  save(data)
  return entry.list.length
}

/** 清理历史重复绑定：同一游戏角色跨用户只保留最近登录的那个，空用户连凭据一起移除 */
export function dedupeBindings () {
  const data = all()
  const best = new Map()
  for (const qq of Object.keys(data)) {
    const entry = data[qq]
    for (const b of (entry?.list || [])) {
      const rk = `${bindingGameKey(b)}|${String(b?.roleId ?? '')}`
      if (!String(b?.roleId ?? '')) continue
      const time = bindingTime(entry, b)
      const prev = best.get(rk)
      if (!prev || time >= prev.time) best.set(rk, { qq, time })
    }
  }
  for (const qq of Object.keys(data)) {
    const entry = data[qq]
    if (!entry || !Array.isArray(entry.list)) continue
    dropRoleFromEntry(entry, b => {
      const rk = `${bindingGameKey(b)}|${String(b?.roleId ?? '')}`
      const win = best.get(rk)
      return win && win.qq !== qq
    })
    if (entry.list.length === 0) delete data[qq]
  }
  save(data)
  return Object.keys(data).length
}

export function addBinding (qq, binding) {
  return addBindings(qq, [binding])
}

/** 任意用户下某游戏的绑定（无 QQ 上下文时用，如自动签到） */
export function anyBindingForGame (appKey) {
  return allBindingsForGame(appKey)[0] || null
}

/** 所有用户下某游戏的全部绑定（无 QQ 上下文时用，如自动签到按角色领福利） */
export function allBindingsForGame (appKey) {
  const data = all()
  const key = String(appKey).toLowerCase()
  const picked = new Map()
  for (const qq of Object.keys(data)) {
    const entry = data[qq]
    for (const b of (entry?.list || [])) {
      if (bindingGameKey(b) !== key) continue
      const item = { ...b, _owner: qq, _creds: entry?.creds || null }
      const rk = String(b?.roleId ?? '')
      if (!rk) {
        picked.set(`${rk}|${qq}|${picked.size}`, { item, time: -1 })
        continue
      }
      const time = bindingTime(entry, b)
      const prev = picked.get(rk)
      if (!prev || time >= prev.time) picked.set(rk, { item, time })
    }
  }
  return Array.from(picked.values()).map(x => x.item)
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

export default { listBindings, getBinding, currentIndexOf, bindingGameKey, anyBindingForGame, allBindingsForGame, listAccounts, applyAccountEdits, addBinding, addBindings, dedupeBindings, switchBinding, setCreds, getCreds, setPendingNotice, takePendingNotice, removeBinding, clearUser }
