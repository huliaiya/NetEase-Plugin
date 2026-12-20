import { appPost, signerSession } from '../utils/appApi.js'
import { signerBase, SIGNER_GROUP_HINT, SIGNER_MISSING_TEXT } from '../utils/appSigner.js'
import fs from 'node:fs'
import path from 'node:path'
import { PluginData } from '#components'
import Config from '#components/Config.js'
import { renderImage } from '../utils/offRender.js'
import authStore from '../utils/authStore.js'

const SIGNIN_URL = 'https://god-exp.gameyw.netease.com/v1/exp/user/square/signIn'

const TARGETS = {
  dz: { name: '蛋仔派对', squareId: '60054a7dd5456877d226706e', appKey: 'u5' },
  sky: { name: '光·遇', squareId: '5cb546a0d5456870b97d9424', appKey: 'ma75', welfare: true }
}

const INCENTIVE_TYPES = ['VIDEO_NEW_USER_GUIDE', 'CONTINUE_SIGN_IN', 'VIDEO_WATCH_COUNT', 'VIDEO_CUMULATIVE_DURATION', 'VIDEO_LONG_CUMULATIVE_DURATION', 'VIDEO_FIXED_DURATION', 'CURRENCY_CUMULATIVE', 'TREASURE_BOX']

/** 光遇福利中心的连续签到（CONTINUE_SIGN_IN）任务 */
async function skyWelfareCheckin () {
  try {
    const listJson = await appPost('https://god-incentive.gameyw.netease.com/v1/incentive/task/list/info', {
      squareId: TARGETS.sky.squareId, types: INCENTIVE_TYPES, returnWatchTime: true
    })
    const arr = Array.isArray(listJson?.result) ? listJson.result : []
    const task = arr.find(t => t.type === 'CONTINUE_SIGN_IN')
    if (!task) return { ok: false, reason: '没找到福利中心签到任务' }
    const st = task.userStatuses || {}
    if (st.todayFinish) return { ok: true, detail: '今天已经签到过了' }
    const r = await appPost('https://god-incentive.gameyw.netease.com/v1/incentive/task/do-and-grant', {
      squareId: TARGETS.sky.squareId,
      appKey: 'ma75',
      taskId: task.id,
      taskType: 'CONTINUE_SIGN_IN',
      currentProgress: st.progress ?? 0,
      reportedWatchTime: true,
      feedIds: []
    })
    if (r?.code === 200 && r.result) {
      const res = r.result
      return { ok: true, detail: `签到成功（+${res.grantAmount ?? 0} 冬冬币，连续 ${res.progress ?? '?'} 天）` }
    }
    return { ok: false, reason: r?.errmsg || `code=${r?.code}` }
  } catch (err) {
    return { ok: false, reason: err?.message || String(err) }
  }
}

/** 天天领福利：福利中心可领礼包（月累计每日启动 / 每月累计登录 / 角色绑定）一键领取 */
async function welfareClaim (target, qq) {
  try {
    const appKey = target.appKey
    let b = null
    if (qq) {
      const idx = authStore.currentIndexOf(qq, appKey)
      const cand = authStore.listBindings(qq)[idx]
      if (cand && authStore.bindingGameKey(cand) === appKey) b = cand
    }
    if (!b) b = authStore.anyBindingForGame(appKey)
    if (!b) return { ok: false, reason: `还没有绑定${target.name}角色` }
    const roleId = String(b.roleId)
    const server = String(b.server || (appKey === 'ma75' ? '8000' : '1'))
    const j = await appPost('https://god-welfare.gameyw.netease.com/v1/welfare/square/getAppInfo', { appKey, roleId, server })
    const res = j?.result
    if (!res) return { ok: false, reason: j?.errmsg || `code=${j?.code}` }
    const bags = []
    if (res.monthDailyRewardBag) bags.push(res.monthDailyRewardBag)
    if (res.roleBindRewardBag) bags.push(res.roleBindRewardBag)
    if (Array.isArray(res.longCycleRewardBag)) bags.push(...res.longCycleRewardBag)
    const claimable = bags.filter(x => x && x.applied === false && (!x.taskStatus || x.taskStatus === 'COMPLETED'))
    if (!claimable.length) return { ok: true, detail: '没有可领的福利' }
    const got = []
    for (const bag of claimable) {
      try {
        const r = await appPost('https://god-welfare.gameyw.netease.com/v1/welfare/applyRewardV2', { appKey, roleId, server, rewardBagId: bag.id })
        if (r?.code === 200) {
          const names = (r.result?.rewardInfoList || []).map(x => x.name).filter(Boolean)
          got.push(`${bag.title}${names.length ? `（${names.join('、')}）` : ''}`)
        }
      } catch {}
    }
    if (!got.length) return { ok: false, reason: '领取失败' }
    return { ok: true, detail: `领取 ${got.length} 个：${got.join('；')}` }
  } catch (err) {
    return { ok: false, reason: err?.message || String(err) }
  }
}

