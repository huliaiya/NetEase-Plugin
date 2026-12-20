import { appPost, hasAppCreds } from '../utils/appApi.js'

const SIGNIN_URL = 'https://god-exp.gameyw.netease.com/v1/exp/user/square/signIn'

const TARGETS = {
  dz: { name: '蛋仔派对', squareId: '60054a7dd5456877d226706e' },
  sky: { name: '光·遇', squareId: '5cb546a0d5456870b97d9424' }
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
        { reg: '^#光遇签到$', fnc: 'checkinSky' }
      ]
    })
  }

  async checkin (e, target) {
    try {
      if (!hasAppCreds()) return this.reply('还没登录网易大神，请先发 #网易登录 扫码。')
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
      return this.reply(`${target.name} 签到失败：${err.message}`)
    }
  }

  checkinEgg (e) { return this.checkin(e, TARGETS.dz) }
  checkinSky (e) { return this.checkin(e, TARGETS.sky) }
}
