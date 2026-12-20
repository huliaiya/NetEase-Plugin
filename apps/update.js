import { PluginName, PluginPath } from '#components'
import { exec } from 'node:child_process'
import { promisify } from 'node:util'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const execP = promisify(exec)
const ZIP_URL = 'https://codeload.github.com/huliaiya/NetEase-Plugin/zip/refs/heads/main'

/** 用 codeload 下载 zip 覆盖更新（github.com 不通时走 codeload，服务器通常可达） */
async function updateFromZip () {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gokup-'))
  const zip = path.join(tmp, 'latest.zip')
  const unzipDir = path.join(tmp, 'src')
  try {
    // 1. 下载
    await execP(`curl -sL --max-time 90 "${ZIP_URL}" -o "${zip}"`, { timeout: 100000 })
    const stat = fs.statSync(zip)
    if (stat.size < 10000) throw new Error(`下载文件过小(${stat.size}B)，可能下载失败`)
    // 2. 解压
    fs.mkdirSync(unzipDir, { recursive: true })
    execFileSync('unzip', ['-q', zip, '-d', unzipDir], { timeout: 60000 })
    const roots = fs.readdirSync(unzipDir).filter(n => n.startsWith('NetEase-Plugin-'))
    if (!roots.length) throw new Error('解压后找不到插件目录')
    const src = path.join(unzipDir, roots[0])
    // 3. 覆盖代码文件（排除 data/ 和 config/ 用户数据）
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
    for (const name of fs.readdirSync(src)) {
      if (name === 'data' || name === 'config') continue
      const sf = path.join(src, name)
      const df = path.join(PluginPath, name)
      fs.rmSync(df, { recursive: true, force: true })
      if (fs.statSync(sf).isDirectory()) copyRec(sf, df)
      else { fs.copyFileSync(sf, df); count++ }
    }
    // 4. 同步 config 下除 config/config（用户配置）外的内容：default_config、gok、requests
    const cfgSrc = path.join(src, 'config')
    if (fs.existsSync(cfgSrc)) {
      for (const name of fs.readdirSync(cfgSrc)) {
        if (name === 'config') continue
        const sf = path.join(cfgSrc, name)
        const df = path.join(PluginPath, 'config', name)
        fs.rmSync(df, { recursive: true, force: true })
        if (fs.statSync(sf).isDirectory()) copyRec(sf, df)
        else { fs.copyFileSync(sf, df); count++ }
      }
    }
    return { ok: true, count }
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
    await this.reply(`开始更新 ${PluginName}…（codeload 通道）`)
    const res = await updateFromZip()
    if (!res.ok) {
      return this.reply(`更新失败：${res.out}\n\n可手动在插件目录执行更新。`)
    }
    return this.reply(`更新完成：覆盖 ${res.count} 个文件（已保留你的 data 与配置）。\n重启机器人后生效。`)
  }

  async update_log () {
    try {
      const { stdout } = await execP('git log --oneline -8', { cwd: PluginPath })
      return this.reply(`${PluginName} 最近更新：\n${stdout.trim()}`)
    } catch (err) {
      return this.reply(`读取更新日志失败：${err.message}`)
    }
  }
}