function welfareClaimText (w) {
  return w.ok ? `天天领福利：${w.detail}` : `天天领福利领取失败：${w.reason}`
}

function welfareText (wf) {
  return wf.ok ? `福利中心：${wf.detail}` : `福利中心签到失败：${wf.reason}`
}

const AUTO_STATE_FILE = path.join(PluginData, 'checkin_state.json')

function readAutoState () {
  try {
    return JSON.parse(fs.readFileSync(AUTO_STATE_FILE, 'utf8')) || {}
  } catch {
    return {}
  }
}

function writeAutoState (state) {
  try {
    fs.mkdirSync(PluginData, { recursive: true })
    fs.writeFileSync(AUTO_STATE_FILE, JSON.stringify(state))
  } catch (err) {
    globalThis.logger?.warn?.(`[网易自动签到] 写入状态失败：${err?.message || err}`)
  }
}

function dayKey () {
  const d = new Date()
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
}

function signInParts (r) {
  const parts = []
  if (r.changeExp != null) parts.push(`经验 +${r.changeExp}`)
  if (r.completeCount != null) parts.push(`累计签到 ${r.completeCount} 次`)
  if (r.ranking != null) parts.push(`排名 ${r.ranking}`)
  return parts
}

async function autoSignOne (target) {
  try {
    const json = await appPost(SIGNIN_URL, { squareId: target.squareId }, { squareId: target.squareId })
    let out
    if (json.code === 200) {
      out = { name: target.name, ok: true, detail: signInParts(json.result || {}).join(' · ') || '签到成功' }
    } else if (json.code === 40951) {
      out = { name: target.name, ok: true, detail: '今天已经签到过了' }
    } else {
      return { name: target.name, ok: false, reason: json.errmsg || `code=${json.code}` }
    }
    if (target.welfare) out.detail += ` · ${welfareText(await skyWelfareCheckin())}`
    out.detail += ` · ${welfareClaimText(await welfareClaim(target))}`
    return out
  } catch (err) {
    return { name: target.name, ok: false, reason: err?.message || String(err) }
  }
}

function autoResultText (results) {
  return results.map(r => r.ok ? `${r.name}: ${r.detail}` : `${r.name}: 失败 ${r.reason}`).join(' | ')
}

async function notifyAutoCheckin (results) {
  if (Config.get('config', 'autoCheckinNotify', true) === false) return
  const groupId = String(Config.get('config', 'autoCheckinNotifyGroup', '') || '').trim()
  if (!groupId) return
  const d = new Date()
  const dateText = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
  const success = results.filter(r => r.ok).map(r => ({ name: r.name, detail: r.detail }))
  const failed = results.filter(r => !r.ok).map(r => ({ name: r.name, reason: r.reason }))
  let msg = null
  try {
    msg = await renderImage('checkin/auto', { dateText, success, failed })
  } catch (err) {
    globalThis.logger?.warn?.(`[网易自动签到] 渲染失败，回退文字：${err?.message || err}`)
  }
  if (!msg) {
    const lines = [`每日自动签到（${dateText}）`]
    success.forEach(s => lines.push(`✓ ${s.name}：${s.detail}`))
    failed.forEach(f => lines.push(`✗ ${f.name}：${f.reason}`))
    msg = lines.join('\n')
  }
  try {
    await Bot.pickGroup(groupId).sendMsg(msg)
  } catch (err) {
    globalThis.logger?.warn?.(`[网易自动签到] 发送群通知失败：${err?.message || err}`)
  }
}

async function autoCheckinTick () {
  if (Config.get('config', 'autoCheckin', true) === false) return
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(Config.get('config', 'autoCheckinTime', '08:00') || '').trim())
  if (!m) return
  const now = new Date()
  if (now.getHours() * 60 + now.getMinutes() < Number(m[1]) * 60 + Number(m[2])) return
  const state = readAutoState()
  if (state.lastDate === dayKey()) return
  if (!signerBase()) return
  const sess = await signerSession()
  if (!sess || !sess.ok || !sess.hasUrsToken) return
  const results = []
  for (const t of [TARGETS.dz, TARGETS.sky]) results.push(await autoSignOne(t))
  const ok = results.some(r => r.ok)
  if (ok) {
    state.lastDate = dayKey()
    state.at = Date.now()
    state.result = autoResultText(results)
    writeAutoState(state)
    await notifyAutoCheckin(results)
  } else if (state.lastFailDate !== dayKey()) {
    // 全部失败：每天只发一次失败通知，避免每分钟重试时刷屏
    state.lastFailDate = dayKey()
    writeAutoState(state)
    await notifyAutoCheckin(results)
  }
  globalThis.logger?.mark?.(`[网易自动签到] ${autoResultText(results)}`)
}

