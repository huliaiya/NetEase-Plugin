import fs from 'node:fs'
import path from 'node:path'
import { PluginData } from '#components'
import { readYamlFile, writeYamlFile, ensureFile } from './yamlUtils.js'

const BIND_FILE = path.join(PluginData, 'Bindings.yaml')

// 绑定表结构：
// { [QQ号]: { list: [ { roleId, uid, nickname, avatar } ], current: 0 } }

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
  const list = listBindings(qq)
  const i = Number.isInteger(index) ? index : (all()[String(qq)]?.current ?? 0)
  return list[i] || null
}

export function currentIndex (qq) {
  return all()[String(qq)]?.current ?? 0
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
  save(data)
  return list.length
}

export function switchBinding (qq, index) {
  const data = all()
  const key = String(qq)
  const list = data[key]?.list || []
  if (index < 0 || index >= list.length) return null
  data[key].current = index
  save(data)
  return list[index]
}

export function removeBinding (qq, index) {
  const data = all()
  const key = String(qq)
  const list = data[key]?.list || []
  if (index < 0 || index >= list.length) return false
  list.splice(index, 1)
  if (data[key]) data[key].current = 0
  save(data)
  return true
}

export default { listBindings, getBinding, currentIndex, addBinding, switchBinding, removeBinding }
