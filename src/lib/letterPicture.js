// Redraws a background picture out of a script's own letters: the window is cut
// into small cells, each cell takes one of a few flat colors found in the
// picture and one letter of the script, in reading order. With `fill`, a script
// with fewer letters than cells only reaches part of the way up, and the rest
// shows as a faint version of the picture waiting to be written.
//
// It is a lot of cells (about 22,000 on a 2560 x 1440 screen), so the work is
// done in slices of a few milliseconds with a break in between: typing and
// scrolling carry on as if nothing was going on.

const CELL_W = 10 // px on screen
const CELL_H = 16
const FONT_SIZE = 13
const COLORS = 8
const SLICE_MS = 5

// Pauses the work whenever a slice is used up.
function slicer() {
  let until = performance.now() + SLICE_MS
  return () => {
    if (performance.now() < until) return null
    return new Promise((done) => setTimeout(done, 0)).then(() => {
      until = performance.now() + SLICE_MS
    })
  }
}

const bright = (c) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114
const blend = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const pack = (c) => (255 << 24) | (Math.round(c[2]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[0])

export const cellsIn = (width, height) => Math.ceil(width / CELL_W) * Math.ceil(height / CELL_H)

let lastCells = { key: '', value: null } // the colors depend on the picture and the window, not on the text

// pic: a loaded picture. variant: its entry in themeVariants.js. text: the letters.
// view: { width, height, ratio } of the window. paper: the theme's own background, [r, g, b].
export async function letterPicture(pic, variant, text, { width, height, ratio }, { fill, paper, font }) {
  const pause = slicer()
  const cw = Math.round(CELL_W * ratio)
  const ch = Math.round(CELL_H * ratio)
  const w = Math.round(width * ratio)
  const h = Math.round(height * ratio)
  const cols = Math.ceil(w / cw)
  const rows = Math.ceil(h / ch)
  const key = [variant.url, cols, rows].join('|')
  if (lastCells.key !== key) lastCells = { key, value: await flatColors(pic, variant, cols, rows, width, height, pause) }
  const { colors, cells } = lastCells.value

  const letters = Array.from(text)
  const total = cols * rows
  const written = Math.min(total, fill || !letters.length ? letters.length : total)
  const start = total - written // the first cell with a letter in it

  // What a cell looks like, worked out once per color and letter, then copied in.
  const faint = colors.map((c) => pack(blend(paper, c, 0.2)))
  const solid = colors.map(pack)
  const ink = colors.map((c, i) => inkFor(colors, i))
  const shapes = new Map()
  const stamps = new Map()
  const small = new OffscreenCanvas(cw, ch).getContext('2d', { willReadFrequently: true })
  small.font = '600 ' + FONT_SIZE * ratio + 'px ' + font
  small.textAlign = 'center'
  small.textBaseline = 'middle'
  const shapeOf = (letter) => {
    let s = shapes.get(letter)
    if (!s) {
      small.clearRect(0, 0, cw, ch)
      small.fillText(letter, cw / 2, ch / 2 + ratio)
      const d = small.getImageData(0, 0, cw, ch).data
      s = new Uint8Array(cw * ch)
      for (let i = 0; i < s.length; i++) s[i] = d[i * 4 + 3]
      shapes.set(letter, s)
    }
    return s
  }
  const stampOf = (color, letter) => {
    const id = color + letter
    let s = stamps.get(id)
    if (!s) {
      const shape = shapeOf(letter)
      s = new Uint32Array(cw * ch)
      for (let i = 0; i < s.length; i++) s[i] = shape[i] ? pack(blend(colors[color], ink[color], (shape[i] / 255) * 0.8)) : solid[color]
      stamps.set(id, s)
    }
    return s
  }

  const out = new OffscreenCanvas(w, h)
  const ctx = out.getContext('2d')
  const strip = new ImageData(cols * cw, ch) // one row of cells at a time
  const px = new Uint32Array(strip.data.buffer)
  const line = cols * cw
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const n = row * cols + col
      const color = cells[n]
      const letter = n >= start ? letters[(n - start) % letters.length] : ''
      const at = col * cw
      if (!letter || letter === ' ') {
        const flat = letter ? solid[color] : faint[color]
        for (let y = 0; y < ch; y++) px.fill(flat, y * line + at, y * line + at + cw)
      } else {
        const stamp = stampOf(color, letter)
        for (let y = 0; y < ch; y++) px.set(stamp.subarray(y * cw, (y + 1) * cw), y * line + at)
      }
    }
    ctx.putImageData(strip, 0, row * ch)
    const wait = pause()
    if (wait) await wait
  }
  return out
}