function ensureAutoCheckinTimer () {
  // 热重载后要换成新代码里的闭包，所以先清掉旧定时器再建
  if (globalThis.__gokAutoCheckinTimer) clearInterval(globalThis.__gokAutoCheckinTimer)
  if (globalThis.__gokAutoCheckinBootTimer) clearTimeout(globalThis.__gokAutoCheckinBootTimer)
  globalThis.__gokAutoCheckinTimer = setInterval(() => {
    autoCheckinTick().catch(err => globalThis.logger?.warn?.(`[网易自动签到] ${err?.message || err}`))
  }, 60 * 1000)
  globalThis.__gokAutoCheckinBootTimer = setTimeout(() => { autoCheckinTick().catch(() => {}) }, 15000)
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
        { reg: '^#(?:网易)?签名(?:服务器?)?状态$', fnc: 'signerStatus' },
        { reg: '^#[Rr]edis状态$', fnc: 'redisStatus' }
      ]
    })
    ensureAutoCheckinTimer()
  }

  async checkin (e, target) {
    try {
      if (!signerBase()) return this.reply(SIGNER_MISSING_TEXT)
      const sess = await signerSession()
      if (!sess || !sess.ok || !sess.hasUrsToken) return this.reply('签名服务里还没有大神账号会话。\n' + SIGNER_GROUP_HINT)
      const json = await appPost(SIGNIN_URL, { squareId: target.squareId }, { squareId: target.squareId })
      let msg
      if (json.code === 200) {
        const extra = signInParts(json.result || {})
        msg = `${target.name} 签到成功${extra.length ? `（${extra.join('，')}）` : ''}`
      } else if (json.code === 40951) {
        msg = `${target.name} 今天已经签到过了。`
      } else {
        msg = `${target.name} 签到失败：${json.errmsg || json.code || '未知错误'}`
      }
      if (target.welfare) msg += `\n${welfareText(await skyWelfareCheckin())}`
      msg += `\n${welfareClaimText(await welfareClaim(target, e.user_id))}`
      return this.reply(msg)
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
      activeThreads: s?.activeThreads ?? '-',
      poolSize: s?.poolSize ?? '-',
      queuedTasks: s?.queuedTasks ?? '-',
      queueCapacity: s?.queueCapacity ?? '-',
      completedTasks: s?.completedTasks ?? '-',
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
      `累计已签名：${data.totalSigned}`,
      `并发队列：活跃 ${data.activeThreads}/${data.poolSize} · 排队 ${data.queuedTasks}/${data.queueCapacity} · 已完成 ${data.completedTasks}`
    ].join('\n'))
  }

  async redisStatus (e) {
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
    const mb = (b) => (b > 0 ? (b / 1048576).toFixed(1) + 'M' : '-')
    const pct = s?.memTotal > 0 && s?.memUsed > 0 ? s.memUsed * 100 / s.memTotal : 0
    const data = {
      running: !!s?.running,
      runningText: s?.running ? '运行中' : '已停止',
      version: s?.version || '-',
      uptimeText: s ? fmtUptime(s.uptime) : '-',
      memUsedText: mb(s?.memUsed),
      memPeakText: mb(s?.memPeak),
      memPercentText: pct ? pct.toFixed(2) + '%' : '-',
      memBarWidth: Math.max(1.5, Math.min(100, pct)).toFixed(2),
      connCurrent: s?.activeThreads ?? '-',
      connBlocked: s?.queuedTasks ?? '-',
      totalCommands: s?.totalRequests ?? '-',
      queueCapacity: s?.queueCapacity ?? '-',
      queuedTasks: s?.queuedTasks ?? '-',
      completedTasks: s?.completedTasks ?? '-',
      err: err ? `无法连接：${err}` : ''
    }
    if (e?.runtime?.render) {
      try {
        await e.runtime.render('NetEase-Plugin', 'signer/redis', { ...data, imgType: 'png' })
        return true
      } catch (renderErr) {
        globalThis.logger?.warn?.(`[Redis状态] 渲染失败，回退文字：${renderErr?.message || renderErr}`)
      }
    }
    if (err) return this.reply(`签名服务不可用：${err}`)
    return this.reply([
      'Redis 服务器（并发队列）状态',
      `状态：${data.runningText}`,
      `版本：v${data.version}`,
      `运行时间：${data.uptimeText}`,
      `内存使用：${data.memUsedText}（物理占用 ${data.memPercentText}，历史峰值 ${data.memPeakText}）`,
      `当前连接：${data.connCurrent}，阻塞连接：${data.connBlocked}`,
      `累计处理命令：${data.totalCommands}`,
      `队列：容量 ${data.queueCapacity}，排队中 ${data.queuedTasks}，已完成 ${data.completedTasks}`
    ].join('\n'))
  }

  checkinEgg (e) { return this.checkin(e, TARGETS.dz) }
  checkinSky (e) { return this.checkin(e, TARGETS.sky) }
}
