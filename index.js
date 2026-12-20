// TRSS-Yunzai 只扫插件目录第一层的 *.js，或存在 index.js 时只加载 index.js。
// 所以在这里手动导出 apps 下所有功能类，不依赖框架递归扫描。
import { NetEaseBind } from './apps/bind.js'
import { NetEaseStats } from './apps/stats.js'
import { NetEaseHelp } from './apps/help.js'
import { NetEaseLogin } from './apps/login.js'

const apps = [NetEaseBind, NetEaseStats, NetEaseHelp, NetEaseLogin]

export { apps }
