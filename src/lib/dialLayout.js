import { lineWordCount, sectionTimecodes } from './timecode.js'

// The video dial's numbers: the whole script as one turn, clockwise from the
// top, sized by speaking time. Every position here is a share of the turn, 0 to 1.

const LEAST = 0.005 // a section with nothing spoken in it yet still gets this much, to be seen and clicked

export function dialLayout(script) {
  const cats = new Map(script.categories.map((c) => [c.id, c]))
  const times = sectionTimecodes(script)
  const total = times.length ? times[times.length - 1].end : 0
  const spans = times.map((t) => Math.max(t.end - t.start, total ? total * LEAST : 1))
  const whole = spans.reduce((a, b) => a + b, 0) || 1

  const sections = []
  const lines = [] // one bar per spoken line
  const tags = [] // one dot per tagged line
  const places = new Map() // "sectionId:lineId", or just the section's id -> where it is
  let at = 0
  script.sections.forEach((sec, i) => {
    const start = at / whole
    at += spans[i]
    const end = at / whole
    const real = sec.lines.filter((l) => !l.sub)
    const words = real.map((l) => {
      const cat = cats.get(l.categoryId)
      return cat && cat.spoken === false ? 0 : lineWordCount(l.text)
    })
    const spoken = words.reduce((a, b) => a + b, 0)
    let left = 0
    let said = 0
    places.set(sec.id, start)
    real.forEach((l, n) => {
      const share = (v) => start + (end - start) * v
      const from = share(spoken ? said / spoken : n / real.length)
      said += words[n]
      const to = share(spoken ? said / spoken : (n + 1) / real.length)
      const line = { key: sec.id + ':' + l.id, sectionId: sec.id, lineId: l.id, html: l.text, start: from, end: to, words: words[n] }
      if (words[n]) lines.push(line)
      const cat = cats.get(l.categoryId)
      if (cat) {
        if (!l.done) left++
        tags.push({ ...line, at: (from + to) / 2, done: !!l.done, categoryId: cat.id, label: cat.label, color: cat.color })
      }
      places.set(line.key, (from + to) / 2)
    })
    // A small heading inside a section counts as the line that follows it.
    let next = end
    for (let n = sec.lines.length - 1; n >= 0; n--) {
      const key = sec.id + ':' + sec.lines[n].id
      if (sec.lines[n].sub) places.set(key, next)
      else next = places.get(key)
    }
    sections.push({ id: sec.id, name: sec.heading, done: !!sec.done, start, end, from: times[i].start, to: times[i].end, left })
  })
  return { sections, lines, tags, places, total, left: tags.filter((t) => !t.done).length, done: sections.filter((s) => s.done).length }
}

// Where each tag's dot goes. Dots that would sit on top of each other are pushed just
// far enough apart to tell them apart, but never out of their own section: where they
// can't all fit side by side, they take turns in two rows (row -1 and 1, instead of 0).
export function dotPlaces(layout, gap) {
  return layout.sections.flatMap((sec) => {
    const mine = layout.tags.filter((t) => t.sectionId === sec.id).map((t) => t.at)
    const crowded = mine.length * gap > sec.end - sec.start
    return spreadOut(mine, crowded ? gap / 2 : gap, sec.start, sec.end).map((at, i) => ({ at, row: !crowded ? 0 : i % 2 ? 1 : -1 }))
  })
}

function spreadOut(positions, gap, start, end) {
  const n = positions.length
  if (!n) return []
  const g = Math.min(gap, (end - start) / n)
  const groups = [] // neighbors that touch move as one: { sum, count }
  positions.forEach((p, i) => {
    let group = { sum: p - i * g, count: 1 }
    while (groups.length && groups[groups.length - 1].sum / groups[groups.length - 1].count > group.sum / group.count) {
      const before = groups.pop()
      group = { sum: before.sum + group.sum, count: before.count + group.count }
    }
    groups.push(group)
  })
  const least = start + g / 2
  const most = end - g / 2 - (n - 1) * g
  const out = []
  groups.forEach((group) => {
    const at = Math.max(least, Math.min(most, group.sum / group.count))
    for (let k = 0; k < group.count; k++) out.push(at + out.length * g)
  })
  return out
}

// What has to show at once when it changes (ticking a tag or a section, tagging
// a line, renaming), as opposed to the words, which can wait until you pause.
export function dialMark(script) {
  let mark = ''
  script.categories.forEach((c) => { mark += '|' + c.id + c.color + c.label + (c.spoken === false) })
  script.sections.forEach((sec) => {
    mark += '#' + sec.id + sec.heading + !!sec.done
    sec.lines.forEach((l) => { if (l.categoryId) mark += '.' + l.id + l.categoryId + !!l.done })
  })
  return mark
}
