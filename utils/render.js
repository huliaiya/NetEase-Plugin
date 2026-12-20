const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

function rows (data) {
  if (Array.isArray(data)) return data.map((item, i) => [String(i + 1), typeof item === 'object' ? Object.values(item).join(' / ') : String(item)])
  if (data && typeof data === 'object') return Object.entries(data).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)])
  return [[String(data ?? '')]]
}

export function toText (title, data, { numbered = false } = {}) {
  const lines = [title]
  for (const [a, b] of rows(data)) {
    lines.push(numbered ? `${a}. ${a === b ? b : `${a}  ${b}`}` : `${a}  ${b}`)
  }
  return lines.join('\n')
}

export function toHtml (title, data) {
  const body = rows(data).map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;font-family:sans-serif;background:#f6f7fb;color:#222;padding:24px}
  h1{font-size:22px;margin:0 0 16px}table{width:100%;border-collapse:collapse;background:#fff;border-radius:12px;overflow:hidden}
  td{padding:12px 16px;border-bottom:1px solid #eee;font-size:15px}td:first-child{color:#888;width:32%}
  </style></head><body><h1>${esc(title)}</h1><table>${body}</table></body></html>`
}

export default { toText, toHtml }
