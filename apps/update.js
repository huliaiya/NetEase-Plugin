import { PluginName, PluginPath, PluginData } from '#components'
import { exec } from 'node:child_process'
import { promisify } from 'node:util'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const execP = promisify(exec)
const REPO = 'huliaiya/NetEase-Plugin'
const BRANCH = 'main'
const API = `https://api.github.com/repos/${REPO}`
const ZIP_BRANCH_URL = `https://codeload.github.com/${REPO}/zip/refs/heads/${BRANCH}`
const STATE_FILE = path.join(PluginData, 'update_state.json')

async function fetchOk (url, ms) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(ms),
    headers: { 'user-agent': 'NetEase-Plugin-Updater', accept: 'application/vnd.github+json' }
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res
}

/** 最新提交信息；拿不到也不影响更新，只用于固定 zip 到具体提交（避免 codeload 缓存旧包）和显示版本 */
async function latestCommit () {
  try {
    const j = await (await fetchOk(`${API}/commits/${BRANCH}`, 12000)).json()
    if (!j?.sha) return null
    return { sha: j.sha, message: String(j.commit?.message || '').split('\n')[0] }
  } catch {
    return null
  }
}

/** 下载 zip：优先按 commit sha 拉（codeload 不会缓存旧内容），失败回退 main 分支并重试 */
async function downloadZip (sha) {
  const urls = []
  if (sha) urls.push(`https://codeload.github.com/${REPO}/zip/${sha}`)
  urls.push(ZIP_BRANCH_URL)
  let lastErr = null
  for (const url of urls) {
    for (let i = 0; i < 2; i++) {
      try {
        const res = await fetchOk(url, 60000)
        const buf = Buffer.from(await res.arrayBuffer())
        if (buf.length < 10000 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error(`下载文件异常（${buf.length}B）`)
        return buf
      } catch (err) {
        lastErr = err
      }
    }
  }
  throw lastErr || new Error('下载失败')
}

/** 把新版本文件替换进插件目录：先全部复制到 .goknew 暂存，再 rename 原子替换，失败回滚 */
function applyTree (src) {
  const items = []
  for (const name of fs.readdirSync(src)) {
    if (name === 'data' || name === 'config') continue
    items.push({ from: path.join(src, name), to: path.join(PluginPath, name) })
  }
  const cfgSrc = path.join(src, 'config')
  if (fs.existsSync(cfgSrc)) {
    for (const name of fs.readdirSync(cfgSrc)) {
      if (name === 'config') continue
      items.push({ from: path.join(cfgSrc, name), to: path.join(PluginPath, 'config', name) })
    }
  }
  let count = 0
  const copyRec = (from, to) => {
    fs.mkdirSync(to, { recursive: true })
    for (const name of fs.readdirSync(from)) {
      const sf = path.join(from, name)
      const df = path.join(to, name)
      if (fs.statSync(sf).isDirectory()) copyRec(sf, df)
      else { fs.copyFileSync(sf, df); count++ }
    }
  }
  const staged = items.map(it => ({ ...it, tmpNew: it.to + '.goknew', tmpOld: it.to + '.gokold' }))
  try {
    for (const s of staged) {
      fs.rmSync(s.tmpNew, { recursive: true, force: true })
      if (fs.statSync(s.from).isDirectory()) copyRec(s.from, s.tmpNew)
      else { fs.copyFileSync(s.from, s.tmpNew); count++ }
    }
  } catch (err) {
    for (const s of staged) { try { fs.rmSync(s.tmpNew, { recursive: true, force: true }) } catch {} }
    throw err
  }
  const swapped = []
  try {
    for (const s of staged) {
      fs.rmSync(s.tmpOld, { recursive: true, force: true })
      if (fs.existsSync(s.to)) fs.renameSync(s.to, s.tmpOld)
      fs.renameSync(s.tmpNew, s.to)
      swapped.push(s)
    }
  } catch (err) {
    for (const s of swapped.reverse()) {
      try {
        fs.rmSync(s.to, { recursive: true, force: true })
        if (fs.existsSync(s.tmpOld)) fs.renameSync(s.tmpOld, s.to)
      } catch {}
    }
    for (const s of staged) { try { fs.rmSync(s.tmpNew, { recursive: true, force: true }) } catch {} }
    throw err
  }
  for (const s of staged) { try { fs.rmSync(s.tmpOld, { recursive: true, force: true }) } catch {} }
  return count
}

function writeState (state) {
  try {
    fs.mkdirSync(PluginData, { recursive: true })
    fs.writeFileSync(STATE_FILE, JSON.stringify(state))
  } catch {}
}

function readState () {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) || {}
  } catch {
    return {}
  }
}

