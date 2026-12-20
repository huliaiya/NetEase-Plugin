import { PluginName } from '#components'

/**
 * 插件自身更新（#网易更新 / #网易更新日志）。
 * 包一层云崽自带的更新模块：它按插件目录 git pull 并维护更新记录。
 * 框架模块缺失时 index.js 的 try 会跳过本文件，不影响其它功能。
 */
export class NetEaseUpdate extends plugin {
  constructor () {
    super({
      name: '网易_更新',
      dsc: '调用云崽自带更新模块进行插件更新',
      event: 'message',
      priority: 5010,
      rule: [
        { reg: '^#网易(插件)?(强制)?更新$', fnc: 'update', permission: 'master' },
        { reg: '^#网易(插件)?更新(日志|记录)$', fnc: 'update_log', permission: 'master' }
      ]
    })
  }

  async update (e) {
    if (e.at && !e.atme) return
    const { update } = await import('../../other/update.js')
    e.msg = `#${e.msg.includes('强制') ? '强制' : ''}更新${PluginName}`
    const up = new update(e)
    up.e = e
    return up.update()
  }

  async update_log () {
    const { update } = await import('../../other/update.js')
    const up = new update()
    up.e = this.e
    up.reply = this.reply
    if (await up.getPlugin(PluginName)) {
      this.e.reply(await up.getLog(PluginName))
    }
    return true
  }
}
