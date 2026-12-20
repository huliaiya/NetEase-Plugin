import Config from '#components/Config.js'
import { fetchRandomBg } from '../utils/randomBg.js'

const HELP_GROUPS = [
  {
    title: '扫码登录',
    items: [
      { cmd: '#网易扫码', desc: '生成二维码登录' },
      { cmd: '#网易扫码确认', desc: '扫码后确认' },
      { cmd: '#网易登录状态', desc: '查看登录配置' }
    ]
  },
  {
    title: '账号绑定',
    items: [
      { cmd: '#绑定网易 <roleId> [昵称]', desc: '绑定游戏角色' },
      { cmd: '#我的网易', desc: '查看绑定列表' },
      { cmd: '#切换网易 <序号>', desc: '切换当前角色' },
      { cmd: '#删除网易 <序号>', desc: '删除绑定' }
    ]
  },
  {
    title: '数据查询',
    items: [
      { cmd: '#网易战绩 / #网易赛季', desc: '赛季战绩' },
      { cmd: '#网易周报', desc: '周报数据' },
      { cmd: '#网易好友', desc: '好友数据' }
    ]
  },
  {
    title: '主人指令',
    items: [
      { cmd: '#网易设置 <字段> <值>', desc: '配置凭据（一般自动完成）' },
      { cmd: '#网易更新 / #网易更新日志', desc: '插件更新' },
      { cmd: '#网易帮助', desc: '本帮助' }
    ]
  }
]

const HELP_TEXT = `网易游戏插件帮助
【扫码登录】
#网易扫码  生成二维码登录
#网易扫码确认  扫码后确认
#网易登录状态  查看登录配置
【账号绑定】
#绑定网易 <roleId> [昵称]  绑定游戏角色
#我的网易  查看绑定列表
#切换网易 <序号>  切换当前角色
#删除网易 <序号>  删除绑定
【数据查询】
#网易战绩 / #网易赛季  赛季战绩
#网易周报  周报数据
#网易好友  好友数据
【主人指令】
#网易设置 <字段> <值>  配置凭据
#网易更新 / #网易更新日志  插件更新
#网易帮助  本帮助`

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

  async help (e) {
    try {
      if (e?.runtime?.render) {
        const bgUrl = await fetchRandomBg()
        await e.runtime.render('NetEase-Plugin', 'help/index', { groups: HELP_GROUPS, bgUrl })
        return true
      }
    } catch (err) {
      globalThis.logger?.warn?.(`[网易帮助] 渲染失败，回退文字：${err?.message || err}`)
    }
    return this.reply(HELP_TEXT)
  }

  setConfig (e) {
    const m = String(e.msg).match(/^#网易设置\s+(\S+)\s+(\S+)/)
    const field = FIELDS[(m?.[1] || '').toLowerCase()]
    if (!field) return this.reply(`可设置：${Object.keys(FIELDS).join(' / ')}\n用法：#网易设置 <字段> <值>`)
    Config.modify('config', field, m[2])
    return this.reply(`已保存 ${m[1]}。`)
  }
}
