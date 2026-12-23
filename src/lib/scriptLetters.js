// A script's lines as one long run of letters, for the letters background.
const plain = new WeakMap() // line -> its text; a line that is edited is a new object, so this never goes stale
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function textOf(line) {
  let t = plain.get(line)
  if (t === undefined) {
    t = String(line.text || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&(?:#(\d+)|(\w+));/g, (all, code, name) => (code ? String.fromCodePoint(+code) : NAMED[name] || all))
      .replace(/\s+/g, ' ')
      .trim()
      .normalize('NFC')
    plain.set(line, t)
  }
  return t
}

// The first `most` letters: a script longer than the window has no use for the rest.
export function scriptLetters(script, most) {
  const parts = []
  let length = 0
  for (const section of (script && script.sections) || []) {
    for (const line of section.lines || []) {
      const t = textOf(line)
      if (!t) continue
      parts.push(t)
      length += t.length + 1
      if (length > most) return parts.join(' ').slice(0, most)
    }
  }
  return parts.join(' ')
}
