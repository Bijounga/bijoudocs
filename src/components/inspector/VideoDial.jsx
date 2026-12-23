import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../../state/store.js'
import { dialLayout, dialMark, dotPlaces } from '../../lib/dialLayout.js'
import { stripHtmlToText } from '../../lib/html.js'
import { formatTC } from '../../lib/timecode.js'
import Icon from '../icons.jsx'

// The whole video as a circle, clockwise from the top: the ring is its sections
// (filled once done), the dots are tagged lines (hollow until done), the bars are
// the lines themselves (taller is longer), and the hand is where you are.
// Point at anything to read it in the middle, click to go there.

const REST_MS = 1000 // every word you write shifts everything a little, so that waits for a pause this long
const MOST = 520 // px across
const NAMES_FROM = 380 // px across: smaller than this, the names around the ring don't fit
const LONG_LINE = 50 // words: the tallest a bar gets

// Everything's distance from the center, for a dial this many px across.
function sizes(across) {
  const names = across >= NAMES_FROM
  const out = across / 2 - (names ? 18 : 1)
  const ring = out - Math.max(9, across * 0.04)
  const dot = Math.max(3.2, across * 0.0092)
  const dots = ring - dot - Math.max(4, across * 0.016)
  const bars = dots - dot - across * 0.052
  return { across, names, mid: across / 2, out, ring, dot, dots, bars, tall: across * 0.036, short: across * 0.004 }
}

const point = (z, r, at) => {
  const a = at * Math.PI * 2
  return (z.mid + r * Math.sin(a)).toFixed(2) + ' ' + (z.mid - r * Math.cos(a)).toFixed(2)
}
// A piece of a ring, between two distances from the center.
function piece(z, r0, r1, from, to) {
  const big = to - from > 0.5 ? 1 : 0
  return `M${point(z, r1, from)}A${r1} ${r1} 0 ${big} 1 ${point(z, r1, to)}L${point(z, r0, to)}A${r0} ${r0} 0 ${big} 0 ${point(z, r0, from)}Z`
}
function sectionPiece(z, sec) {
  const gap = Math.min(1.25 / (Math.PI * 2 * z.ring), (sec.end - sec.start) / 4)
  return piece(z, z.ring, z.out, sec.start + gap, sec.end - gap)
}
function linePiece(z, line) {
  const gap = Math.min(0.35 / (Math.PI * 2 * z.bars), (line.end - line.start) / 5)
  const half = z.short + (z.tall - z.short) * Math.min(1, line.words / LONG_LINE)
  return piece(z, z.bars - half, z.bars + half, line.start + gap, line.end - gap)
}

// A section's name along the outside of its piece, the right way up on both halves.
function Name({ z, sec }) {
  const room = Math.floor(((sec.end - sec.start) * Math.PI * 2 * z.out) / 7.2) - 1
  if (room < 4) return null
  const name = sec.name.trim().toUpperCase()
  const mid = (sec.start + sec.end) / 2
  const under = mid > 0.25 && mid < 0.75
  const r = z.out + (under ? 13 : 5)
  const [a, b] = under ? [sec.end, sec.start] : [sec.start, sec.end]
  const id = 'dial-name-' + sec.id
  return (
    <>
      <path id={id} fill="none" d={`M${point(z, r, a)}A${r} ${r} 0 ${sec.end - sec.start > 0.5 ? 1 : 0} ${under ? 0 : 1} ${point(z, r, b)}`} />
      <text className="dial-name">
        <textPath href={'#' + id} startOffset="50%" textAnchor="middle">
          {name.length > room ? name.slice(0, room - 1).trim() + '…' : name}
        </textPath>
      </text>
    </>
  )
}

// The drawing itself. Pointing at things only changes what is drawn over it.
const Face = memo(function Face({ z, layout, tagsAt, categoryId }) {
  const bars = useMemo(() => layout.lines.map((l) => linePiece(z, l)).join(''), [z, layout])
  return (
    <>
      {layout.sections.map((sec) => (
        <path key={sec.id} className={'dial-section' + (sec.done ? ' done' : '')} d={sectionPiece(z, sec)} />
      ))}
      {z.names && layout.sections.map((sec) => <Name key={sec.id} z={z} sec={sec} />)}
      <path className="dial-lines" d={bars} />
      {layout.tags.map((t, i) => {
        const dim = categoryId && categoryId !== t.categoryId
        return (
          <circle
            key={t.key}
            className={'dial-tag' + (t.done ? ' done' : '') + (dim ? ' dim' : '')}
            cx={tagsAt[i].x}
            cy={tagsAt[i].y}
            r={z.dot}
            fill={t.done ? t.color : 'none'}
            stroke={t.color}
          />
        )
      })}
    </>
  )
})

