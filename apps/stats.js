import api from '../utils/api.js'
import authStore from '../utils/authStore.js'
import render from '../utils/render.js'

function current (e) {
  // 战绩查询固定用蛋仔派对角色（appKey=u5），找不到才回落当前角色
  const b = authStore.findByGame(e.user_id, 'u5')
  if (!b) throw new Error('你还没绑定蛋仔派对角色，发 #网易登录 扫码后会自动绑定。')
  if (b.appKey && b.appKey !== 'u5') throw new Error('当前角色不是蛋仔派对，请发 #网易登录 重新扫码绑定。')
  return b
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
  const stat = d.friend_stat?.[0] || {}
  const rows = [
    ['角色', stat.role_name || '-'],
    ['段位', stat.pvp_level ?? '-'],
    ['段位分', stat.pvp_level_score ?? '-'],
    ['派对场次', stat.party_num ?? '-'],
    ['夺冠次数', stat.champion_num ?? '-'],
    ['好友数', d.friend_rank?.length ?? '-']
  ]
  const friends = (d.friend_rank || []).slice(0, 10).map((f, i) => [`${i + 1}. ${f.role_name || f.role_id}`, `段位 ${f.pvp_level ?? '-'}`])
  return rows.concat([['—— 好友榜 ——', '']], friends)
}

function weekView (raw) {
  const d = raw?.data ?? raw ?? {}
  if (!d || Object.keys(d).length === 0) return [['周报', '暂无数据，先打开大神战绩页触发']]
  return Object.entries(d).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)])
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
        { reg: '^#蛋仔好友$', fnc: 'friends' }
      ]
    })
  }

  async query (e, name, title, view) {
    // 补推上次登录成功但没发出去的通知（官方机器人异步回复超时）
    const pending = authStore.takePendingNotice(e.user_id)
    if (pending) await this.reply(pending).catch(() => {})
    try {
      const binding = current(e)
      const raw = await api.call(name, binding)
      if (raw?.code !== 0 && raw?.code !== 200) {
        return this.reply(`查询失败：接口返回 code=${raw?.code} ${raw?.message || raw?.errmsg || ''}`)
      }
      return this.reply(render.toText(title, view(raw?.data ?? raw)))
    } catch (err) {
      return this.reply(`查询失败：${err.message}`)
    }
  }

  season (e) { return this.query(e, 'role', '蛋仔派对赛季战绩', roleView) }
  weekly (e) { return this.query(e, 'week', '蛋仔派对周报', weekView) }
  friends (e) { return this.query(e, 'friend', '蛋仔派对好友', friendView) }
}
