import Config from '#components/Config.js'
import { fetchRandomBg } from '../utils/randomBg.js'
import { replyCard } from '../utils/card.js'

const HELP_GROUPS = [
  {
    title: '扫码登录',
    items: [
      { cmd: '#网易登录', desc: '扫码登录，自动轮询+绑定角色' },
      { cmd: '#网易全局登录', desc: '主人扫码登录全局账号（插件全局凭据用它）' },
      { cmd: '#网易登录状态', desc: '查看登录与绑定状态' },
      { cmd: '#网易退出', desc: '退出登录，清除凭据与绑定角色' }
    ]
  },
  {
    title: '账号绑定',
    items: [
      { cmd: '#绑定网易 <roleId> [昵称]', desc: '绑定游戏角色' },
      { cmd: '#我的网易', desc: '查看绑定列表' },
      { cmd: '#切换网易 <序号>', desc: '切换当前角色' },
      { cmd: '#删除网易 <序号>', desc: '删除绑定' },
      { cmd: '#大神主页 [uid]', desc: '大神主页资料卡' }
    ]
  },
  {
    title: '蛋仔查询',
    items: [
      { cmd: '#蛋仔战绩', desc: '蛋仔赛季战绩' },
      { cmd: '#蛋仔周报', desc: '蛋仔周报数据' },
      { cmd: '#蛋仔好友', desc: '蛋仔好友数据' }
    ]
  },
  {
    title: '光遇查询',
    items: [
      { cmd: '#光遇王国日记', desc: '我的王国日记' }
    ]
  },
  {
    title: '每日签到',
    items: [
      { cmd: '#网易签到', desc: '一键签到账号下所有游戏（蛋仔 + 光遇）' },
      { cmd: '#蛋仔签到', desc: '蛋仔派对圈子签到' },
      { cmd: '#光遇签到', desc: '光·遇圈子签到' }
    ]
  },
  {
    title: '充值活动',
    items: [
      { cmd: '#蛋仔充值活动', desc: '蛋仔派对充值活动页截图' },
      { cmd: '#光遇充值活动', desc: '光·遇充值活动页截图' },
      { cmd: '#充值活动<游戏>', desc: '任意游戏，如 #充值活动第五人格' },
      { cmd: '#充值活动', desc: '查看可查游戏列表' }
    ]
  },
  {
    title: '主人指令',
    items: [
      { cmd: '#网易设置 <字段> <值>', desc: '配置凭据（一般自动完成）' },
      { cmd: '#网易更新 / #网易更新日志', desc: '插件更新' }
    ]
  },
  {
    title: '其它',
    items: [
      { cmd: '#网易帮助', desc: '查看本帮助（所有人可用）' },
      { cmd: '#签名服务状态', desc: '查看签名服务运行状态' },
    ]
  }
]

const HELP_TEXT = (() => {
  const lines = ['网易游戏插件帮助']
  for (const g of HELP_GROUPS) {
    lines.push(`【${g.title}】`)
    for (const it of g.items) lines.push(`${it.cmd}  ${it.desc}`)
  }
  return lines.join('\n')
})()

const FIELDS = {
  gltoken: 'dashen.glToken',
  gluid: 'dashen.glUid',
  gldeviceid: 'dashen.glDeviceId',
  skytoken: 'skyToken'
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
        const bgUrl = Config.get('config', 'randomBg', true) !== false ? await fetchRandomBg() : ''
        await e.runtime.render('NetEase-Plugin', 'help/index', { groups: HELP_GROUPS, bgUrl, imgType: 'jpeg', quality: 100 })
        return true
      }
    } catch (err) {
      globalThis.logger?.warn?.(`[网易帮助] 渲染失败，回退文字：${err?.message || err}`)
    }
    return this.reply(HELP_TEXT)
  }

  async setConfig (e) {
    const m = String(e.msg).match(/^#网易设置\s+(\S+)\s+(\S+)/)
    const field = FIELDS[(m?.[1] || '').toLowerCase()]
    if (!field) {
      return replyCard(e, (msg) => this.reply(msg), {
        title: '网易设置',
        tone: 'warn',
        tag: '网易设置',
        lines: [`可设置：${Object.keys(FIELDS).join(' / ')}`, '用法：#网易设置 <字段> <值>']
      })
    }
    Config.modify('config', field, m[2])
    return replyCard(e, (msg) => this.reply(msg), {
      title: '设置已保存',
      tone: 'ok',
      tag: '网易设置',
      lines: [`已保存 ${m[1]}。`]
    })
  }
}
