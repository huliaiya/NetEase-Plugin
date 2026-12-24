import { appPost, signerSession } from '../utils/appApi.js'
import { signerBase, SIGNER_GROUP_HINT, SIGNER_MISSING_TEXT } from '../utils/appSigner.js'
import fs from 'node:fs'
import path from 'node:path'
import { PluginData } from '#components'
import Config from '#components/Config.js'
import { renderImage } from '../utils/offRender.js'
import authStore from '../utils/authStore.js'
import { replyCard } from '../utils/card.js'

const SIGNIN_URL = 'https://god-exp.gameyw.netease.com/v1/exp/user/square/signIn'

function signerMissingCard (e, reply, title) {
  return replyCard(e, reply, {
    title,
    tone: 'warn',
    tag: '网易签到',
    lines: SIGNER_MISSING_TEXT.split('\n').map((text, i) => ({ text, tone: i ? 'muted' : 'warn' }))
  })
}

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
async function welfareClaimForBinding (target, b) {
  try {
    if (!b) return { ok: false, reason: `还没有绑定${target.name}角色` }
    const appKey = target.appKey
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

async function welfareClaim (target, qq) {
  const appKey = target.appKey
  let b = null
  if (qq) {
    const idx = authStore.currentIndexOf(qq, appKey)
    const cand = authStore.listBindings(qq)[idx]
    if (cand && authStore.bindingGameKey(cand) === appKey) b = cand
  }
  if (!b) b = authStore.anyBindingForGame(appKey)
  return welfareClaimForBinding(target, b)
}

/** 账号名打码：只露头尾 */
function maskAccount (name) {
  const s = String(name || '').trim()
  if (!s) return '未绑定角色'
  const chars = Array.from(s)
  if (chars.length <= 1) return chars[0] + '*'
  if (chars.length <= 4) return chars[0] + '***' + chars[chars.length - 1]
  return chars.slice(0, 2).join('') + '***' + chars.slice(-2).join('')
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

async function autoSignGame (target) {
  const bindings = authStore.allBindingsForGame(target.appKey)
  const accounts = bindings.length ? bindings : [null]
  const failed = (reason) => ({
    game: target.name,
    items: accounts.map(b => ({ name: maskAccount(b?.nickname || b?.roleId), ok: false, reason }))
  })
  try {
    const json = await appPost(SIGNIN_URL, { squareId: target.squareId }, { squareId: target.squareId })
    let detail
    if (json.code === 200) detail = signInParts(json.result || {}).join(' · ') || '签到成功'
    else if (json.code === 40951) detail = '今天已经签到过了'
    else return failed(json.errmsg || `code=${json.code}`)
    if (target.welfare) detail += ` · ${welfareText(await skyWelfareCheckin())}`
    const items = []
    for (const b of accounts) {
      const wf = await welfareClaimForBinding(target, b)
      items.push({ name: maskAccount(b?.nickname || b?.roleId), ok: true, detail: `${detail} · ${welfareClaimText(wf)}` })
    }
    return { game: target.name, items }
  } catch (err) {
    return failed(err?.message || String(err))
  }
}

function autoResultText (games) {
  return games.map(g => `${g.game}: ${g.items.map(i => i.ok ? `${i.name} ${i.detail}` : `${i.name} 失败 ${i.reason}`).join('；')}`).join(' | ')
}

async function notifyAutoCheckin (games) {
  if (Config.get('config', 'autoCheckinNotify', true) === false) return
  const groupId = String(Config.get('config', 'autoCheckinNotifyGroup', '') || '').trim()
  if (!groupId) return
  const d = new Date()
  const dateText = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
  const view = games.map(g => {
    const okCount = g.items.filter(i => i.ok).length
    return { game: g.game, okCount, failCount: g.items.length - okCount, items: g.items }
  })
  const successCount = view.reduce((n, g) => n + g.okCount, 0)
  const failedCount = view.reduce((n, g) => n + g.failCount, 0)
  let msg = null
  try {
    msg = await renderImage('checkin/auto', { dateText, games: view, successCount, failedCount })
  } catch (err) {
    globalThis.logger?.warn?.(`[网易自动签到] 渲染失败，回退文字：${err?.message || err}`)
  }
  if (!msg) {
    const lines = [`每日自动签到（${dateText}）`]
    lines.push(`今日签到 ${successCount} 个账号${view.length ? `（${view.map(g => `${g.game} ${g.okCount}`).join(' · ')}）` : ''}`)
    for (const g of view) {
      lines.push(`【${g.game}】`)
      for (const it of g.items) lines.push(it.ok ? `✓ ${it.name}：${it.detail}` : `✗ ${it.name}：${it.reason}`)
    }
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
  for (const t of [TARGETS.dz, TARGETS.sky]) results.push(await autoSignGame(t))
  const ok = results.some(g => g.items.some(i => i.ok))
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
        { reg: '^#网易签到$', fnc: 'checkinAll' },
        { reg: '^#蛋仔签到$', fnc: 'checkinEgg' },
        { reg: '^#光遇签到$', fnc: 'checkinSky' },
        { reg: '^#(?:网易)?签名(?:服务器?)?状态$', fnc: 'signerStatus' }
      ]
    })
    ensureAutoCheckinTimer()
  }

  async checkinOne (e, target) {
    try {
      const json = await appPost(SIGNIN_URL, { squareId: target.squareId }, { squareId: target.squareId })
      const extras = []
      let ok = true
      let main
      if (json.code === 200) {
        const extra = signInParts(json.result || {})
        main = `签到成功${extra.length ? `（${extra.join('，')}）` : ''}`
      } else if (json.code === 40951) {
        main = '今天已经签到过了。'
      } else {
        ok = false
        main = `签到失败：${json.errmsg || json.code || '未知错误'}`
      }
      if (target.welfare) {
        const wf = await skyWelfareCheckin()
        extras.push({ text: welfareText(wf), tone: wf.ok ? 'ok' : 'fail' })
      }
      const claim = await welfareClaim(target, e.user_id)
      extras.push({ text: welfareClaimText(claim), tone: claim.ok ? 'ok' : 'fail' })
      return { game: target.name, ok, main, extras }
    } catch (err) {
      const extras = /签名/.test(err?.message || '') ? [{ text: SIGNER_GROUP_HINT, tone: 'muted' }] : []
      return { game: target.name, ok: false, main: `签到失败：${err.message}`, extras }
    }
  }

  async checkinGames (e, targets) {
    if (!signerBase()) return signerMissingCard(e, (msg) => this.reply(msg), '网易签到')
    const sess = await signerSession()
    if (!sess || !sess.ok || !sess.hasUrsToken) {
      return replyCard(e, (msg) => this.reply(msg), {
        title: '网易签到',
        tone: 'warn',
        tag: '网易签到',
        lines: [{ text: '签名服务里还没有大神账号会话。', tone: 'warn' }, { text: SIGNER_GROUP_HINT, tone: 'muted' }]
      })
    }
    const groups = []
    for (const target of targets) groups.push(await this.checkinOne(e, target))
    if (e?.runtime?.render) {
      try {
        await e.runtime.render('NetEase-Plugin', 'checkin/result', { groups, imgType: 'png' })
        return true
      } catch (err) {
        globalThis.logger?.warn?.(`[网易签到] 渲染失败，回退文字：${err?.message || err}`)
      }
    }
    const blocks = groups.map(g => [`${g.game} ${g.main}`, ...g.extras.map(x => x.text)].join('\n'))
    return this.reply(blocks.join('\n\n'))
  }

  checkin (e, target) { return this.checkinGames(e, [target]) }
  checkinAll (e) { return this.checkinGames(e, [TARGETS.dz, TARGETS.sky]) }

  async signerStatus (e) {
    const base = signerBase()
    if (!base) return signerMissingCard(e, (msg) => this.reply(msg), '大神签名服务')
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
      memUsedText: s?.memUsed > 0 ? (s.memUsed / 1048576).toFixed(1) + 'M' : '-',
      memPeakText: s?.memPeak > 0 ? (s.memPeak / 1048576).toFixed(1) + 'M' : '-',
      memPercentText: s?.memTotal > 0 && s?.memUsed > 0 ? (s.memUsed * 100 / s.memTotal).toFixed(2) + '%' : '-',
      memBarWidth: Math.max(1.5, Math.min(100, s?.memTotal > 0 && s?.memUsed > 0 ? s.memUsed * 100 / s.memTotal : 0)).toFixed(2),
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
      `并发队列：活跃 ${data.activeThreads}/${data.poolSize} · 排队 ${data.queuedTasks}/${data.queueCapacity} · 已完成 ${data.completedTasks}`,
      `内存：${data.memUsedText}（物理占用 ${data.memPercentText}，历史峰值 ${data.memPeakText}）`
    ].join('\n'))
  }

  checkinEgg (e) { return this.checkin(e, TARGETS.dz) }
  checkinSky (e) { return this.checkin(e, TARGETS.sky) }
}
