import fs from 'node:fs'
import path from 'node:path'
import { PluginData } from '#components'

/**
 * 多个角色各自的模板图，左右拼成一张图发出。
 * @param {object} e 消息事件
 * @param {Array<{tpl:string, data:object}>} parts 每个角色一份模板 + 数据
 */
export async function renderSideBySide (e, parts) {
  const dir = path.join(PluginData, 'compose_tmp')
  fs.mkdirSync(dir, { recursive: true })
  const imgs = []
  for (let i = 0; i < parts.length; i++) {
    const file = path.join(dir, `part_${Date.now()}_${i}.png`)
    await e.runtime.render('NetEase-Plugin', parts[i].tpl, { ...parts[i].data, imgType: 'png', path: file }, { retType: 'base64' })
    imgs.push('data:image/png;base64,' + fs.readFileSync(file).toString('base64'))
    try { fs.unlinkSync(file) } catch {}
  }
  await e.runtime.render('NetEase-Plugin', 'compose/side', { imgs, imgType: 'png' })
  return true
}

export default { renderSideBySide }
