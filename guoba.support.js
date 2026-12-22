import { Config } from '#components'
import authStore from './utils/authStore.js'

// 锅巴面板里要打码的敏感字段（用 InputPassword，且快照时返回掩码）
const SECRET_FIELDS = ['cookie', 'reportToken', 'glToken', 'glUid', 'glDeviceId']

function mask (value) {
  const text = value == null ? '' : String(value)
  if (!text) return ''
  if (text.length <= 10) return text
  return `${text.slice(0, 6)}...${text.slice(-4)}`
}

function accountRows () {
  return authStore.listAccounts().map(u => {
    const roles = (u.list || []).map(b => `${b.game || ''} ${b.nickname || b.roleId}`.trim()).join('；')
    return {
      orig: u.qq,
      owner: u.qq,
      roles: roles || '（无绑定角色）',
      loginAt: u.creds?.loginAt ? new Date(u.creds.loginAt).toLocaleString('zh-CN', { hour12: false }) : '—'
    }
  })
}

function snapshot () {
  const cfg = Config.get('config') || {}
  const dashen = { ...(cfg.dashen || {}) }
  for (const key of SECRET_FIELDS) dashen[key] = mask(dashen[key])
  return { config: { ...cfg, dashen, skyToken: mask(cfg.skyToken || '') }, dashen, bindings: { accounts: accountRows() } }
}

const numberField = (field, label, extra = {}) => ({
  field,
  label,
  component: 'InputNumber',
  componentProps: extra.props || {},
  ...(extra.help ? { bottomHelpMessage: extra.help } : {})
})

