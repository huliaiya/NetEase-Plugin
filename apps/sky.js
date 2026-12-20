import authStore from '../utils/authStore.js'
import { fetchSkyDiary } from '../utils/skyDiary.js'

function skyBinding (e) {
  const qq = String(e.user_id)
  const list = authStore.listBindings(qq)
  const isSky = x => String(x.appKey || '').toLowerCase() === 'ma75'
  const cur = authStore.currentIndex(qq)
  if (list[cur] && isSky(list[cur])) return authStore.getBinding(qq, cur)
  const idx = list.findIndex(isSky)
  if (idx < 0) throw new Error('你还没绑定光·遇角色，发 #网易登录 扫码后会自动绑定。')
  return authStore.getBinding(qq, idx)
}

export class NetEaseSky extends plugin {
  constructor () {
    super({
      name: '光遇_王国日记',
      dsc: '光·遇我的王国日记',
      event: 'message',
      priority: 110,
      rule: [
        { reg: '^#光遇王国日记$', fnc: 'diary' }
      ]
    })
  }

  async diary (e) {
    try {
      const binding = skyBinding(e)
      const data = await fetchSkyDiary(binding, binding._creds)
      if (e?.runtime?.render) {
        await e.runtime.render('NetEase-Plugin', 'sky/diary', { ...data, imgType: 'png' })
        return true
      }
      const a = data.achieve
      return this.reply(`我的王国日记\n${data.header.nick} 来到光之国的第 ${data.header.days} 天\n在线飞行 ${a.totalLogin} 天 / 毕业季节 ${a.totalSeasonFinished} 个 / 星光密友 ${a.totalAddFriend} 位\n献祭重生 ${a.totalReborn} 次 / 永久光翼 ${a.foreverWings} 个 / 普通光翼 ${a.commonWings} 个`)
    } catch (err) {
      return this.reply(`光遇王国日记查询失败：${err.message}`)
    }
  }
}
