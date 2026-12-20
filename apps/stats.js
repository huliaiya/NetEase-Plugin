import api from '../utils/api.js'
import authStore from '../utils/authStore.js'
import renderUtil from '../utils/render.js'
import { fetchRandomBg } from '../utils/randomBg.js'
import rank from '../utils/rank.js'
import { shotRecharge } from '../utils/payShot.js'
import { findRechargeGame, rechargeListText } from '../utils/rechargeGames.js'
import fs from 'node:fs'
import path from 'node:path'
import { PluginData } from '#components'
import Config from '#components/Config.js'
import { renderSideBySide } from '../utils/multiRender.js'
// 官方派对类型表（对应 c-match__row--single/double/team 三种背景）
const REVIEW_TYPES = {
  1011: ['巅峰派对·个人', 'single'], 1031: ['巅峰派对·个人', 'single'], 1112: ['巅峰派对·个人', 'single'],
  1027: ['休闲派对·个人', 'single'], 1030: ['休闲派对·个人', 'single'],
  1013: ['巅峰派对·团队', 'team'], 1066: ['巅峰派对·团队', 'team'], 1114: ['巅峰派对·团队', 'team'],
  1012: ['休闲派对·团队', 'team'],
  1038: ['巅峰派对·双人', 'double'], 1065: ['巅峰派对·双人', 'double'], 1113: ['巅峰派对·双人', 'double'],
  1037: ['休闲派对·双人', 'double']
}


function cfgNum (v, def, min = 1, max = 1000) {
  const n = Math.floor(Number(v))
  if (!Number.isFinite(n)) return def
  return Math.min(max, Math.max(min, n))
}

function eggBindings (e) {
  // 战绩/周报/好友都用蛋仔派对角色（appKey=u5），多个角色依次查、拼成一张图
  const qq = String(e.user_id)
  const list = authStore.listBindings(qq)
  const idxs = []
  list.forEach((b, i) => {
    const k = String(b.appKey || '').toLowerCase()
    if (k === 'u5' || (!k && String(b.game || '').includes('蛋仔'))) idxs.push(i)
  })
  if (!idxs.length) throw new Error('你还没绑定蛋仔派对角色，发 #网易登录 扫码后会自动绑定。')
  return idxs.map(i => authStore.getBinding(qq, i))
}

function roleView (d) {
  return [
    ['角色', d.role_name || '-'],
    ['赛季', d.season_name || '-'],
    ['势力值', d.season_trend_degree ?? '-'],
    ['最高段位', d.max_pvp_level ?? '-'],
    ['派对场次', d.party_num ?? '-'],
    ['夺冠次数', d.champion_num ?? '-'],
    ['终局次数', d.endgame_num ?? '-']
  ]
}

function friendView (d) {
  const list = d.friend_stat || []
  const rows = [['好友数', list.length]]
  const friends = list.slice(0, 10).map(f => [`${f.index}. ${f.role_name || f.role_id}`, `场次 ${f.party_num ?? '-'} 夺冠 ${f.champion_num ?? '-'}`])
  return rows.concat(friends.length ? [['—— 好友榜 ——', '']] : [], friends)
}

function weekView (d) {
  // 周报数据实际在 role/detail 里，week/report 接口只是占位无数据
  const times = d?.week_report_stat_time || []
  const trend = d?.pvp_trend || []
  const overview = d?.party_overview || []
  const review = d?.party_review || []
  const rows = []
  if (times.length >= 2) rows.push(['统计区间', `${times[0]} ~ ${times[1]}`])
  else if (times.length === 1) rows.push(['统计日期', times[0]])
  rows.push(['本周派对', d?.party_num ?? '-'])
  rows.push(['夺冠次数', d?.champion_num ?? '-'])
  rows.push(['终局次数', d?.endgame_num ?? '-'])
  // 趋势里带 value 的取最高/最新
  const vals = trend.map(p => Number(p.value)).filter(v => !Number.isNaN(v))
  if (vals.length) {
    rows.push(['趋势最高', Math.max(...vals)])
    rows.push(['趋势最新', vals[vals.length - 1]])
  }
  rows.push(['近期对局', review.length])
  rows.push(['模式分布', overview.join(' / ')])
  if (!rows.length) rows.push(['周报', '暂无数据，先打开大神战绩页触发'])
  return rows
}

