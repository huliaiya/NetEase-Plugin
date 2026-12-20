import fs from 'node:fs'
import path from 'node:path'
import { readYamlFile, writeYamlFile, ensureFile } from '../utils/yamlUtils.js'
import { PluginPath } from './Path.js'

const defaultDir = path.join(PluginPath, 'config', 'default_config')
const userDir = path.join(PluginPath, 'config', 'config')

function merge (defaults, user) {
  if (Array.isArray(user)) return user.slice()
  if (user && typeof user === 'object') {
    const out = { ...(defaults && typeof defaults === 'object' ? defaults : {}) }
    for (const [key, value] of Object.entries(user)) {
      out[key] = merge(out[key], value)
    }
    return out
  }
  return user === undefined ? defaults : user
}

class Config {
  constructor () {
    this._cache = new Map()
  }

  load (name) {
    const defFile = path.join(defaultDir, `${name}.yaml`)
    const userFile = path.join(userDir, `${name}.yaml`)
    ensureFile(userFile, {})
    let stamp = ''
    try { stamp = `${fs.statSync(defFile).mtimeMs}:${fs.statSync(userFile).mtimeMs}` } catch {}
    const hit = this._cache.get(name)
    if (hit && hit.stamp === stamp) return hit.data
    const def = readYamlFile(defFile, {})
    const user = readYamlFile(userFile, {})
    const data = merge(def, user)
    this._cache.set(name, { stamp, data })
    return data
  }

  get (name, key, fallback) {
    const cfg = this.load(name)
    if (!key) return cfg
    return key.split('.').reduce((obj, part) => (obj == null ? undefined : obj[part]), cfg) ?? fallback
  }

  modify (name, key, value) {
    const userFile = path.join(userDir, `${name}.yaml`)
    const user = readYamlFile(userFile, {})
    const parts = key.split('.')
    let node = user
    for (const part of parts.slice(0, -1)) {
      if (!node[part] || typeof node[part] !== 'object') node[part] = {}
      node = node[part]
    }
    node[parts.at(-1)] = value
    writeYamlFile(userFile, user)
    this._cache.delete(name)
  }
}

export default new Config()
