/**
 * 通用消息卡片：优先渲染成图片，渲染不可用或失败时回退文字。
 * lines 支持字符串（按 \n 拆行）或 { text, tone }，tone 可选 ok / fail / warn / muted / mono。
 */
export async function replyCard (e, reply, { title, lines = [], tip = '', tone = '', tag = '网易' } = {}) {
  const rows = (Array.isArray(lines) ? lines : [lines])
    .filter(line => line != null && line !== '')
    .flatMap(line => typeof line === 'string' ? line.split('\n') : [line])
    .map(line => typeof line === 'string' ? { text: line, tone: '' } : { text: String(line.text ?? ''), tone: line.tone || '' })
    .filter(row => row.text !== '')
  if (e?.runtime?.render) {
    try {
      await e.runtime.render('NetEase-Plugin', 'common/message', { title, lines: rows, tip, tone, imgType: 'png' })
      return true
    } catch (err) {
      globalThis.logger?.warn?.(`[${tag}] 渲染失败，回退文字：${err?.message || err}`)
    }
  }
  return reply([title, ...rows.map(row => row.text), tip].filter(Boolean).join('\n'))
}

export default { replyCard }
