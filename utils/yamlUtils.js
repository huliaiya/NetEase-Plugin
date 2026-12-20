import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'

export function readYamlFile (file, fallback = {}) {
  try {
    const text = fs.readFileSync(file, 'utf8')
    const data = YAML.parse(text)
    return data && typeof data === 'object' ? data : fallback
  } catch {
    return fallback
  }
}

export function writeYamlFile (file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, YAML.stringify(data, { lineWidth: 0 }), 'utf8')
  fs.renameSync(tmp, file)
}

export function ensureFile (file, initial) {
  if (!fs.existsSync(file)) writeYamlFile(file, initial)
}
