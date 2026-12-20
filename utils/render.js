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

export default { toText }
