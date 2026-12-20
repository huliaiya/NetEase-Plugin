import authStore from '../utils/authStore.js'
import { fetchSkyDiary } from '../utils/skyDiary.js'
import { renderSideBySide } from '../utils/multiRender.js'

function skyBindings (e) {
  const qq = String(e.user_id)
  const list = authStore.listBindings(qq)
  const idxs = []
  list.forEach((b, i) => {
    if (String(b.appKey || '').toLowerCase() === 'ma75') idxs.push(i)
  })
  return idxs.map(i => authStore.getBinding(qq, i))
}

function diaryText (data) {
  const a = data.achieve
  return `我的王国日记\n${data.header.nick} 来到光之国的第 ${data.header.days} 天\n在线飞行 ${a.totalLogin} 天 / 毕业季节 ${a.totalSeasonFinished} 个 / 星光密友 ${a.totalAddFriend} 位\n献祭重生 ${a.totalReborn} 次 / 永久光翼 ${a.foreverWings} 个 / 普通光翼 ${a.commonWings} 个`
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
      const bindings = skyBindings(e)
      if (!bindings.length) throw new Error('你还没绑定光·遇角色，发 #网易登录 扫码后会自动绑定。')
      const datas = []
      const errs = []
      for (const b of bindings) {
        try {
          datas.push(await fetchSkyDiary(b, b._creds))
        } catch (err) {
          errs.push(`${b.nickname || b.roleId}: ${err.message}`)
        }
      }
      if (!datas.length) throw new Error(errs[0] || '查询失败')
      if (e?.runtime?.render) {
        try {
          if (datas.length > 1) {
            await renderSideBySide(e, datas.map(d => ({ tpl: 'sky/diary', data: d })))
          } else {
            await e.runtime.render('NetEase-Plugin', 'sky/diary', { ...datas[0], imgType: 'png' })
          }
          return true
        } catch (renderErr) {
          globalThis.logger?.warn?.(`[光遇王国日记] 渲染失败，回退文字：${renderErr?.message || renderErr}`)
        }
      }
      return this.reply(datas.map(diaryText).join('\n\n'))
    } catch (err) {
      return this.reply(`光遇王国日记查询失败：${err.message}`)
    }
  }
}
