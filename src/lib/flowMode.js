// Flow mode: while you write, the line you are on stays in the middle of the
// screen and the other lines fade back. Scrolling, or really moving the mouse,
// brings everything back; typing fades it again.
//
// It only sets attributes and scrolls, so nothing in the script redraws for it:
//   <html data-flow>        flow mode is on
//   <html data-flow-fade>   the other lines are faded right now
//   <div class="line" data-flow-line="here | near">   your line, and the ones beside it
// styles.css does the fading; App.jsx sets how strong it is (--flow-far, --flow-near).

const root = document.documentElement
const MIDDLE = 0.45 // where your line sits, from the top of the page (a little above half looks centered)
const MOUSE_SLACK = 24 // px the mouse can drift (a bumped desk) before everything comes back
const MOVES_CURSOR = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Backspace', 'Delete']

let on = false
let marked = [] // the rows carrying data-flow-line
let here = null // your row
let byKeyboard = false // the last thing you did was press a key in a line, not click
let drift = 0
let frame = 0
let leaveTimer = 0

// The script line an event happened in (not the teleprompter's or a pinned copy).
function lineOf(target) {
  const text = target && target.closest && target.closest('.line-text')
  return text && text.closest('.editor-wrap') ? text : null
}

function mark(text) {
  const row = text.closest('.line')
  marked.forEach((el) => el.removeAttribute('data-flow-line'))
  marked = []
  here = row
  if (!row) return
  const add = (el, what) => {
    if (!el || !el.classList.contains('line')) return
    el.setAttribute('data-flow-line', what)
    marked.push(el)
  }
  add(row, 'here')
  add(row.previousElementSibling, 'near')
  add(row.nextElementSibling, 'near')
}

function fade(yes) {
  if (yes) drift = 0
  if (yes !== root.hasAttribute('data-flow-fade')) root.toggleAttribute('data-flow-fade', yes)
}

// Where the cursor is. A line can wrap over several rows; it's the row you are on that stays put.
function cursorRow(text) {
  const sel = window.getSelection()
  if (sel.rangeCount && text.contains(sel.focusNode)) {
    const at = document.createRange()
    at.setStart(sel.focusNode, sel.focusOffset)
    const rects = at.getClientRects()
    const r = rects[rects.length - 1]
    if (r && r.height) return r
  }
  // No box for the cursor (an empty line, or right after a line break): the line's last row.
  const box = text.getBoundingClientRect()
  const row = Math.min(box.height, parseFloat(getComputedStyle(text).lineHeight) || box.height)
  return { top: box.bottom - row, height: row }
}

// Scrolls your row to the middle, once per frame however many keys came in.
function center() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    const text = lineOf(document.activeElement)
    if (!on || !text || !root.hasAttribute('data-flow-fade')) return
    const page = text.closest('.editor-split-pane, .main')
    if (!page) return
    const r = cursorRow(text)
    const off = r.top + r.height / 2 - page.getBoundingClientRect().top - page.clientHeight * MIDDLE
    if (Math.abs(off) < 4) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    page.scrollTo({ top: page.scrollTop + off, behavior: still ? 'auto' : 'smooth' })
  })
}

function onInput(e) {
  const text = lineOf(e.target)
  if (!text) return
  if (text.closest('.line') !== here) mark(text)
  fade(true)
  center()
}

function onKeyDown(e) {
  const text = lineOf(e.target)
  if (!text || e.ctrlKey || e.metaKey || e.altKey) return
  byKeyboard = true
  // A new line counts as writing. Moving the cursor keeps things as they are, faded or not.
  if (e.key === 'Enter' && !e.shiftKey) fade(true)
  if (MOVES_CURSOR.includes(e.key)) center()
}

function onFocusIn(e) {
  clearTimeout(leaveTimer)
  const text = lineOf(e.target)
  if (!text) {
    fade(false)
    return
  }
  mark(text)
  if (byKeyboard) center()
}

// Enter leaves one line and lands in the next a moment later, so wait before calling it leaving.
function onFocusOut() {
  clearTimeout(leaveTimer)
  leaveTimer = setTimeout(() => {
    if (!document.hasFocus() || !lineOf(document.activeElement)) fade(false)
  }, 120)
}

function onMouseDown() {
  byKeyboard = false
  fade(false)
}

// The page moving under a still mouse also reports a "move", with no distance.
function onMouseMove(e) {
  if (e.buttons || !root.hasAttribute('data-flow-fade')) return
  drift += Math.abs(e.movementX) + Math.abs(e.movementY)
  if (drift > MOUSE_SLACK) fade(false)
}

function onWheel() {
  fade(false)
}

const EVENTS = [
  ['input', onInput],
  ['keydown', onKeyDown, true], // before the app's own handling, which can move or remove the line
  ['focusin', onFocusIn],
  ['focusout', onFocusOut],
  ['mousedown', onMouseDown],
  ['mousemove', onMouseMove],
  ['wheel', onWheel, { passive: true }]
]

export function startFlow() {
  if (on) return
  on = true
  root.setAttribute('data-flow', '')
  EVENTS.forEach(([name, fn, opts]) => document.addEventListener(name, fn, opts))
  // Switched on from the keyboard, mid-line: show it right away.
  const text = lineOf(document.activeElement)
  if (text) {
    mark(text)
    fade(true)
  }
}

export function stopFlow() {
  if (!on) return
  on = false
  EVENTS.forEach(([name, fn, opts]) => document.removeEventListener(name, fn, opts))
  clearTimeout(leaveTimer)
  cancelAnimationFrame(frame)
  frame = 0
  marked.forEach((el) => el.removeAttribute('data-flow-line'))
  marked = []
  here = null
  root.removeAttribute('data-flow')
  root.removeAttribute('data-flow-fade')
}

// While the strength slider is held, the script shows what it does.
export function previewFade(yes) {
  root.toggleAttribute('data-flow-fade', yes)
}
