import Config from '#components/Config.js'

const HELP = `网易游戏插件帮助
#网易扫码                  扫码登录（网页协议）
#网易扫码确认              扫码后确认登录
#网易登录状态              查看登录配置
#网易更新 / #网易更新日志  插件更新（主人）
#绑定网易 <roleId> [昵称]  绑定游戏角色
#我的网易                  查看已绑定
#切换网易 <序号>           切换当前角色
#删除网易 <序号>           删除绑定
#网易战绩 / #网易赛季      查询赛季战绩
#网易周报                  查询周报数据
#网易好友                  查询好友数据
#网易设置 glToken <值>     配置登录态 token（主人）
#网易设置 glUid <值>       配置 uid（主人）
#网易设置 glDeviceId <值>  配置设备ID（主人）
#网易帮助                  本帮助`

const FIELDS = {
  gltoken: 'dashen.glToken',
  gluid: 'dashen.glUid',
  gldeviceid: 'dashen.glDeviceId'
}

export class NetEaseHelp extends plugin {
  constructor () {
    super({
      name: '网易_帮助',
      dsc: '网易游戏插件帮助',
      event: 'message',
      priority: 120,
      rule: [
        { reg: '^#网易帮助$', fnc: 'help' },
        { reg: '^#网易设置\\s+(\\S+)\\s+(\\S+)$', fnc: 'setConfig', permission: 'master' }
      ]
    })
  }

  help () {
    return this.reply(HELP)
  }

  setConfig (e) {
    const m = String(e.msg).match(/^#网易设置\s+(\S+)\s+(\S+)/)
    const field = FIELDS[(m?.[1] || '').toLowerCase()]
    if (!field) return this.reply(`可设置：${Object.keys(FIELDS).join(' / ')}\n用法：#网易设置 <字段> <值>`)
    Config.modify('config', field, m[2])
    return this.reply(`已保存 ${m[1]}。`)
  }
}