/** 用 codeload 下载 zip 覆盖更新（github.com 不通时走 codeload，服务器通常可达） */
async function updateFromZip () {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gokup-'))
  const zip = path.join(tmp, 'latest.zip')
  const unzipDir = path.join(tmp, 'src')
  try {
    const commit = await latestCommit()
    const buf = await downloadZip(commit?.sha)
    fs.writeFileSync(zip, buf)
    fs.mkdirSync(unzipDir, { recursive: true })
    execFileSync('unzip', ['-q', zip, '-d', unzipDir], { timeout: 60000 })
    const roots = fs.readdirSync(unzipDir).filter(n => n.startsWith('NetEase-Plugin-'))
    if (!roots.length) throw new Error('解压后找不到插件目录')
    const src = path.join(unzipDir, roots[0])
    if (!fs.existsSync(path.join(src, 'index.js')) || !fs.existsSync(path.join(src, 'package.json'))) {
      throw new Error('压缩包内容不完整')
    }
    const count = applyTree(src)
    return { ok: true, count, commit }
  } catch (err) {
    return { ok: false, out: err?.stderr?.toString?.().slice(0, 300) || err?.message || '未知错误' }
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
  }
}

export class NetEaseUpdate extends plugin {
  constructor () {
    super({
      name: '网易_更新',
      dsc: '插件更新',
      event: 'message',
      priority: 5010,
      rule: [
        { reg: '^#网易(插件)?(强制)?更新$', fnc: 'update', permission: 'master' },
        { reg: '^#网易(插件)?更新(日志|记录)$', fnc: 'update_log', permission: 'master' }
      ]
    })
  }

  async update (e) {
    if (e.at && !e.atme) return
    await this.reply(`开始更新 ${PluginName}…`)
    const res = await updateFromZip()
    if (!res.ok) {
      return this.reply(`更新失败：${res.out}\n\n可稍后再试，或手动更新插件目录。`)
    }
    writeState({ sha: res.commit?.sha || '', message: res.commit?.message || '', at: Date.now(), count: res.count })
    const verLine = res.commit ? `版本：${res.commit.sha.slice(0, 7)} ${res.commit.message}\n` : ''
    return this.reply(`更新完成：覆盖 ${res.count} 个文件（已保留 data 与配置）。\n${verLine}重启机器人后生效。`)
  }

  async update_log () {
    try {
      const list = await (await fetchOk(`${API}/commits?per_page=8`, 12000)).json()
      const lines = (Array.isArray(list) ? list : []).map(c => `${String(c.sha).slice(0, 7)} ${String(c.commit?.message || '').split('\n')[0]}`)
      if (lines.length) return this.reply(`${PluginName} 最近更新：\n${lines.join('\n')}`)
    } catch {}
    try {
      const { stdout } = await execP('git log --oneline -8', { cwd: PluginPath })
      if (stdout.trim()) return this.reply(`${PluginName} 最近更新：\n${stdout.trim()}`)
    } catch {}
    const st = readState()
    if (st.sha) {
      return this.reply(`${PluginName} 最近更新：\n${st.sha.slice(0, 7)} ${st.message || ''}\n（${new Date(st.at).toLocaleString('zh-CN', { hour12: false })} 更新）`)
    }
    return this.reply('读取更新日志失败：本地没有 git 仓库，也连不上 GitHub。')
  }
}
