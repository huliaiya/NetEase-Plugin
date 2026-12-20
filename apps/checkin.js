import { appPost, signerSession } from '../utils/appApi.js'
import { signerBase, SIGNER_GROUP_HINT, SIGNER_MISSING_TEXT } from '../utils/appSigner.js'

const SIGNIN_URL = 'https://god-exp.gameyw.netease.com/v1/exp/user/square/signIn'

const TARGETS = {
  dz: { name: '蛋仔派对', squareId: '60054a7dd5456877d226706e' },
  sky: { name: '光·遇', squareId: '5cb546a0d5456870b97d9424' }
}

function fmtUptime (s) {
  s = Number(s) || 0
  if (s < 60) return `${s} 秒`
  if (s < 3600) return `${Math.floor(s / 60)} 分 ${s % 60} 秒`
  if (s < 86400) return `${Math.floor(s / 3600)} 时 ${Math.floor(s % 3600 / 60)} 分`
  return `${Math.floor(s / 86400)} 天 ${Math.floor(s % 86400 / 3600)} 时`
}

export class NetEaseCheckin extends plugin {
  constructor () {
    super({
      name: '网易_签到',
      dsc: '蛋仔派对 / 光·遇 大神圈子签到',
      event: 'message',
      priority: 110,
      rule: [
        { reg: '^#蛋仔签到$', fnc: 'checkinEgg' },
        { reg: '^#光遇签到$', fnc: 'checkinSky' },
        { reg: '^#(?:网易)?签名(?:服务)?状态$', fnc: 'signerStatus' }
      ]
    })
  }

  async checkin (e, target) {
    try {
      if (!signerBase()) return this.reply(SIGNER_MISSING_TEXT)
      const sess = await signerSession()
      if (!sess || !sess.ok || !sess.hasUrsToken) return this.reply('签名服务里还没有大神账号会话。\n' + SIGNER_GROUP_HINT)
      const json = await appPost(SIGNIN_URL, { squareId: target.squareId }, { squareId: target.squareId })
      if (json.code === 200) {
        const r = json.result || {}
        const extra = []
        if (r.completeCount != null) extra.push(`累计签到 ${r.completeCount} 次`)
        if (r.changeExp != null) extra.push(`经验 +${r.changeExp}`)
        if (r.ranking != null) extra.push(`排名 ${r.ranking}`)
        return this.reply(`${target.name} 签到成功${extra.length ? `（${extra.join('，')}）` : ''}`)
      }
      if (json.code === 40951) return this.reply(`${target.name} 今天已经签到过了。`)
      return this.reply(`${target.name} 签到失败：${json.errmsg || json.code || '未知错误'}`)
    } catch (err) {
      const hint = /签名/.test(err?.message || '') ? `\n${SIGNER_GROUP_HINT}` : ''
      return this.reply(`${target.name} 签到失败：${err.message}${hint}`)
    }
  }

  async signerStatus (e) {
    const base = signerBase()
    if (!base) return this.reply(SIGNER_MISSING_TEXT)
    let s = null
    let err = ''
    try {
      const res = await fetch(`${base}/status.json`, { signal: AbortSignal.timeout(8000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      s = await res.json()
    } catch (e2) {
      err = String(e2?.message || e2)
    }
    const data = {
      base,
      running: !!s?.running,
      version: s?.version || '-',
      uptimeText: s ? fmtUptime(s.uptime) : '-',
      todayRequests: s?.todayRequests ?? '-',
      todaySigned: s?.todaySigned ?? '-',
      totalRequests: s?.totalRequests ?? '-',
      totalSigned: s?.totalSigned ?? '-',
      serverTime: new Date(s?.serverTime || Date.now()).toLocaleString('zh-CN', { hour12: false }),
      err: err ? `无法连接：${err}` : ''
    }
    if (e?.runtime?.render) {
      try {
        await e.runtime.render('NetEase-Plugin', 'signer/status', { ...data, imgType: 'png' })
        return true
      } catch (renderErr) {
        globalThis.logger?.warn?.(`[签名服务状态] 渲染失败，回退文字：${renderErr?.message || renderErr}`)
      }
    }
    if (err) return this.reply(`签名服务不可用（${base}）：${err}`)
    return this.reply([
      '大神签名服务状态',
      `状态：${data.running ? '运行中' : '已停止'}`,
      `版本：v${data.version}`,
      `运行时长：${data.uptimeText}`,
      `今日已处理请求：${data.todayRequests}`,
      `今日已签名：${data.todaySigned}`,
      `累计已处理请求：${data.totalRequests}`,
      `累计已签名：${data.totalSigned}`
    ].join('\n'))
  }

  checkinEgg (e) { return this.checkin(e, TARGETS.dz) }
  checkinSky (e) { return this.checkin(e, TARGETS.sky) }
}
