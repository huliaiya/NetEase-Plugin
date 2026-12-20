import { PluginName, PluginPath } from '#components'
import { exec } from 'node:child_process'
import { promisify } from 'node:util'

const execP = promisify(exec)

/** 带短超时 + 重试的 git pull，应对 GitHub 网络抖动 */
async function gitPull () {
  const env = {
    ...process.env,
    GIT_HTTP_LOW_SPEED_LIMIT: '1000',
    GIT_HTTP_LOW_SPEED_TIME: '10',
    GIT_TERMINAL_PROMPT: '0'
  }
  let lastErr
  for (let i = 1; i <= 3; i++) {
    try {
      const { stdout } = await execP('git pull --ff-only', { cwd: PluginPath, env, timeout: 45000 })
      return { ok: true, out: stdout.trim() }
    } catch (err) {
      lastErr = err
      globalThis.logger?.warn?.(`[网易更新] 第 ${i} 次 git pull 失败：${err?.message || err}`)
      if (i < 3) await new Promise(r => setTimeout(r, 1500))
    }
  }
  return { ok: false, out: lastErr?.stderr?.trim() || lastErr?.message || '未知错误' }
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
    await this.reply(`开始更新 ${PluginName}…（网络不稳时会自动重试）`)
    const res = await gitPull()
    if (!res.ok) {
      return this.reply(`更新失败：git pull 连续 3 次失败。\n${res.out.slice(0, 300)}\n\n可稍后重试，或手动在插件目录 git pull。`)
    }
    const changed = !/Already up to date/i.test(res.out)
    if (!changed) return this.reply('已是最新版本，无需更新。')
    return this.reply(`更新完成：\n${res.out.slice(0, 400)}\n\n重启机器人后生效。`)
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