// A letter is drawn two steps lighter or darker than its cell, in one of the
// picture's own colors; where those are too close to tell apart, in a mix that isn't.
function inkFor(colors, i) {
  const own = colors[i]
  const other = i >= colors.length - 2 ? colors[i - 2] : colors[i + 2]
  if (Math.abs(bright(other) - bright(own)) > 28) return other
  return blend(own, bright(own) > 128 ? [0, 0, 0] : [255, 255, 255], 0.24)
}

// The picture at one pixel per cell, placed the way the theme places it (cover, or
// tiled), then boiled down to a few flat colors, darkest first.
async function flatColors(pic, v, cols, rows, width, height, pause) {
  const canvas = new OffscreenCanvas(cols, rows)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingQuality = 'high'
  const toCols = cols / width
  const toRows = rows / height
  if (v.tile) {
    const [tw, th] = Array.isArray(v.tile) ? v.tile : [v.tile, v.tile]
    const tile = shrunk(pic, tw * toCols)
    for (let y = 0; y < height; y += th) for (let x = 0; x < width; x += tw) ctx.drawImage(tile, x * toCols, y * toRows, tw * toCols, th * toRows)
  } else {
    const scale = Math.max(width / pic.width, height / pic.height)
    const pw = pic.width * scale
    const ph = pic.height * scale
    const top = /bottom/.test(v.position || '') ? height - ph : (height - ph) / 2
    ctx.drawImage(shrunk(pic, pw * toCols), ((width - pw) / 2) * toCols, top * toRows, pw * toCols, ph * toRows)
  }
  const d = ctx.getImageData(0, 0, cols, rows).data
  const n = cols * rows

  // k-means: start from evenly spread brightnesses, let each color settle on the cells nearest to it
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => bright([d[a * 4], d[a * 4 + 1], d[a * 4 + 2]]) - bright([d[b * 4], d[b * 4 + 1], d[b * 4 + 2]]))
  let colors = Array.from({ length: COLORS }, (_, k) => {
    const i = order[Math.floor(((k + 0.5) / COLORS) * n)] * 4
    return [d[i], d[i + 1], d[i + 2]]
  })
  const cells = new Uint8Array(n)
  for (let round = 0; round < 10; round++) {
    const sums = colors.map(() => [0, 0, 0, 0])
    for (let i = 0; i < n; i++) {
      const r = d[i * 4]
      const g = d[i * 4 + 1]
      const b = d[i * 4 + 2]
      let best = 0
      let least = Infinity
      for (let k = 0; k < COLORS; k++) {
        const c = colors[k]
        const far = (r - c[0]) * (r - c[0]) + (g - c[1]) * (g - c[1]) + (b - c[2]) * (b - c[2])
        if (far < least) {
          least = far
          best = k
        }
      }
      cells[i] = best
      const s = sums[best]
      s[0] += r
      s[1] += g
      s[2] += b
      s[3]++
    }
    colors = colors.map((c, k) => (sums[k][3] ? [sums[k][0] / sums[k][3], sums[k][1] / sums[k][3], sums[k][2] / sums[k][3]] : c))
    const wait = pause()
    if (wait) await wait
  }
  const byBrightness = colors.map((_, k) => k).sort((a, b) => bright(colors[a]) - bright(colors[b]))
  const place = []
  byBrightness.forEach((k, i) => (place[k] = i))
  return { colors: byBrightness.map((k) => colors[k]), cells: cells.map((k) => place[k]) }
}

// Halved until it is nearly the size wanted: one big jump down would skip most of the picture.
function shrunk(pic, wanted) {
  let from = pic
  while (from.width / 2 > wanted) {
    const next = new OffscreenCanvas(Math.max(1, from.width >> 1), Math.max(1, from.height >> 1))
    next.getContext('2d').drawImage(from, 0, 0, next.width, next.height)
    from = next
  }
  return from
}
