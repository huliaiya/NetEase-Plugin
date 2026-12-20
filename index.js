// TRSS-Yunzai 只扫插件目录第一层的 *.js，或存在 index.js 时只加载 index.js。
// 所以在这里手动导出 apps 下所有功能类，不依赖框架递归扫描。
import { PluginName } from '#components'
import { NetEaseBind } from './apps/bind.js'
import { NetEaseStats } from './apps/stats.js'
import { NetEaseHelp } from './apps/help.js'
import { NetEaseLogin } from './apps/login.js'
import { NetEaseSky } from './apps/sky.js'
import { NetEaseCheckin } from './apps/checkin.js'
import { NetEaseProfile } from './apps/profile.js'

const apps = [NetEaseBind, NetEaseStats, NetEaseHelp, NetEaseLogin, NetEaseSky, NetEaseCheckin, NetEaseProfile]

// 更新模块依赖框架的 other/update.js，单独加载，失败不影响其它功能
try {
  const { NetEaseUpdate } = await import('./apps/update.js')
  apps.push(NetEaseUpdate)
} catch (error) {
  globalThis.logger?.warn?.(`[${PluginName}] 更新模块加载失败（不影响其它功能）：${error?.message || error}`)
}

export { apps }
