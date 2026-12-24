import authStore from '../utils/authStore.js'
import { replyCard } from '../utils/card.js'

export class NetEaseBind extends plugin {
  constructor () {
    super({
      name: '网易_绑定',
      dsc: '网易游戏账号绑定',
      event: 'message',
      priority: 100,
      rule: [
        { reg: '^#绑定网易$', fnc: 'bindHelp' },
        { reg: '^#绑定网易\\s+(\\S+)(?:\\s+(\\S+))?$', fnc: 'bind' },
        { reg: '^#我的网易$', fnc: 'list' },
        { reg: '^#切换网易\\s*(\\d+)$', fnc: 'switch' },
        { reg: '^#删除网易\\s*(\\d+)$', fnc: 'remove' }
      ]
    })
  }

  bindHelp () {
    return replyCard(this.e, (msg) => this.reply(msg), {
      title: '绑定网易',
      tag: '绑定网易',
      lines: ['发 #绑定网易 <roleId> [昵称] 绑定游戏角色。', 'roleId 从网易大神战绩页抓包获取，见 README。']
    })
  }

  async bind (e) {
    const m = String(e.msg).match(/^#绑定网易\s+(\S+)(?:\s+(\S+))?/)
    const roleId = m?.[1]
    const nickname = m?.[2] || ''
    if (!roleId) return this.bindHelp()
    const count = authStore.addBinding(e.user_id, { roleId, uid: '', nickname, avatar: '' })
    return replyCard(e, (msg) => this.reply(msg), {
      title: '绑定成功',
      tone: 'ok',
      tag: '绑定网易',
      lines: [`已绑定第 ${count} 个游戏角色（roleId: ${roleId}）。`, '发 #我的网易 查看，#切换网易 <序号> 切换。']
    })
  }

  async list (e) {
    const qq = String(e.user_id)
    const list = authStore.listBindings(qq)
    if (!list.length) {
      return replyCard(e, (msg) => this.reply(msg), {
        title: '我的网易',
        tone: 'warn',
        tag: '我的网易',
        lines: ['你还没绑定游戏角色。', '发 #绑定网易 <roleId> 开始。']
      })
    }
    const roles = list.map((b, i) => ({
      index: i + 1,
      name: b.nickname || b.roleId,
      game: b.game || '',
      current: authStore.currentIndexOf(qq, authStore.bindingGameKey(b)) === i
    }))
    if (e?.runtime?.render) {
      try {
        await e.runtime.render('NetEase-Plugin', 'bind/list', { roles, roleCount: list.length, imgType: 'png' })
        return true
      } catch (err) {
        globalThis.logger?.warn?.(`[我的网易] 渲染失败，回退文字：${err?.message || err}`)
      }
    }
    const lines = list.map((b, i) => `${i + 1}. ${b.nickname || b.roleId}${b.game ? ` [${b.game}]` : ''}${roles[i].current ? '（当前）' : ''}`)
    return this.reply(`你的游戏角色：\n${lines.join('\n')}`)
  }

  async switch (e) {
    const m = String(e.msg).match(/^#切换网易\s*(\d+)/)
    const idx = Number(m?.[1]) - 1
    const b = authStore.switchBinding(e.user_id, idx)
    if (!b) {
      return replyCard(e, (msg) => this.reply(msg), {
        title: '切换失败',
        tone: 'fail',
        tag: '切换网易',
        lines: ['序号无效，发 #我的网易 看列表。']
      })
    }
    const name = b.nickname || b.roleId
    if (e?.runtime?.render) {
      try {
        await e.runtime.render('NetEase-Plugin', 'bind/switched', { name, game: b.game || '', imgType: 'png' })
        return true
      } catch (err) {
        globalThis.logger?.warn?.(`[切换网易] 渲染失败，回退文字：${err?.message || err}`)
      }
    }
    return this.reply(`已切换到 ${name}${b.game ? `（${b.game}）` : ''}`)
  }

  async remove (e) {
    const m = String(e.msg).match(/^#删除网易\s*(\d+)/)
    const idx = Number(m?.[1]) - 1
    if (!authStore.removeBinding(e.user_id, idx)) {
      return replyCard(e, (msg) => this.reply(msg), {
        title: '删除失败',
        tone: 'fail',
        tag: '删除网易',
        lines: ['序号无效，发 #我的网易 看列表。']
      })
    }
    return replyCard(e, (msg) => this.reply(msg), {
      title: '已删除',
      tone: 'ok',
      tag: '删除网易',
      lines: ['已删除该角色。']
    })
  }
}
