import puppeteer from '../../../lib/puppeteer/puppeteer.js'

/** 无消息事件时的截图渲染（如定时任务发群） */
export async function renderImage (tpl, params = {}) {
  const parts = String(tpl).split('/').filter(Boolean)
  const resPath = '../../../' + '../'.repeat(parts.length) + 'plugins/NetEase-Plugin/resources/'
  const data = {
    ...params,
    _plugin: 'NetEase-Plugin',
    saveId: params.saveId || parts[parts.length - 1],
    tplFile: `./plugins/NetEase-Plugin/resources/${parts.join('/')}.html`,
    pluResPath: resPath,
    _res_path: resPath,
    sys: { scale: 1 },
    imgType: 'png'
  }
  return puppeteer.screenshot(`NetEase-Plugin/${parts.join('/')}`, data)
}

export default { renderImage }
