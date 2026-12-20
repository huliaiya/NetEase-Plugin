import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 插件根按本文件位置反推，不跟 process.cwd() 走：
// 调试脚本可能从任意目录 import，写错 cwd 会让配置和数据落到别处。
const PluginPath = path.resolve(fileURLToPath(import.meta.url), '../..')
const PluginData = path.join(PluginPath, 'data')
const PluginName = 'NetEase-Plugin'

export { PluginPath, PluginData, PluginName }
