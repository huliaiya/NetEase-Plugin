import authStore from '../utils/authStore.js'
import Config from '#components/Config.js'
import { appPost, signerSession } from '../utils/appApi.js'
import { replyCard } from '../utils/card.js'

const USER_DETAIL_URL = 'https://god.gameyw.netease.com/v1/app/user/userDetail'

function fmtTime (ts) {
  if (!ts) return ''
  const d = new Date(Number(ts))
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
}

export class NetEaseProfile extends plugin {
  constructor () {
    super({
      name: '网易_大神主页',
      dsc: '网易大神主页资料卡',
      event: 'message',
      priority: 110,
      rule: [
        { reg: '^#大神主页(?:\\s*(\\S+))?$', fnc: 'profile' }
      ]
    })
  }

  async profile (e) {
    try {
      const m = String(e.msg || '').match(/^#大神主页(?:\s*(\S+))?/)
      const creds = authStore.getCreds(e.user_id) || {}
      const globalCreds = Config.get('config', 'dashen', {}) || {}
      let uid = m?.[1] || globalCreds.glUid || ''
      if (!uid) {
        const sess = await signerSession()
        uid = sess?.uid || creds.glUid || ''
      }
      if (!uid) {
        return replyCard(e, (msg) => this.reply(msg), {
          title: '大神主页',
          tone: 'warn',
          tag: '大神主页',
          lines: ['还没有大神账号信息，请先发 #网易登录 扫码。']
        })
      }
      const json = await appPost(USER_DETAIL_URL, { uid })
      if (json?.code !== 200 || !json.result?.user) {
        return replyCard(e, (msg) => this.reply(msg), {
          title: '查询失败',
          tone: 'fail',
          tag: '大神主页',
          lines: [`大神主页查询失败：${json?.errmsg || json?.code || '未知错误'}`]
        })
      }
      const { user, record = {}, appRoles = [] } = json.result
      const data = {
        user: {
          uid: user.uid,
          nick: user.nick || '未知',
          icon: user.icon || '',
          intro: user.intro || '',
          createText: fmtTime(user.createTime)
        },
        record: {
          followerCount: record.followerCount ?? 0,
          followingCount: record.followingCount ?? 0,
          likeCount: record.likeCount ?? 0,
          squareCount: record.squareCount ?? 0,
          roleCount: record.roleCount ?? appRoles.length
        },
        roles: (appRoles || []).map(r => ({
          icon: r.icon || '',
          game: r.game || r.appKey || '',
          nick: r.nick || r.roleId || '',
          serverName: r.serverName || '',
          level: r.roleLevelStr || r.level || ''
        }))
      }
      if (e?.runtime?.render) {
        try {
          await e.runtime.render('NetEase-Plugin', 'profile/index', { ...data, imgType: 'png' })
          return true
        } catch (err) {
          globalThis.logger?.warn?.(`[大神主页] 渲染失败，回退文字：${err?.message || err}`)
        }
      }
      const lines = [
        `大神主页：${data.user.nick}（${data.user.uid}）`,
        `粉丝 ${data.record.followerCount} · 关注 ${data.record.followingCount} · 获赞 ${data.record.likeCount} · 角色 ${data.record.roleCount} · 圈子 ${data.record.squareCount}`
      ]
      for (const r of data.roles) {
        lines.push(`· ${r.game} ${r.nick}${r.serverName ? `（${r.serverName}）` : ''}${r.level ? ` Lv.${r.level}` : ''}`)
      }
      return this.reply(lines.join('\n'))
    } catch (err) {
      return replyCard(e, (msg) => this.reply(msg), {
        title: '查询失败',
        tone: 'fail',
        tag: '大神主页',
        lines: [`大神主页查询失败：${err.message}`]
      })
    }
  }
}