// What the pointer is on: a tag's dot, a section of the ring, or a line's bar.
function under(z, layout, tagsAt, x, y) {
  let near = null
  let best = Math.max(9, z.dot + 4)
  layout.tags.forEach((tag, i) => {
    const d = Math.hypot(x - tagsAt[i].x, y - tagsAt[i].y)
    if (d < best) {
      best = d
      near = { tag, at: tagsAt[i] }
    }
  })
  if (near) return near
  const r = Math.hypot(x - z.mid, y - z.mid)
  const at = (Math.atan2(x - z.mid, z.mid - y) / (Math.PI * 2) + 1) % 1
  if (r >= z.ring - 2 && r <= z.mid) return { section: layout.sections.find((s) => at < s.end) || layout.sections[layout.sections.length - 1] }
  if (Math.abs(r - z.bars) <= z.tall + 2) {
    const line = layout.lines.find((l) => at >= l.start && at < l.end)
    if (line) return { line }
  }
  return null
}

// The line you are at: the one the cursor is in while it's on screen, otherwise
// the one in the middle of the page (nearer an end of the script, nearer that
// end of the page, so the hand can reach both).
function placeNow() {
  const page = document.querySelector('.editor-wrap')
  if (!page) return null
  let view = page.parentElement
  while (view && !/auto|scroll/.test(getComputedStyle(view).overflowY)) view = view.parentElement
  if (!view) return null
  const box = view.getBoundingClientRect()
  const cursor = document.activeElement
  if (cursor && cursor.dataset.lineKey && page.contains(cursor)) {
    const r = cursor.getBoundingClientRect()
    if (r.bottom > box.top && r.top < box.bottom) return cursor.dataset.lineKey
  }
  const below = view.scrollHeight - view.clientHeight - view.scrollTop
  let y = Math.min(box.height / 2, view.scrollTop)
  if (below < box.height / 2) y = Math.max(y, box.height - below)
  y += box.top
  const paper = page.getBoundingClientRect()
  // Usually the first look finds a section; between two, or past the last one, look further out.
  for (let i = 0; i * 12 < box.height; i++) {
    const at = y + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 24
    const el = document.elementFromPoint(paper.left + paper.width / 2, Math.max(box.top + 4, Math.min(box.bottom - 4, at)))
    const block = el && el.closest('.section-block')
    if (!block || !page.contains(block)) continue
    const row = el.closest('.line')
    if (row && row.querySelector('[data-line-key]')) return row.querySelector('[data-line-key]').dataset.lineKey
    // Beside the lines (a gap, the checklist, the heading): the nearest one in this section.
    let near = block.dataset.secId
    let best = Infinity
    block.querySelectorAll('.line [data-line-key]').forEach((text) => {
      const r = text.getBoundingClientRect()
      const d = Math.max(r.top - y, y - r.bottom)
      if (d < best) {
        best = d
        near = text.dataset.lineKey
      }
    })
    return near
  }
  return undefined // nothing to tell by: leave the hand where it is
}

// The script as the dial shows it: new words wait for a pause, anything else shows at once.
function useSettled(script) {
  const [shown, setShown] = useState(script)
  const mark = useMemo(() => dialMark(script), [script])
  const drawn = useRef(mark)
  useEffect(() => {
    if (drawn.current !== mark) {
      drawn.current = mark
      setShown(script)
      return undefined
    }
    const timer = setTimeout(() => setShown(script), REST_MS)
    return () => clearTimeout(timer)
  }, [script, mark])
  return shown
}