function maxTrend (d) {
  const vals = (d?.pvp_trend || []).map(p => Number(p.value) || 0)
  return Math.max(1, ...vals)
}

export class NetEaseStats extends plugin {
  constructor () {
    super({
      name: '蛋仔_战绩',
      dsc: '蛋仔派对战绩查询',
      event: 'message',
      priority: 110,
      rule: [
        { reg: '^#蛋仔战绩$', fnc: 'season' },
        { reg: '^#蛋仔周报$', fnc: 'weekly' },
        { reg: '^#蛋仔好友$', fnc: 'friends' },
        { reg: '^#(蛋仔|光遇)充值活动$', fnc: 'recharge' },
        { reg: '^#充值活动(\\s*.+)?$', fnc: 'recharge' }
      ]
    })
  }

  async recharge (e) {
    const msg = String(e.msg || '').trim()
    try {
      if (msg === '#充值活动') {
        return this.reply(`可查充值活动的游戏（发 #充值活动 游戏名 截图）：\n${rechargeListText()}`)
      }
      let game = null
      if (msg === '#蛋仔充值活动') game = findRechargeGame('u5')
      else if (msg === '#光遇充值活动') game = findRechargeGame('ma75')
      else {
        const m = msg.match(/^#充值活动\s*(.+)$/)
        if (m) game = findRechargeGame(m[1])
      }
      if (!game) return this.reply('没找到这个游戏的充值活动，发 #充值活动 看可查列表。')
      const buf = await shotRecharge(game.url)
      const file = path.join(PluginData, `recharge_${game.appKey}.jpg`)
      fs.mkdirSync(PluginData, { recursive: true })
      fs.writeFileSync(file, buf)
      if (typeof segment !== 'undefined') return this.reply(segment.image(file))
      return this.reply(`[CQ:image,file=${file}]`)
    } catch (err) {
      return this.reply(`获取充值活动页失败：${err.message}`)
    }
  }

  async query (e, name, title, view, tpl, buildData) {
    // 补推上次登录成功但没发出去的通知（官方机器人异步回复超时）
    const pending = authStore.takePendingNotice(e.user_id)
    if (pending) await this.reply(pending).catch(() => {})
    try {
      const bindings = eggBindings(e)
      const items = []
      const errs = []
      for (const binding of bindings) {
        try {
          const raw = await api.call(name, binding)
          if (raw?.code !== 0 && raw?.code !== 200) {
            errs.push(`${binding.nickname || binding.roleId}：接口返回 code=${raw?.code} ${raw?.message || raw?.errmsg || ''}`)
            continue
          }
          const d = raw?.data ?? raw
          items.push({ d, data: buildData ? await buildData(d, binding) : { d } })
        } catch (err) {
          errs.push(`${binding.nickname || binding.roleId}：${err.message}`)
        }
      }
      if (!items.length) return this.reply(`查询失败：${errs[0] || '无数据'}`)
      // 优先渲染图片，失败回退文字
      if (e?.runtime?.render) {
        try {
          const bgUrl = Config.get('config', 'randomBg', true) !== false ? await fetchRandomBg() : ''
          if (items.length > 1) {
            await renderSideBySide(e, items.map(it => ({ tpl, data: { ...it.data, bgUrl } })))
          } else {
            await e.runtime.render('NetEase-Plugin', tpl, { ...items[0].data, bgUrl, imgType: 'png' })
          }
          return true
        } catch (renderErr) {
          globalThis.logger?.warn?.(`[蛋仔战绩] 渲染失败，回退文字：${renderErr?.message || renderErr}`)
        }
      }
      return this.reply(items.map(it => renderUtil.toText(title, view(it.d))).join('\n\n'))
    } catch (err) {
      return this.reply(`查询失败：${err.message}`)
    }
  }

  season (e) {
    return this.query(e, 'role', '蛋仔派对赛季战绩', roleView, 'stats/index', async d => {
      const cfg = Config.get('config') || {}
      const reviewLimit = cfgNum(cfg.reviewLimit, 6, 1, 30)
      const rankLimit = cfgNum(cfg.rankLimit, 6, 1, 30)
      const trendMax = cfgNum(cfg.trendMaxPoints, 5, 2, 14)
      return {
        d: { ...d, party_review: (d?.party_review || []).slice(0, reviewLimit) },
        seasonName: (await api.currentSeason()).name || '',
        partyReview: (d?.party_review || []).slice(0, reviewLimit).map(rv => ({ ...rv, typeLabel: (REVIEW_TYPES[rv.type] || ['派对', 'single'])[0], typeName: (REVIEW_TYPES[rv.type] || ['', 'single'])[1] })),
        friends: (d?.friend_rank || []).slice(0, rankLimit).map(fr => ({ ...fr, rankInfo: rank.friendRank(fr), medal: ['gold', 'silver', 'bronze'][Number(fr.index) - 1] || '' })),
        seasonRank: rank.seasonRank(d?.max_pvp_level, d?.max_pvp_level_score),
        trend: (() => {
          const raw = d?.pvp_trend || []
          // 段位趋势最多显示最近 N 个段位点：更早的低段位、无数据的日期不显示
          let arr = raw.filter(pt => pt.value != null && pt.value !== '')
          if (arr.length > trendMax) arr = arr.slice(-trendMax)
          const mx = Math.max(1, ...arr.map(p => Number(p.value) || 0))
          const W = 728, H = 240, padX = 34, top = 66, bottom = 14
          const n = arr.length || 1
          const pts = arr.map((pt, i) => {
            const v = Number(pt.value) || 0
            const x = padX + i * (W - 2 * padX) / Math.max(1, n - 1)
            const y = top + (H - top - bottom) * (1 - v / mx)
            let mark = null
            if (pt.value != null && pt.value !== '') {
              const ri = (Number(pt.value) >= 28 && pt.score != null) ? rank.byScore(pt.score) : rank.byLevel(pt.value)
              if (ri.name) mark = { name: ri.name, icon: ri.icon, align: i === 0 ? 'l' : (i === n - 1 ? 'r' : 'c') }
            }
            return { ...pt, x, y, xp: (x / W * 100).toFixed(2), yp: (y / H * 100).toFixed(2), mark }
          })
          return { points: pts, line: pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '), W, H }
        })(),
        maxTrend: maxTrend(d)
      }
    })
  }
  // 周报数据来自 role/detail；好友数据来自 friend/detail（friend_stat + friend_game_status）
  weekly (e) { return this.query(e, 'role', '蛋仔派对周报', weekView, 'stats/weekly', d => ({ rows: [['派对次数', d?.party_num ?? '-'], ['夺冠次数', d?.champion_num ?? '-'], ['终局次数', d?.endgame_num ?? '-']] })) }
  friends (e) { return this.query(e, 'friend', '蛋仔派对好友', friendView, 'stats/friends', async (d, binding) => {
    let me = {}
    try { const rawR = await api.call('role', binding); me = rawR?.data ?? rawR ?? {} } catch {}
    const cfg = Config.get('config') || {}
    const matchLimit = cfgNum(cfg.matchLimit, 10, 1, 20)
    const listHeight = cfgNum(cfg.friendListHeight, 512, 160, 2000)
    const stat = (d?.friend_stat || []).map(fs => ({ ...fs, rankInfo: rank.friendRank(fs) }))
    const matches = (d?.friend_game_status || []).slice(0, matchLimit).map(m => {
      const t = REVIEW_TYPES[m.type] || ['派对', 'single']
      return { ...m, typeLabel: t[0], typeName: t[1] }
    })
    const teamup = (d?.friend_teamup_stat || []).map(tu => ({ ...tu }))
    const teamupTime = teamup[0]?.date_update_time || ''
    return {
      d: { role_name: me.role_name || binding?.nickname || '', role_id: me.role_id || binding?.roleId || '', role_img_url: me.role_img_url || binding?.avatar || '', season_trend_degree: me.season_trend_degree ?? '-' },
      stat, matches, teamup, teamupTime, listHeight
    }
  }) }
}