export function supportGuoba () {
  const accountCount = authStore.listAccounts().length
  const dash = Config.get('config', 'dashen', {}) || {}
  const globalLoginText = dash.glUid ? `全局登录：已设置（UID ${mask(dash.glUid)}）` : '全局登录：未设置（发 #网易全局登录 扫码设置）'
  return {
    pluginInfo: {
      name: '网易游戏插件',
      title: '网易游戏插件',
      author: 'huli',
      description: '网易大神战绩 / 赛季 / 周报 / 好友查询',
      isV3: true,
      isV2: false
    },
    configInfo: {
      schemas: [
        { component: 'SOFT_GROUP_BEGIN', label: '基础设置' },
        {
          field: 'config.gameId',
          label: '默认游戏',
          bottomHelpMessage: '网易大神内部游戏标识；蛋仔相关指令固定 u5，光·遇指令固定 ma75，此项只作通用接口的兜底默认值。',
          component: 'Select',
          componentProps: {
            options: [
              { label: '蛋仔派对（u5）', value: 'u5' },
              { label: '光·遇（ma75）', value: 'ma75' }
            ]
          }
        },
        {
          field: 'config.server',
          label: '区服',
          component: 'Input',
          componentProps: { placeholder: '1' }
        },
        {
          field: 'config.cacheMinutes',
          label: '数据缓存分钟',
          bottomHelpMessage: '同一角色查询结果缓存多久，避免频繁打接口。',
          component: 'InputNumber',
          componentProps: { min: 0, max: 1440 }
        },
        {
          field: 'config.defaultIndex',
          label: '默认角色序号',
          bottomHelpMessage: '查谁：绑定表里的第几个角色，0 = 第一个。',
          component: 'InputNumber',
          componentProps: { min: 0 }
        },

        { component: 'SOFT_GROUP_BEGIN', label: '显示与条数' },
        numberField('config.trendMaxPoints', '段位趋势点数上限', {
          props: { min: 2, max: 14, step: 1 },
          help: '段位趋势最多显示最近几个段位点，超过从最早的低段位开始丢。'
        }),
        numberField('config.reviewLimit', '派对回顾条数', { props: { min: 1, max: 30, step: 1 } }),
        numberField('config.rankLimit', '好友段位排名条数', { props: { min: 1, max: 30, step: 1 } }),
        numberField('config.matchLimit', '好友赛况条数', { props: { min: 1, max: 20, step: 1 } }),
        numberField('config.friendListHeight', '好友列表可视高度(px)', {
          props: { min: 160, max: 2000, step: 88 },
          help: '好友数据图三块列表的高度；512 = 6 行（每行 72px + 间距 16px）。'
        }),
        numberField('config.rechargeCacheMinutes', '充值活动截图缓存(分钟)', {
          props: { min: 0, max: 1440, step: 1 },
          help: '#蛋仔充值活动 截图结果缓存多久，0 = 每次重新截图。'
        }),
        {
          field: 'config.randomBg',
          label: '随机背景图',
          bottomHelpMessage: '战绩图 / 帮助图使用随机背景图；关闭则用默认渐变背景。',
          component: 'Switch',
          componentProps: {}
        },

        { component: 'SOFT_GROUP_BEGIN', label: '登录凭据' },
        {
          component: 'Divider',
          label: '推荐用 #网易登录 扫码登录，下面会自动填。手动填仅备用。'
        },
        {
          field: 'dashen.reportToken',
          label: '战绩 token',
          bottomHelpMessage: '扫码后自动保存，一般不用手填。',
          component: 'InputPassword'
        },
        {
          field: 'dashen.dts',
          label: '数据日期 (dts)',
          component: 'Input',
          componentProps: { placeholder: '20261207' }
        },
        {
          field: 'dashen.glUid',
          label: '用户 UID',
          component: 'InputPassword'
        },
        {
          field: 'dashen.cookie',
          label: '登录 Cookie',
          component: 'InputPassword'
        },
        {
          field: 'dashen.glToken',
          label: 'gl-token',
          bottomHelpMessage: '登录态会话 token（app 登录后请求头里的 gl-token）。',
          component: 'InputPassword'
        },
        {
          field: 'config.skyToken',
          label: '光·遇王国日记 token',
          bottomHelpMessage: '王国日记 token 已按角色通过签名服务自动获取，无需手填；此项仅作签名服务不可用时的兜底。也可发 #网易设置 skytoken <token>。',
          component: 'InputPassword'
        },

        { component: 'SOFT_GROUP_BEGIN', label: '签名服务' },
        {
          field: 'config.appSignerUrl',
          label: '签名服务地址',
          bottomHelpMessage: '手机端「大神签名服务」App 的 HTTP 地址，如 http://192.168.1.6:18801（浏览器打开可看状态页与日志）。',
          component: 'Input',
          componentProps: { placeholder: 'http://192.168.1.6:18801' }
        },

        { component: 'SOFT_GROUP_BEGIN', label: '自动签到' },
        {
          field: 'config.autoCheckin',
          label: '每日自动签到',
          bottomHelpMessage: '每天到点自动签到（蛋仔派对 + 光·遇），需要签名服务已配置会话；默认开启。',
          component: 'Switch',
          componentProps: {}
        },
        {
          field: 'config.autoCheckinTime',
          label: '自动签到时间',
          bottomHelpMessage: '24 小时制 HH:MM，按服务器本地时间，默认 08:00。',
          component: 'Input',
          componentProps: { placeholder: '08:00' }
        },
        {
          field: 'config.autoCheckinNotify',
          label: '签到结果发群',
          bottomHelpMessage: '自动签到完成后把结果图发到群里（成功领了什么 / 失败原因都会列）。',
          component: 'Switch',
          componentProps: {}
        },
        {
          field: 'config.autoCheckinNotifyGroup',
          label: '通知群号',
          bottomHelpMessage: '要发签到结果图的群，下拉选机器人的群（可搜索），留空则不发。',
          component: 'GSelectGroup',
          componentProps: { single: true, placeholder: '选择通知群' }
        },

        { component: 'SOFT_GROUP_BEGIN', label: '账号管理' },
        {
          component: 'Divider',
          label: globalLoginText
        },
        {
          field: 'bindings.accounts',
          label: `已登录账号（共 ${accountCount} 个）`,
          helpMessage: [
            '修改「归属人 QQ」并保存：该账号的登录凭据和绑定角色转给新 QQ；目标 QQ 已有账号时合并角色。',
            '删除整行并保存：清除该 QQ 的登录凭据与全部绑定角色（等同 #网易退出）。'
          ],
          component: 'GSubForm',
          componentProps: {
            multiple: true,
            modalProps: { title: '已登录账号' },
            style: 'margin-left: clamp(0px, calc((100vw - 768px) * 1000), 160px)',
            schemas: [
              { field: 'owner', label: '归属人 QQ', component: 'Input', required: true, componentProps: { placeholder: 'QQ 号' } },
              { field: 'orig', label: '原归属人', component: 'Input', componentProps: { disabled: true } },
              { field: 'roles', label: '绑定角色', component: 'Input', componentProps: { disabled: true } },
              { field: 'loginAt', label: '登录时间', component: 'Input', componentProps: { disabled: true } }
            ]
          }
        },

        { component: 'SOFT_GROUP_BEGIN', label: '高级' },
        {
          field: 'dashen.glVersion',
          label: '客户端版本',
          component: 'Input',
          componentProps: { placeholder: '4.28.0' }
        },
        {
          field: 'dashen.glClientType',
          label: '客户端类型',
          component: 'Input',
          componentProps: { placeholder: '50' }
        },
        {
          field: 'dashen.glSource',
          label: '登录来源',
          component: 'Input',
          componentProps: { placeholder: 'URS' }
        },
        {
          field: 'dashen.glDeviceId',
          label: '设备 ID',
          component: 'InputPassword'
        }
      ],
      getConfigData () {
        return snapshot()
      },
      setConfigData (data, { Result } = {}) {
        const numeric = new Set(['cacheMinutes', 'defaultIndex', 'trendMaxPoints', 'reviewLimit', 'rankLimit', 'matchLimit', 'friendListHeight', 'rechargeCacheMinutes'])
        for (const [key, rawValue] of Object.entries(data || {})) {
          let value = rawValue
          // 掩码值 = 用户没改，跳过不写
          if (typeof value === 'string' && value.includes('...')) continue
          const [group, ...rest] = key.split('.')
          const field = rest.join('.')
          if (!field) continue
          if (group === 'config') {
            if (field === 'randomBg' || field === 'autoCheckin' || field === 'autoCheckinNotify') value = value === true || value === 'true' || value === 1 || value === '1'
            else if (numeric.has(field)) value = Math.max(0, Number(value) || 0)
            else if (field === 'appSignerUrl') value = String(value || '').trim().replace(/\/+$/, '')
            else if (field === 'autoCheckinNotifyGroup') {
              if (Array.isArray(value)) value = value[0]
              value = String(value ?? '').trim()
            }
            else if (field === 'autoCheckinTime') value = /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(value || '').trim()) ? String(value).trim() : '08:00'
            else if (field === 'gameId') value = value === 'ma75' ? 'ma75' : 'u5'
            Config.modify('config', field, value)
          } else if (group === 'dashen') {
            Config.modify('config', `dashen.${field}`, value)
          } else if (group === 'bindings' && field === 'accounts') {
            authStore.applyAccountEdits(value)
          }
        }
        return Result?.ok?.({}, '已保存') ?? {}
      }
    }
  }
}