function Dial({ scriptId, script, categoryId }) {
  const goTo = useStore((s) => s.goTo)
  const jumpToSection = useStore((s) => s.jumpToSection)
  // The page comes and goes with these, and the hand with it.
  const view = useStore((s) => [s.mapViewOpen, s.mapSplitOpen, s.outlineViewOpen, s.outlineSplitOpen, s.filterCategory].join())
  const shown = useSettled(script)
  const layout = useMemo(() => dialLayout(shown), [shown])
  const [width, setWidth] = useState(0)
  const [over, setOver] = useState(null)
  const frame = useRef(null)
  const hand = useRef(null)

  useLayoutEffect(() => {
    const el = frame.current
    const measure = () => setWidth(Math.floor(el.clientWidth))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const across = Math.max(200, Math.min(MOST, width))
  const z = useMemo(() => sizes(across), [across])
  const tagsAt = useMemo(
    () =>
      dotPlaces(layout, (z.dot * 2 + 3.5) / (Math.PI * 2 * z.dots)).map(({ at, row }) => {
        const [x, y] = point(z, z.dots - row * (z.dot + 1), at).split(' ')
        return { x: +x, y: +y }
      }),
    [layout, z]
  )

  // The hand is moved directly: scrolling never redraws the dial.
  useEffect(() => {
    let timer = 0
    const move = () => {
      timer = 0
      const key = placeNow()
      if (key === undefined || !hand.current) return
      const at = key ? layout.places.get(key) : null
      hand.current.style.display = at == null ? 'none' : ''
      if (at != null) hand.current.setAttribute('transform', `rotate(${(at * 360).toFixed(2)} ${z.mid} ${z.mid})`)
    }
    const soon = () => { if (!timer) timer = setTimeout(move, 100) }
    move()
    soon()
    document.addEventListener('scroll', soon, true)
    document.addEventListener('focusin', soon)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('scroll', soon, true)
      document.removeEventListener('focusin', soon)
    }
  }, [layout, z, view])

  const at = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    return under(z, layout, tagsAt, e.clientX - box.left, e.clientY - box.top)
  }
  const same = (a, b) => a === b || (!!a && !!b && a.tag === b.tag && a.line === b.line && a.section === b.section)

  function click(e) {
    const hit = at(e)
    if (!hit) return
    if (hit.section && (e.ctrlKey || e.metaKey)) jumpToSection(scriptId, hit.section.id, true)
    else if (hit.section) goTo(scriptId, hit.section.id)
    else goTo(scriptId, (hit.tag || hit.line).sectionId, (hit.tag || hit.line).lineId)
  }

  const text = over && (over.tag || over.line) ? stripHtmlToText((over.tag || over.line).html).trim() : ''
  return (
    <div className="dial" ref={frame}>
      {width > 0 && (
        <div className="dial-face" style={{ width: across, height: across, '--dial': across + 'px' }}>
          <svg
            width={across}
            height={across}
            role="img"
            aria-label={`${layout.done} of ${layout.sections.length} sections done, ${layout.left} of ${layout.tags.length} tags left`}
            className={over ? 'pointing' : ''}
            onMouseMove={(e) => {
              const hit = at(e)
              setOver((was) => (same(was, hit) ? was : hit))
            }}
            onMouseLeave={() => setOver(null)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={click}
          >
            <Face z={z} layout={layout} tagsAt={tagsAt} categoryId={categoryId} />
            <line ref={hand} className="dial-hand" x1={z.mid} x2={z.mid} y1={z.mid - z.out} y2={z.mid - z.bars + z.tall + 4} />
            {over && over.section && <path className="dial-over" d={sectionPiece(z, over.section)} />}
            {over && over.line && <path className="dial-over-line" d={linePiece(z, over.line)} />}
            {over && over.tag && <circle className="dial-over" cx={over.at.x} cy={over.at.y} r={z.dot + 3} />}
          </svg>
          <div className="dial-middle">
            {!over && (
              <>
                <div className="dial-time">{formatTC(layout.total)}</div>
                <div className="dial-small">{layout.done} of {layout.sections.length} sections done</div>
                {layout.tags.length > 0 && <div className="dial-small">{layout.left} of {layout.tags.length} tags left</div>}
              </>
            )}
            {over && over.section && (
              <>
                <div className="dial-small">{formatTC(over.section.from)}–{formatTC(over.section.to)}</div>
                <div className="dial-text">{over.section.name}</div>
                <div className="dial-small">{over.section.done ? 'Done' : over.section.left ? over.section.left + (over.section.left === 1 ? ' tag left' : ' tags left') : 'Not done'}</div>
              </>
            )}
            {over && over.tag && (
              <>
                <div className="dial-small"><span className="dial-swatch" style={{ background: over.tag.color }} />{over.tag.label}{over.tag.done ? ' · done' : ''}</div>
                <div className="dial-text">{text || 'Empty line'}</div>
              </>
            )}
            {over && over.line && (
              <>
                <div className="dial-small">{over.line.words} {over.line.words === 1 ? 'word' : 'words'}</div>
                <div className="dial-text">{text}</div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// The title folds it away. `categoryId`: only this category's dots stay bright.
function VideoDial({ scriptId, script, categoryId }) {
  const open = useStore((s) => s.dialOpen)
  const toggleDial = useStore((s) => s.toggleDial)
  if (!script.sections.some((sec) => sec.lines.some((l) => l.text || l.categoryId))) return null
  return (
    <>
      <button className={'insp-section-title dial-title' + (open ? '' : ' folded')} onClick={toggleDial} aria-expanded={open}>
        <Icon name="chevron" size={11} />
        Whole video
      </button>
      {open && <Dial key={scriptId} scriptId={scriptId} script={script} categoryId={categoryId} />}
    </>
  )
}

export default memo(VideoDial)
