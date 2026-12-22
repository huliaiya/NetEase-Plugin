import { update as Update } from '../../other/update.js'
import { PluginName } from '#components'

/**
 * 插件更新（`#网易更新` / `#网易更新日志`），复用云崽自带的 other/update.js：
 * 由框架按插件目录做 git 更新并维护更新记录，这里只负责把指令转成它认的 `#更新<插件名>`。
 * 某些衍生框架没有 other/update.js 时，index.js 会捕获加载失败并跳过本文件，不影响其他功能。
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
    e.msg = `#${e.msg.includes('强制') ? '强制' : ''}更新${PluginName}`
    const up = new Update(e)
    up.e = e
    return up.update()
  }

  async update_log () {
    const updater = new Update()
    updater.e = this.e
    updater.reply = this.reply
    if (await updater.getPlugin(PluginName)) {
      this.e.reply(await updater.getLog(PluginName))
    }
    return true
  }
}
