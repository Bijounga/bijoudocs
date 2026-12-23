import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../../state/store.js'
import { comboFromEvent } from '../../lib/keybinds.js'
import { sectionsHaveContent } from '../../lib/model.js'
import Icon from '../icons.jsx'
import MapNode, { NODE_WIDTH, NODE_H } from './MapNode.jsx'
import IdeaNode from './IdeaNode.jsx'
import ChapterNode from './ChapterNode.jsx'
import ProblemFrame, { FOLD_W, FOLD_H } from './ProblemFrame.jsx'
import ShapePicker, { SHAPES } from './ShapePicker.jsx'
import { computeMainThread, isProblemNode, descendantIds, ancestorChain, foldedHidden, visibleLines } from '../../lib/mapGraph.js'
import { presetChain, wouldLoop } from '../../lib/ideaPresets.js'
import { routeElbow, pathFromPoints } from '../../lib/mapEdgeRouting.js'
import { saveFieldWord } from '../../state/lineRefs.js'

function isIdeaNode(node) {
  return !!node && node.type === 'idea'
}
function isChapterNode(node) {
  return !!node && node.type === 'chapter'
}
// A "real" section-backed node is anything with no explicit type at all —
// idea and chapter nodes both live purely in mapLayout.nodes and always
// carry their own `type`.
function isSectionNode(node) {
  return !!node && !node.type
}

// Low enough that "Fit every node" can show even a sprawling map (a long
// script spans tens of thousands of px) — at 25% it bottomed out and
// landed in empty space between far-apart nodes.
const ZOOM_MIN = 0.02
const ZOOM_MAX = 2

// A remembered view ({ x, y, zoom }), or null when there isn't one or it's broken.
const validView = (v) => (v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.zoom) && v.zoom > 0 ? v : null)

// A node's *real* rendered height varies a lot with its content (a
// short idea node vs. one with several lines of text can easily differ
// by 200px+) and isn't tracked anywhere in mapLayout — only the nominal
// NODE_H, which routine falls well short of a real card's true height
// (already a known gap; see pickSides's own history). For edge-routing
// obstacle avoidance this needs *a* height to check a trunk segment
// against, so this is a deliberately generous constant rather than
// NODE_H itself — erring toward "route a bit further around than
// necessary" over "cut through a card because the estimate undershot."
const OBSTACLE_EST_HEIGHT = 220

// A mousedown handler that calls e.preventDefault() (to suppress native
// text-selection-drag, see handleCanvasMouseDown/handleNodeMouseDown)
// also suppresses the *default* focus-shift a real click would otherwise
// do for free — so a node's title/textarea can be left "active" even
// after clicking somewhere else entirely, and its onBlur-driven commit
// never fires. Call this before preventDefault() to blur it ourselves.
function blurActiveEditableField() {
  const active = document.activeElement
  if (active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT' || active.isContentEditable)) {
    active.blur()
  }
}

// Opening a big map used to build and lay out every card before anything
// appeared. The cards in view come first; the rest follow a batch at a time,
// nearest first, while you can already pan and click. Returns the ids still to
// come (null once all are there) — a card added meanwhile isn't in it, so it shows at once.
const CARDS_PER_BATCH = 45
function useCardsStillToCome(scriptId, nodes) {
  const start = () => {
    const ids = Object.keys(nodes).filter((id) => nodes[id].type !== 'problem')
    if (ids.length <= CARDS_PER_BATCH * 2) return null
    const view = validView(useStore.getState().mapViews[scriptId]) || { x: 60, y: 40, zoom: 1 }
    const cx = (window.innerWidth / 2 - view.x) / view.zoom
    const cy = (window.innerHeight / 2 - view.y) / view.zoom
    const halfW = window.innerWidth / 2 / view.zoom
    const halfH = window.innerHeight / 2 / view.zoom
    const waiting = ids
      .map((id) => ({ id, dx: Math.abs(nodes[id].x - cx), dy: Math.abs(nodes[id].y - cy) }))
      .filter((c) => c.dx > halfW + 260 || c.dy > halfH + 260)
      .sort((a, b) => a.dx + a.dy - (b.dx + b.dy))
      .map((c) => c.id)
    return waiting.length ? { scriptId, ids: new Set(waiting) } : null
  }
  const [waiting, setWaiting] = useState(start)
  let now = waiting
  if (waiting && waiting.scriptId !== scriptId) {
    // Another script was opened with the map still up.
    now = start()
    setWaiting(now)
  }
  useEffect(() => {
    if (!now) return undefined
    const t = setTimeout(() => {
      const rest = [...now.ids].slice(CARDS_PER_BATCH)
      setWaiting(rest.length ? { scriptId, ids: new Set(rest) } : null)
    }, 16)
    return () => clearTimeout(t)
  }, [now, scriptId])
  return now ? now.ids : null
}

// Every map node type now carries its own real, content-driven
// width/height, kept in sync from a ResizeObserver via
// syncMapNodeMeasuredSize (see MapNode.jsx/IdeaNode.jsx/ChapterNode.jsx)
// rather than assumed to be the fixed NODE_WIDTH/NODE_H constant.
// Falling back to the constants here means a node that's never actually
// rendered yet (no node.width/height measured) computes exactly as
// before — this only changes behavior once a node has actually mounted
// and been measured at least once.
function nodeSize(node) {
  if (node.type === 'problem') return node.folded ? { w: FOLD_W, h: FOLD_H } : { w: node.manualWidth || 420, h: node.manualHeight || 300 }
  return { w: node.width || NODE_WIDTH, h: node.height || NODE_H }
}

function centerOf(node) {
  const { w, h } = nodeSize(node)
  return { x: node.x + w / 2, y: node.y + h / 2 }
}

function sideAnchor(node, side) {
  const { w, h } = nodeSize(node)
  const c = centerOf(node)
  if (side === 'top') return { x: c.x, y: node.y }
  if (side === 'bottom') return { x: c.x, y: node.y + h }
  if (side === 'left') return { x: node.x, y: c.y }
  return { x: node.x + w, y: c.y }
}

const SNAP_PX = 6 // screen px — divided by zoom below so it feels the same at any zoom level
// Centre-to-centre alignment grabs from further away than edge snapping: a node
// dragged under (or beside) another should land dead centre on it.
const CENTER_SNAP_PX = 16

// Figma-style alignment snapping for a node drag. `x`/`y` is the dragged
// node's candidate top-left, `w`/`h` its size, `otherNodes` every node it
// could snap against (the rest of the map, minus whatever's being
// dragged). Checks left/center/right against left/center/right (and the
// same on y), independently per axis, and pulls the closest match within
// tolerance into exact alignment. This is the actual point of snapping
// here: sideAnchor() puts left/right connector anchors at a node's
// vertical center and top/bottom anchors at its horizontal center, so two
// nodes whose centers (or edges) land on the exact same x or y get a
// connector that's a single straight segment instead of routeElbow's
// 2-bend jog — see mapEdgeRouting.js.
function snapPosition(x, y, w, h, otherNodes, zoom) {
  const tol = SNAP_PX / zoom
  const targetsX = []
  const targetsY = []
  otherNodes.forEach((n) => {
    const { w: nw, h: nh } = nodeSize(n)
    targetsX.push(n.x, n.x + nw / 2, n.x + nw)
    targetsY.push(n.y, n.y + nh / 2, n.y + nh)
  })
  // Centre on centre first, from the wider range; only if no node's centre is
  // close does the edge/centre mix below get a say.
  const centerTol = CENTER_SNAP_PX / zoom
  let snapX = null
  let guideX = null
  let bestDx = centerTol
  otherNodes.forEach((n) => {
    const { w: nw } = nodeSize(n)
    const tx = n.x + nw / 2
    const d = Math.abs(x + w / 2 - tx)
    if (d < bestDx) {
      bestDx = d
      snapX = x + (tx - (x + w / 2))
      guideX = tx
    }
  })
  if (snapX == null) {
    bestDx = tol
    ;[x, x + w / 2, x + w].forEach((cx) => {
      targetsX.forEach((tx) => {
        const d = Math.abs(cx - tx)
        if (d < bestDx) {
          bestDx = d
          snapX = x + (tx - cx)
          guideX = tx
        }
      })
    })
  }
  let snapY = null
  let guideY = null
  let bestDy = centerTol
  otherNodes.forEach((n) => {
    const { h: nh } = nodeSize(n)
    const ty = n.y + nh / 2
    const d = Math.abs(y + h / 2 - ty)
    if (d < bestDy) {
      bestDy = d
      snapY = y + (ty - (y + h / 2))
      guideY = ty
    }
  })
  if (snapY == null) {
    bestDy = tol
    ;[y, y + h / 2, y + h].forEach((cy) => {
      targetsY.forEach((ty) => {
        const d = Math.abs(cy - ty)
        if (d < bestDy) {
          bestDy = d
          snapY = y + (ty - cy)
          guideY = ty
        }
      })
    })
  }
  return {
    x: snapX == null ? x : snapX,
    y: snapY == null ? y : snapY,
    guideX,
    guideY
  }
}

// Which side of each node an edge between them should visually leave
// from/arrive at, purely from their relative position — used both to draw
// existing edges and to figure out which of a node's 4 connector dots was
// actually meant, regardless of which one the drag started from.
function pickSides(a, b) {
  // Bounds-based first, not just center-to-center: once two cards are
  // close together or overlapping (routine once several sit in a tight
  // horizontal or vertical row — exactly what dragging nodes into a
  // horizontal chain tends to produce), comparing centers alone can point
  // an edge "backward." E.g. two cards a bit too close horizontally still
  // have B's center to the right of A's, so a naive center comparison
  // picks A's right side → B's left side — but if A's right edge has
  // drifted past B's left edge, that line runs backward, appearing to cut
  // through/behind the card instead of arriving at its edge. Preferring
  // whichever axis the two cards' actual bounding boxes don't overlap on
  // avoids that; only the true edge case — overlapping on *both* axes —
  // falls back to the old center-based guess, since there's no anchor
  // choice that isn't somewhat arbitrary at that point anyway.
  const aSize = nodeSize(a)
  const bSize = nodeSize(b)
  const aRight = a.x + aSize.w
  const bRight = b.x + bSize.w
  const aBottom = a.y + aSize.h
  const bBottom = b.y + bSize.h
  if (aRight <= b.x) return ['right', 'left']
  if (bRight <= a.x) return ['left', 'right']
  if (aBottom <= b.y) return ['bottom', 'top']
  if (bBottom <= a.y) return ['top', 'bottom']
  const ca = centerOf(a)
  const cb = centerOf(b)
  const dx = cb.x - ca.x
  const dy = cb.y - ca.y
  if (Math.abs(dy) >= Math.abs(dx)) return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom']
  return dx >= 0 ? ['right', 'left'] : ['left', 'right']
}

// A node with nothing growing out of it yet, but something feeding into
// it, is the current end of a thread — offer a one-click way to keep
// extending it in whichever direction it was already trending.
// Which of a node's 4 connector dots a given edge is currently anchored
// to, from that node's own side of the connection — used to decide which
// dot an edge's disconnect affordance belongs on, since edges themselves
// don't store a side, only the two node ids.
function anchorSideForNode(edge, sectionId, nodes) {
  const isFrom = edge.from === sectionId
  const otherId = isFrom ? edge.to : edge.from
  const other = nodes[otherId]
  const node = nodes[sectionId]
  if (!node || !other) return null
  const [sideOnFrom, sideOnTo] = isFrom ? pickSides(node, other) : pickSides(other, node)
  return isFrom ? sideOnFrom : sideOnTo
}

// The word the caret (or the selection Chromium makes on right-clicking a
// misspelling) is on inside a node's text field, with where it sits.
function fieldWordAt(el) {
  const v = el.value
  let s = el.selectionStart
  let t = el.selectionEnd
  if (s == null || t == null) return null
  if (s === t) {
    const isWordChar = (ch) => /[\p{L}\p{N}'’]/u.test(ch)
    while (s > 0 && isWordChar(v[s - 1])) s--
    while (t < v.length && isWordChar(v[t])) t++
  }
  while (s < t && /['’]/.test(v[s])) s++
  while (t > s && /['’]/.test(v[t - 1])) t--
  const word = v.slice(s, t)
  if (!word || /\s/.test(word)) return null
  return { word, start: s, end: t }
}

function threadEndDirection(sectionId, nodes, edges) {
  const hasOutgoing = edges.some((e) => e.from === sectionId)
  if (hasOutgoing) return null
  const incoming = edges.filter((e) => e.to === sectionId)
  if (!incoming.length) return null
  const src = nodes[incoming[incoming.length - 1].from]
  const node = nodes[sectionId]
  if (!src || !node) return null
  const dx = node.x - src.x
  const dy = node.y - src.y
  if (Math.abs(dy) >= Math.abs(dx)) return dy >= 0 ? 'down' : 'up'
  return dx >= 0 ? 'right' : 'left'
}

export default function MapView({ scriptId, script }) {
  const keybinds = useStore((s) => s.keybinds)
  const mapHideBars = useStore((s) => s.mapHideBars)
  const toggleMapHideBars = useStore((s) => s.toggleMapHideBars)
  const padOpen = useStore((s) => s.scratchpad.open)
  const toggleScratchpad = useStore((s) => s.toggleScratchpad)
  const jumpToSection = useStore((s) => s.jumpToSection)
  const toggleMapView = useStore((s) => s.toggleMapView)
  const ensureMapNodes = useStore((s) => s.ensureMapNodes)
  const setMapNodePosition = useStore((s) => s.setMapNodePosition)
  const addSectionFromMap = useStore((s) => s.addSectionFromMap)
  const addConnectedSectionFromMap = useStore((s) => s.addConnectedSectionFromMap)
  const toggleMapHideSummaries = useStore((s) => s.toggleMapHideSummaries)
  const toggleMapHideOutlines = useStore((s) => s.toggleMapHideOutlines)
  const toggleMapNodeCollapsed = useStore((s) => s.toggleMapNodeCollapsed)
  const addMapEdge = useStore((s) => s.addMapEdge)
  const removeMapEdge = useStore((s) => s.removeMapEdge)
  const setMapEdgeBendOffset = useStore((s) => s.setMapEdgeBendOffset)
  const setMapNodeSize = useStore((s) => s.setMapNodeSize)
  const pushUndo = useStore((s) => s.pushUndo)
  const removeMapEdgesByIds = useStore((s) => s.removeMapEdgesByIds)
  const toggleStruckForMapNodes = useStore((s) => s.toggleStruckForMapNodes)
  const setMapView = useStore((s) => s.setMapView)
  const openContextMenu = useStore((s) => s.openContextMenu)
  const addIdeaNode = useStore((s) => s.addIdeaNode)
  const addConnectedIdeaNodeFromMap = useStore((s) => s.addConnectedIdeaNodeFromMap)
  const addIdeaNodeChain = useStore((s) => s.addIdeaNodeChain)
  const addChapterNode = useStore((s) => s.addChapterNode)
  const selectConnectedNodes = useStore((s) => s.selectConnectedNodes)
  const mapSelectRequest = useStore((s) => s.mapSelectRequest)
  const clearMapSelectRequest = useStore((s) => s.clearMapSelectRequest)
  const deleteMapSelection = useStore((s) => s.deleteMapSelection)
  const duplicateSection = useStore((s) => s.duplicateSection)
  const duplicateSections = useStore((s) => s.duplicateSections)
  const duplicateIdeaNode = useStore((s) => s.duplicateIdeaNode)
  const linkMapNodesInOrder = useStore((s) => s.linkMapNodesInOrder)
  const unlinkMapNodes = useStore((s) => s.unlinkMapNodes)
  const ideaNodePresets = useStore((s) => s.ideaNodePresets)
  const addIdeaNodePreset = useStore((s) => s.addIdeaNodePreset)
  const deleteIdeaNodePreset = useStore((s) => s.deleteIdeaNodePreset)
  const updateIdeaNodePreset = useStore((s) => s.updateIdeaNodePreset)

  const canvasRef = useRef(null)
  const dragRef = useRef(null) // { type: 'node'|'pan'|'connect'|'select'|'bend'|'resize', ... }
  const [zoom, setZoom] = useState(() => (validView(useStore.getState().mapViews[scriptId]) || { zoom: 1 }).zoom)
  const zoomRef = useRef(zoom) // mirrors `zoom` synchronously — two zoomBy() calls in the same tick (e.g. a fast double-click on the +button, before React re-renders between them) would otherwise both read the same stale closured `zoom` and not compound
  const [pan, setPan] = useState(() => {
    const v = validView(useStore.getState().mapViews[scriptId])
    return v ? { x: v.x, y: v.y } : { x: 60, y: 40 }
  })
  const panRef = useRef(pan) // mirrors `pan` on every render — screenToWorld is called from the mousemove/mouseup effect below, whose closure is only refreshed when scriptId changes, so a plain closured `pan` goes stale (and connector-drag previews / rubber-band selection start pointing at the wrong spot) the moment the user pans without also changing zoom or script
  panRef.current = pan
  const [connectPreview, setConnectPreview] = useState(null) // { fromId, x, y } in world coords
  const [selectionBox, setSelectionBox] = useState(null) // { x1, y1, x2, y2 } in world coords
  const [snapGuides, setSnapGuides] = useState(null) // { x, y } world coords of the current alignment guide lines, or null on either axis when not snapped
  const [selectedEdgeId, setSelectedEdgeId] = useState(null)
  const [selectedNodeIds, setSelectedNodeIds] = useState([])
  // Focus on a problem: everything outside its frame is dimmed (nothing is hidden), and the view fits it.
  const focusRaw = useStore((s) => s.mapFocus[scriptId] || null)
  const setMapFocus = useStore((s) => s.setMapFocus)
  const addProblemNode = useStore((s) => s.addProblemNode)
  const groupIntoProblem = useStore((s) => s.groupIntoProblem)
  const toggleWayOut = useStore((s) => s.toggleWayOut)
  const syncFrames = useStore((s) => s.syncFrames)
  const growFrameFor = useStore((s) => s.growFrameFor)
  const toggleProblemFolded = useStore((s) => s.toggleProblemFolded)
  const [focusHide, setFocusHide] = useState(false) // while focused: hide the rest instead of dimming it
  const focusId = focusRaw && isProblemNode(script.mapLayout.nodes[focusRaw]) ? focusRaw : null
  const viewBeforeFocus = useRef(null) // where the view was before focusing, put back when the focus is cleared
  const [ideaMenuOpen, setIdeaMenuOpen] = useState(false)
  // Opened by the keybind with the mouse over the map: the menu appears at
  // the cursor ({x, y} screen, world = where the node goes); null = the
  // toolbar dropdown. Highlighted row for arrow keys / Enter.
  const [ideaMenuAt, setIdeaMenuAt] = useState(null)
  const [ideaMenuIndex, setIdeaMenuIndex] = useState(0)
  const pointerRef = useRef(null) // last mouse position over the canvas (screen px)
  // Set while the idea menu was opened by pressing Tab at the end of a chain:
  // the node the new one grows out of, and whether the caret was in its text.
  const menuFromRef = useRef(null)
  const [presetManagerOpen, setPresetManagerOpen] = useState(false)
  const spaceDownRef = useRef(false)
  const mapClipboardRef = useRef([]) // [{id, type: 'section'|'idea'}] — Ctrl+C/V within the map, not the app-wide line clipboard

  // Defensive against a node getting deleted out from under a stale
  // selection (e.g. via the sidebar or another tab, not just this view).
  // Checked against mapLayout.nodes rather than script.sections so idea
  // nodes (which have no section behind them at all) count too.
  const validSelectedNodeIds = selectedNodeIds.filter((id) => script.mapLayout.nodes[id])

  useEffect(() => {
    ensureMapNodes(scriptId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptId, script.sections.length])

  // Puts the map back where you left it for this script (kept in app
  // settings — see mapViews in store.js). When nothing is remembered yet, or
  // the remembered spot no longer has a single node in view (they've been
  // moved or deleted since), it fits everything instead, like the Fit
  // button — otherwise you open onto empty canvas and have to go looking.
  // The cleanup saves the spot on the way out (leaving the map, or switching
  // script while in it); it reads the refs, not the `pan`/`zoom` state,
  // since this closure only refreshes when scriptId changes.
  // viewReady stays false until the view is real — restored, or fitted — so
  // the placeholder default is never saved as if it were somewhere you'd been.
  const viewReady = useRef(false)
  useEffect(() => {
    viewReady.current = false
    const saved = validView(useStore.getState().mapViews[scriptId])
    const view = saved || { x: 60, y: 40, zoom: 1 }
    setPan({ x: view.x, y: view.y })
    setZoom(view.zoom)
    zoomRef.current = view.zoom // setZoom alone won't reach it — see zoomRef's own declaration comment
    if (saved) viewReady.current = true
    let raf = 0
    let tries = 0
    const settle = () => {
      const rect = canvasRef.current && canvasRef.current.getBoundingClientRect()
      const placed = Object.values(script.mapLayout.nodes).filter((n) => Number.isFinite(n.x) && Number.isFinite(n.y))
      if (!placed.length) {
        viewReady.current = true
        return
      }
      // Not laid out yet: try again next frame.
      if (!rect || rect.width <= 0) {
        if (tries++ < 60) raf = requestAnimationFrame(settle)
        return
      }
      const sees =
        saved &&
        placed.some((n) => {
          const x = view.x + n.x * view.zoom
          const y = view.y + n.y * view.zoom
          return x < rect.width && x + (n.width || NODE_WIDTH) * view.zoom > 0 && y < rect.height && y + (n.height || NODE_H) * view.zoom > 0
        })
      if (!sees) recenterView()
      viewReady.current = true
    }
    settle()
    return () => {
      cancelAnimationFrame(raf)
      if (viewReady.current) setMapView(scriptId, { x: panRef.current.x, y: panRef.current.y, zoom: zoomRef.current })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptId])

  // Saves the spot a moment after you stop panning or zooming — not on every
  // tick of a drag — so quitting the app with the map open (which never runs
  // the cleanup above) still finds it again. The refs hold the latest values
  // by the time the timer fires.
  const scriptIdRef = useRef(scriptId)
  scriptIdRef.current = scriptId
  useEffect(() => {
    const t = setTimeout(() => {
      if (viewReady.current) setMapView(scriptIdRef.current, { x: panRef.current.x, y: panRef.current.y, zoom: zoomRef.current })
    }, 700)
    return () => clearTimeout(t)
  }, [pan, zoom, setMapView])
  useEffect(() => {
    const onUnload = () => {
      if (viewReady.current) setMapView(scriptIdRef.current, { x: panRef.current.x, y: panRef.current.y, zoom: zoomRef.current })
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [setMapView])

  // Applies a selection computed by ContextMenu.jsx's "select connected
  // nodes" items (which can't reach this component's own local state
  // directly) — see mapSelectRequest in store.js.
  useEffect(() => {
    if (mapSelectRequest && mapSelectRequest.scriptId === scriptId) {
      setSelectedNodeIds(mapSelectRequest.ids)
      clearMapSelectRequest()
    }
  }, [mapSelectRequest, scriptId, clearMapSelectRequest])

  // Focusing a problem fits the view to its frame; clearing the focus puts the view back.
  useEffect(() => {
    const rect = canvasRef.current && canvasRef.current.getBoundingClientRect()
    if (!focusId) {
      const back = viewBeforeFocus.current
      viewBeforeFocus.current = null
      if (back) {
        setPan({ x: back.x, y: back.y })
        setZoom(back.zoom)
        zoomRef.current = back.zoom
      }
      return
    }
    const f = script.mapLayout.nodes[focusId]
    if (!rect || !f) return
    if (!viewBeforeFocus.current) viewBeforeFocus.current = { x: panRef.current.x, y: panRef.current.y, zoom: zoomRef.current }
    const { w, h } = nodeSize(f)
    const z = Math.max(ZOOM_MIN, Math.min(1.2, (rect.width - 120) / w, (rect.height - 120) / h))
    zoomRef.current = z
    setZoom(z)
    setPan({ x: rect.width / 2 - (f.x + w / 2) * z, y: rect.height / 2 - (f.y + h / 2) * z })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId])
  // The dimming: a data attribute (React never overwrites it) on everything outside the focused frame and what is in it.
  useEffect(() => {
    const inner = canvasRef.current && canvasRef.current.querySelector('.map-canvas-inner')
    if (!inner) return
    if (!focusId && !inner.querySelector('[data-dim]')) return
    const keep = focusId ? new Set([focusId, ...descendantIds(script.mapLayout.nodes, [focusId])]) : null
    inner.querySelectorAll('[data-section-id]').forEach((el) => {
      if (keep && !keep.has(el.dataset.sectionId)) el.setAttribute('data-dim', '1')
      else el.removeAttribute('data-dim')
    })
    inner.querySelectorAll('[data-edge-from]').forEach((el) => {
      if (keep && !(keep.has(el.dataset.edgeFrom) && keep.has(el.dataset.edgeTo))) el.setAttribute('data-dim', '1')
      else el.removeAttribute('data-dim')
    })
  })

  useEffect(() => {
    if (!ideaMenuOpen) return
    function onDocMouseDown(e) {
      if (!e.target.closest('.map-idea-menu-wrap, .map-idea-menu')) {
        menuFromRef.current = null
        setIdeaMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocMouseDown)
    return () => document.removeEventListener('mousedown', onDocMouseDown)
  }, [ideaMenuOpen])

  // A selection can mix section nodes and idea nodes — each kind goes
  // through its own delete action (sections need the content-confirm
  // check + real data cleanup, idea nodes are just removed outright).
  function deleteSelection(ids) {
    if (!ids.length) return
    const nodes = script.mapLayout.nodes
    const sectionIds = ids.filter((id) => isSectionNode(nodes[id]))
    const ideaIds = ids.filter((id) => !isSectionNode(nodes[id]))
    const targetSections = sectionIds.map((id) => script.sections.find((s) => s.id === id)).filter(Boolean)
    const needsConfirm = sectionIds.length > 0 && sectionsHaveContent(targetSections)
    const msg =
      sectionIds.length > 1
        ? 'Delete ' + sectionIds.length + ' sections? This removes their lines and checkpoints permanently.'
        : 'Delete this section? This removes its lines and checkpoints permanently.'
    if (!needsConfirm || window.confirm(msg)) {
      deleteMapSelection(scriptId, sectionIds, ideaIds)
      setSelectedNodeIds([])
    }
  }

  useEffect(() => {
    function onKeyDown(e) {
      // Space pans here, but on a focused button (say the Map toggle you just
      // clicked to open this view) it would also "click" it on release and send
      // you back to the script. Let the button go first.
      if (e.code === 'Space' && document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur()
      if (e.code === 'Space' && !e.repeat) {
        spaceDownRef.current = true
        if (canvasRef.current) canvasRef.current.style.cursor = 'grab'
      }
      // Computed up front and used to guard every node/edge-deleting branch
      // below — this listener is on `document`, so without it, typing a
      // real Backspace inside a node's title/text field (or a section
      // heading, or the idea-node preset manager) while some *other* node
      // or edge was left selected from an earlier click would silently
      // delete that selection instead of just erasing a character. That's
      // exactly what a leftover selection looks like: text you're actively
      // editing, and a node vanishing for no visible reason.
      const active = document.activeElement
      const isEditingText = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
      if (!isEditingText && (e.key === 'Delete' || e.key === 'Backspace') && selectedEdgeId) {
        removeMapEdge(scriptId, selectedEdgeId)
        setSelectedEdgeId(null)
        return
      }
      if (!isEditingText && (e.key === 'Delete' || e.key === 'Backspace') && validSelectedNodeIds.length) {
        e.preventDefault()
        deleteSelection(validSelectedNodeIds)
        return
      }
      const st = useStore.getState()
      const combo = comboFromEvent(e)
      // Keybinds can be rebound to a plain key (e.g. "e" to link nodes). A
      // plain character typed into a text field — or a focused dropdown,
      // where letters jump between options — is just typing, never a map
      // shortcut.
      const plainKey = !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1
      if (plainKey && (isEditingText || (active && active.tagName === 'SELECT'))) return

      // While the idea-node menu is open, a number picks an item directly
      // (1 = Blank, 2+ = presets in order) — a keybind-driven way to spawn
      // one specific preset, not just a blank node.
      // Tab / Shift+Tab walks the chain: to the node this one points at (or the
      // one pointing at it). Typing in a node carries on typing in the next;
      // otherwise the next one is just selected, and Enter starts typing in it.
      // Off the end of a chain, Tab opens the add-idea menu for a new node
      // connected to this one.
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (ideaMenuOpen) {
          e.preventDefault()
          return
        }
        const inNode = active && active.closest ? active.closest('.map-node') : null
        const isTextField = active && (active.tagName === 'TEXTAREA' || (active.tagName === 'INPUT' && active.type === 'text'))
        let fromId = null
        let typing = false
        if (isTextField && inNode) {
          fromId = inNode.dataset.sectionId
          typing = true
        } else if (!isEditingText && (!active || active === document.body || inNode)) {
          fromId = inNode ? inNode.dataset.sectionId : validSelectedNodeIds[validSelectedNodeIds.length - 1]
        }
        if (fromId && script.mapLayout.nodes[fromId]) {
          e.preventDefault()
          if (e.repeat) return
          const forward = !e.shiftKey
          const target = chainNeighbour(fromId, forward)
          if (target) {
            if (typing) active.blur()
            setSelectedNodeIds([target])
            revealNode(target)
            if (typing) focusNodeField(target)
          } else if (forward) {
            openMenuAfterNode(fromId, typing)
          }
          return
        }
      }
      // Enter on a selected problem focuses on it.
      if (
        e.key === 'Enter' &&
        !ideaMenuOpen &&
        !isEditingText &&
        (!active || active === document.body) &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        validSelectedNodeIds.length === 1 &&
        isProblemNode(script.mapLayout.nodes[validSelectedNodeIds[0]])
      ) {
        e.preventDefault()
        setMapFocus(scriptId, validSelectedNodeIds[0])
        return
      }
      // Escape in a node's text leaves the field but keeps the node selected,
      // so Enter takes you straight back in.
      if (e.key === 'Escape' && !ideaMenuOpen && isEditingText && active.tagName === 'TEXTAREA') {
        const inNode = active.closest('.map-node')
        if (inNode) {
          active.blur()
          setSelectedNodeIds([inNode.dataset.sectionId])
          return
        }
      }
      if (
        e.key === 'Enter' &&
        !ideaMenuOpen &&
        !isEditingText &&
        (!active || active === document.body) &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        validSelectedNodeIds.length === 1
      ) {
        if (focusNodeField(validSelectedNodeIds[0])) {
          e.preventDefault()
          return
        }
      }
      if (ideaMenuOpen && !isEditingText) {
        if (e.key === 'Escape') {
          e.preventDefault()
          const from = menuFromRef.current
          menuFromRef.current = null
          setIdeaMenuOpen(false)
          if (from && from.typing) setTimeout(() => focusNodeField(from.nodeId), 0)
          return
        }
        // Arrow keys move the highlight (Blank + every preset), Enter picks it.
        const count = ideaNodePresets.length + 1
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          setIdeaMenuIndex((i) => (i + (e.key === 'ArrowDown' ? 1 : count - 1)) % count)
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          const i = Math.min(ideaMenuIndex, count - 1)
          handleAddIdeaNode(i === 0 ? undefined : ideaNodePresets[i - 1], ideaMenuAt && ideaMenuAt.world)
          return
        }
        const n = parseInt(e.key, 10)
        if (!isNaN(n) && n >= 1 && n <= ideaNodePresets.length + 1) {
          e.preventDefault()
          handleAddIdeaNode(n === 1 ? undefined : ideaNodePresets[n - 2], ideaMenuAt && ideaMenuAt.world)
          return
        }
      }

      // Esc clears the focus on a problem (after anything that wants Esc for itself, above).
      if (e.key === 'Escape' && !ideaMenuOpen && !presetManagerOpen && !isEditingText && focusId && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        setMapFocus(scriptId, null)
        return
      }
      // Arrow keys nudge the selected nodes (Shift = a bigger step). Only when
      // nothing is being typed into and no menu wants the arrows.
      if (
        !isEditingText &&
        !ideaMenuOpen &&
        validSelectedNodeIds.length &&
        !(active && active.tagName === 'SELECT') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault()
        const step = e.shiftKey ? 50 : 10
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        st.nudgeMapNodes(scriptId, validSelectedNodeIds, dx, dy)
        return
      }
      if (combo === st.keybinds.mapAddSection) {
        e.preventDefault()
        handleAddSection()
        return
      }
      if (combo === st.keybinds.mapToggleSummaries) {
        e.preventDefault()
        if (validSelectedNodeIds.length) {
          validSelectedNodeIds.forEach((id) => toggleMapNodeCollapsed(scriptId, id))
        } else {
          toggleMapHideSummaries(scriptId)
        }
        return
      }
      if (combo === st.keybinds.mapHideBars) {
        e.preventDefault()
        toggleMapHideBars()
        return
      }
      // These two work while you are typing in a node too (a Ctrl combo never types anything):
      // they act on the node you are in.
      const editingNodeId = isEditingText && active.closest && active.closest('.map-node') ? active.closest('.map-node').dataset.sectionId : null
      if (combo === st.keybinds.mapGroupProblem && (!isEditingText || editingNodeId)) {
        e.preventDefault()
        if (!e.repeat) groupOrAddProblem(undefined, editingNodeId ? (validSelectedNodeIds.includes(editingNodeId) ? validSelectedNodeIds : [editingNodeId]) : undefined)
        return
      }
      if (combo === st.keybinds.mapWayOut && (!isEditingText || editingNodeId)) {
        e.preventDefault()
        if (e.repeat) return
        const targetId = editingNodeId || (validSelectedNodeIds.length === 1 ? validSelectedNodeIds[0] : null)
        const tn = targetId && script.mapLayout.nodes[targetId]
        if (tn && tn.parent && script.mapLayout.nodes[tn.parent]) toggleWayOut(scriptId, targetId)
        else useStore.getState().flashSaved('Select one node inside a problem first, then mark it as the way out')
        return
      }
      if (combo === st.keybinds.mapAddIdeaNode) {
        e.preventDefault()
        if (e.repeat) return
        setPresetManagerOpen(false)
        menuFromRef.current = null
        if (ideaMenuOpen) {
          setIdeaMenuOpen(false)
          return
        }
        // At the mouse if it's over the map (the node goes there too),
        // otherwise under the toolbar button.
        const ptr = pointerRef.current
        const rect = canvasRef.current && canvasRef.current.getBoundingClientRect()
        const inside = ptr && rect && ptr.x >= rect.left && ptr.x <= rect.right && ptr.y >= rect.top && ptr.y <= rect.bottom
        setIdeaMenuAt(inside ? { x: ptr.x, y: ptr.y, world: screenToWorld(ptr.x, ptr.y) } : null)
        setIdeaMenuIndex(0)
        setIdeaMenuOpen(true)
        return
      }
      const noteSel = window.getSelection()
      const noteTextSelected = !!(noteSel && !noteSel.isCollapsed && noteSel.anchorNode && noteSel.anchorNode.parentElement && noteSel.anchorNode.parentElement.closest('.ft-list'))
      if (!isEditingText && !noteTextSelected && combo === 'ctrl+c' && validSelectedNodeIds.length) {
        e.preventDefault()
        const nodes = script.mapLayout.nodes
        // Chapter nodes duplicate through the same generic path as idea
        // nodes (duplicateIdeaNode just clones whatever's there regardless
        // of type) — only real sections need the dedicated section path.
        mapClipboardRef.current = validSelectedNodeIds.map((id) => ({ id, type: isSectionNode(nodes[id]) ? 'section' : 'idea' }))
        return
      }
      if (!isEditingText && combo === 'ctrl+v' && mapClipboardRef.current.length) {
        e.preventDefault()
        const newIds = mapClipboardRef.current
          .map((item) => (item.type === 'idea' ? duplicateIdeaNode(scriptId, item.id) : duplicateSection(scriptId, item.id)))
          .filter(Boolean)
        if (newIds.length) setSelectedNodeIds(newIds)
      }
      if (!isEditingText && combo === st.keybinds.duplicate && validSelectedNodeIds.length) {
        e.preventDefault()
        const nodes = script.mapLayout.nodes
        const sectionIds = validSelectedNodeIds.filter((id) => isSectionNode(nodes[id]))
        const ideaIds = validSelectedNodeIds.filter((id) => !isSectionNode(nodes[id]))
        const newIds = [
          ...(sectionIds.length ? duplicateSections(scriptId, sectionIds) : []),
          ...ideaIds.map((id) => duplicateIdeaNode(scriptId, id)).filter(Boolean)
        ]
        if (newIds.length) setSelectedNodeIds(newIds)
      }
      if (combo === st.keybinds.strike) {
        // Falls back to whichever node's title/summary field is actually
        // focused when nothing's click-selected — there's no way yet to
        // strike just the selected *text* inside one (that needs these
        // fields to become rich-text editors, like line-text already is —
        // a bigger change on its own), so silently doing nothing while
        // editing would make this keybind feel broken for a real, likely
        // way someone reaches for it: select some text, hit strike.
        // Striking the whole node instead is a real fallback, not a no-op.
        const editingNodeId = isEditingText && active.closest && active.closest('[data-section-id]')?.dataset.sectionId
        const targetIds = validSelectedNodeIds.length ? validSelectedNodeIds : editingNodeId ? [editingNodeId] : []
        if (targetIds.length) {
          e.preventDefault()
          if (editingNodeId) active.blur()
          toggleStruckForMapNodes(scriptId, targetIds)
        }
      }
      if (!isEditingText && combo === st.keybinds.mapLinkNodes && validSelectedNodeIds.length >= 2) {
        e.preventDefault()
        // Holding the key down auto-repeats; the first press already linked them.
        if (!e.repeat) linkMapNodesInOrder(scriptId, validSelectedNodeIds)
      }
      if (!isEditingText && combo === st.keybinds.mapUnlinkNodes && validSelectedNodeIds.length >= 2) {
        e.preventDefault()
        if (!e.repeat) unlinkMapNodes(scriptId, validSelectedNodeIds)
      }
      if (!isEditingText && combo === st.keybinds.mapSelectDownstream && validSelectedNodeIds.length) {
        e.preventDefault()
        setSelectedNodeIds(selectConnectedNodes(scriptId, validSelectedNodeIds, 'forward'))
      }
      if (!isEditingText && combo === st.keybinds.mapSelectUpstream && validSelectedNodeIds.length) {
        e.preventDefault()
        setSelectedNodeIds(selectConnectedNodes(scriptId, validSelectedNodeIds, 'backward'))
      }
      if (!isEditingText && combo === st.keybinds.mapSelectConnected && validSelectedNodeIds.length) {
        e.preventDefault()
        setSelectedNodeIds(selectConnectedNodes(scriptId, validSelectedNodeIds, 'both'))
      }
    }
    function onKeyUp(e) {
      if (e.code === 'Space') {
        spaceDownRef.current = false
        if (canvasRef.current) canvasRef.current.style.cursor = ''
      }
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('keyup', onKeyUp)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('keyup', onKeyUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEdgeId, validSelectedNodeIds, scriptId, removeMapEdge, pan, zoom, ideaMenuOpen, ideaMenuAt, ideaMenuIndex, ideaNodePresets])

  // Reads pan/zoom from the refs (always current) rather than closing over
  // the state values directly, so this stays correct even when called from
  // the mousemove/mouseup effect below, whose own closure only refreshes
  // when scriptId changes.
  function screenToWorld(clientX, clientY) {
    const rect = canvasRef.current.getBoundingClientRect()
    return { x: (clientX - rect.left - panRef.current.x) / zoomRef.current, y: (clientY - rect.top - panRef.current.y) / zoomRef.current }
  }

  // Takes a multiplier (relative to the current zoom) rather than an
  // absolute value, and reads/writes zoomRef synchronously, so repeated
  // calls in the same tick (double-clicking a zoom button, or a fast
  // wheel-zoom burst) always compound against the latest value instead of
  // the tick's stale closured `zoom`.
  function zoomBy(clientX, clientY, factor) {
    const rect = canvasRef.current.getBoundingClientRect()
    const localX = clientX - rect.left
    const localY = clientY - rect.top
    const oldZoom = zoomRef.current
    const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, oldZoom * factor))
    setPan((p) => ({
      x: localX - ((localX - p.x) / oldZoom) * clamped,
      y: localY - ((localY - p.y) / oldZoom) * clamped
    }))
    zoomRef.current = clamped
    setZoom(clamped)
  }

  function zoomByCenter(factor) {
    const rect = canvasRef.current.getBoundingClientRect()
    zoomBy(rect.left + rect.width / 2, rect.top + rect.height / 2, factor)
  }

  // Fits every node on screen at once, centered — a single button that
  // recovers from "I panned/zoomed away and can't find my way back,"
  // rather than requiring a minimap just to reorient.
  function recenterView() {
    if (!canvasRef.current) return
    const rect = canvasRef.current.getBoundingClientRect()
    // Frames the middle of the nodes' bounding box; a node without a
    // position yet (repaired by ensureMapNodes) would drag it to the origin.
    const nodeList = Object.values(script.mapLayout.nodes).filter((n) => Number.isFinite(n.x) && Number.isFinite(n.y))
    if (!nodeList.length) {
      zoomRef.current = 1
      setZoom(1)
      setPan({ x: rect.width / 2, y: rect.height / 2 })
      return
    }
    const minX = Math.min(...nodeList.map((n) => n.x))
    const minY = Math.min(...nodeList.map((n) => n.y))
    const maxX = Math.max(...nodeList.map((n) => n.x + nodeSize(n).w))
    const maxY = Math.max(...nodeList.map((n) => n.y + nodeSize(n).h))
    const padding = 60
    const fitZoom = Math.min((rect.width - padding * 2) / (maxX - minX), (rect.height - padding * 2) / (maxY - minY))
    const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, isFinite(fitZoom) && fitZoom > 0 ? fitZoom : 1))
    zoomRef.current = clamped
    setZoom(clamped)
    setPan({ x: rect.width / 2 - ((minX + maxX) / 2) * clamped, y: rect.height / 2 - ((minY + maxY) / 2) * clamped })
  }

  function handleWheel(e) {
    e.preventDefault()
    if (e.ctrlKey || e.metaKey) {
      zoomBy(e.clientX, e.clientY, e.deltaY < 0 ? 1.08 : 1 / 1.08)
    } else {
      setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }))
    }
  }

  function startPan(e) {
    dragRef.current = { type: 'pan', startX: e.clientX, startY: e.clientY, panStart: pan }
    if (canvasRef.current) canvasRef.current.style.cursor = 'grabbing'
  }

  function handleCanvasMouseDown(e) {
    if (e.button === 1 || (e.button === 0 && spaceDownRef.current)) {
      e.preventDefault()
      startPan(e)
      return
    }
    if (e.button !== 0) return
    if (e.target.closest('.map-node') || e.target.closest('.problem-frame-head') || e.target.closest('.problem-frame-grip') || e.target.closest('.map-edge-hit')) return
    // Same fix as the node-drag one above (see handleNodeMouseDown): a
    // rubber-band select drag starting on empty canvas is exactly the kind
    // of large, fast pointer sweep that triggers the browser's native
    // text-selection-drag if nothing suppresses it — and since this drag
    // can span the *entire* visible canvas, the result looks like
    // "everything" getting highlighted at once, not just one node's title.
    // preventDefault() here also blocks the *other* thing a real mousedown
    // would normally do for free: shifting focus off whatever text field
    // was being edited. Without blurring it ourselves first, a node's
    // title/summary field stays "active" after clicking empty canvas — its
    // onBlur commit never runs, and every selection-dependent action after
    // that (select, duplicate, copy/paste) silently keeps acting on stale
    // state instead of what's actually on screen.
    blurActiveEditableField()
    e.preventDefault()
    setSelectedEdgeId(null)
    const world = screenToWorld(e.clientX, e.clientY)
    dragRef.current = { type: 'select', startWorld: world, curWorld: world, shiftKey: e.shiftKey }
    if (!e.shiftKey) setSelectedNodeIds([])
  }

  function handleNodeMouseDown(e, sectionId) {
    if (e.button === 1 || spaceDownRef.current) return
    if (e.button !== 0) return
    const node = script.mapLayout.nodes[sectionId]
    if (!node) return
    // Without this, dragging a node (most noticeably a multi-node group,
    // where the pointer inevitably crosses over other nodes' text) lets the
    // browser's native text-selection-drag kick in at the same time as the
    // move — titles/summaries start highlighting instead of just the nodes
    // sliding. Titles are already double-click-to-edit, so a plain
    // mousedown-drag on a card is never meant to select its text anyway.
    // Blur first — see the identical comment in handleCanvasMouseDown.
    blurActiveEditableField()
    e.preventDefault()
    const isPartOfSelection = validSelectedNodeIds.includes(sectionId) && validSelectedNodeIds.length > 1
    const picked = isPartOfSelection ? validSelectedNodeIds : [sectionId]
    // A frame carries what is inside it.
    const groupIds = [...new Set([...picked, ...descendantIds(script.mapLayout.nodes, picked.filter((id) => isProblemNode(script.mapLayout.nodes[id])))])]
    const groupStart = {}
    groupIds.forEach((id) => {
      const n = script.mapLayout.nodes[id]
      if (n) groupStart[id] = { x: n.x, y: n.y }
    })
    dragRef.current = {
      type: 'node',
      sectionId,
      startX: e.clientX,
      startY: e.clientY,
      nodeStart: { x: node.x, y: node.y },
      groupIds,
      groupStart,
      moved: false,
      shiftKey: e.shiftKey
    }
  }

  function handleConnectorMouseDown(e, sectionId, side) {
    // A dot that already has a line attached disconnects it right away,
    // on mousedown — a plain click (no drag) then just removes it, and a
    // real drag continues on as a normal new-connection drag from the
    // now-empty point, letting the same pull-away motion either rewire it
    // to a different node or leave it disconnected if dropped on nothing.
    const touching = script.mapLayout.edges.filter((edge) => edge.from === sectionId || edge.to === sectionId)
    const edgeIdsHere = touching
      .filter((edge) => anchorSideForNode(edge, sectionId, script.mapLayout.nodes) === side)
      .map((edge) => edge.id)
    if (edgeIdsHere.length) removeMapEdgesByIds(scriptId, edgeIdsHere)
    const world = screenToWorld(e.clientX, e.clientY)
    dragRef.current = { type: 'connect', fromId: sectionId }
    setConnectPreview({ fromId: sectionId, x: world.x, y: world.y })
  }

  function handleBendMouseDown(e, edge, axis) {
    e.stopPropagation()
    e.preventDefault()
    blurActiveEditableField()
    pushUndo(scriptId) // once, at gesture start — see setMapEdgeBendOffset's own comment
    dragRef.current = {
      type: 'bend',
      edgeId: edge.id,
      axis,
      startClientPos: axis === 'x' ? e.clientX : e.clientY,
      startBendOffset: edge.bendOffset || 0
    }
  }

  function handleNodeContextMenu(e, sectionId) {
    // Right-clicked inside one of the node's text fields: capture the word
    // now (the same moment script lines do) and look it up, so the menu can
    // offer corrections for it.
    const el = e.target
    let spellKey = null
    if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && el.type === 'text'))) {
      const w = fieldWordAt(el)
      if (w) {
        spellKey = 'map:' + sectionId
        saveFieldWord(el, w.start, w.end, w.word)
        useStore.getState().runSpellCheck(spellKey, w.word)
      }
    }
    openContextMenu({ type: 'mapNode', scriptId, sectionId, selectedIds: validSelectedNodeIds, spellKey, x: e.clientX, y: e.clientY })
  }

  // ---- keyboard walk along the chain (Tab / Shift+Tab, Enter) ----
  // The first text box of a node (idea text, section summary).
  function focusNodeField(id) {
    const el = document.querySelector('.map-node[data-section-id="' + id + '"] textarea')
    if (!el) return false
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
    return true
  }

  // The node an edge leads on to (forward) or back from, or null at the end.
  function chainNeighbour(fromId, forward) {
    const cur = useStore.getState().scripts.find((sc) => sc.id === scriptId)
    if (!cur) return null
    const { nodes: ns, edges } = cur.mapLayout
    const ids = edges
      .filter((ed) => (forward ? ed.from : ed.to) === fromId)
      .map((ed) => (forward ? ed.to : ed.from))
      .filter((id) => id !== fromId && ns[id])
    return ids[0] || null
  }

  // Pans just far enough to bring a node fully into view.
  function revealNode(id) {
    const rect = canvasRef.current && canvasRef.current.getBoundingClientRect()
    const cur = useStore.getState().scripts.find((sc) => sc.id === scriptId)
    const n = cur && cur.mapLayout.nodes[id]
    if (!rect || !n) return
    const { w, h } = nodeSize(n)
    const z = zoomRef.current
    const p = panRef.current
    const m = 40
    const left = p.x + n.x * z
    const top = p.y + n.y * z
    const right = left + w * z
    const bottom = top + h * z
    let nx = p.x
    let ny = p.y
    if (left < m) nx += m - left
    else if (right > rect.width - m) nx -= right - (rect.width - m)
    if (top < m) ny += m - top
    else if (bottom > rect.height - m) ny -= bottom - (rect.height - m)
    if (nx !== p.x || ny !== p.y) setPan({ x: nx, y: ny })
  }

  // Tab at the end of a chain: the same menu the add-idea keybind opens (arrows
  // + Enter, or a number), beside the node, for a new node that grows out of it.
  function openMenuAfterNode(fromId, typing) {
    const cur = useStore.getState().scripts.find((sc) => sc.id === scriptId)
    const n = cur && cur.mapLayout.nodes[fromId]
    const rect = canvasRef.current && canvasRef.current.getBoundingClientRect()
    if (!n || !rect) return
    const { w, h } = nodeSize(n)
    const dir = threadEndDirection(fromId, cur.mapLayout.nodes, cur.mapLayout.edges) || 'down'
    const gapX = Math.max(280, w + 60)
    const gapY = Math.max(190, h + 50)
    const [dx, dy] = { up: [0, -gapY], down: [0, gapY], left: [-gapX, 0], right: [gapX, 0] }[dir]
    const z = zoomRef.current
    const p = panRef.current
    // Beside the node, so it covers neither the node nor where the new one lands.
    const onRight = dir !== 'right'
    const at = {
      x: rect.left + p.x + (onRight ? n.x + w + 12 : n.x) * z,
      y: rect.top + p.y + (onRight ? n.y : n.y + h + 8) * z,
      world: { x: n.x + dx + NODE_WIDTH / 2, y: n.y + dy + NODE_H / 2 }
    }
    if (typing) blurActiveEditableField()
    menuFromRef.current = { nodeId: fromId, typing }
    setPresetManagerOpen(false)
    setSelectedNodeIds([fromId])
    revealNode(fromId)
    setIdeaMenuAt(at)
    setIdeaMenuIndex(0)
    setIdeaMenuOpen(true)
  }

  // Manual resize — every map node type now has edge handles (see
  // ResizeHandles.jsx), not just the title-less diamond/parallelogram
  // idea nodes this started with. `startWidth`/`startHeight` are the
  // node's own last-measured world-unit size (node.width/height, kept in
  // sync by each node component's own ResizeObserver), not a fresh DOM
  // read here, so this never needs zoom-space conversion for its
  // *starting* point, only for the drag delta below. `axis` is which
  // edge was actually grabbed — 'x' (left/right) only changes width,
  // 'y' (top/bottom) only changes height, 'both' (corner, currently
  // unused but kept for that future) changes either.
  function handleResizeMouseDown(e, nodeId, startWidth, startHeight, axis) {
    e.stopPropagation()
    e.preventDefault()
    blurActiveEditableField()
    pushUndo(scriptId)
    dragRef.current = {
      type: 'resize',
      nodeId,
      axis: axis || 'both',
      startX: e.clientX,
      startY: e.clientY,
      startWidth,
      startHeight
    }
  }

  useEffect(() => {
    function onMouseMove(e) {
      const d = dragRef.current
      if (!d) return
      if (d.type === 'pan') {
        setPan({ x: d.panStart.x + (e.clientX - d.startX), y: d.panStart.y + (e.clientY - d.startY) })
      } else if (d.type === 'node') {
        // One undo step per drag (the first move of it), not per tick — so Ctrl+Z walks back through your moves one by one.
        if (!d.moved) pushUndo(scriptId)
        d.moved = true
        let dx = (e.clientX - d.startX) / zoom
        let dy = (e.clientY - d.startY) / zoom
        // Alt held = snapping off for this drag, same convention as
        // Figma/Sketch — an easy escape hatch for the rare time the user
        // wants a deliberately off-grid position. Freshly read from the
        // store (not the closured `script`, see this effect's own
        // eslint-disable note below) since other nodes' positions must be
        // current, not whatever they were when this effect last attached.
        if (!e.altKey) {
          const nodesNow = useStore.getState().scripts.find((sc) => sc.id === scriptId)?.mapLayout.nodes || {}
          const primaryNode = nodesNow[d.sectionId]
          if (primaryNode) {
            const { w, h } = nodeSize(primaryNode)
            const candX = d.nodeStart.x + dx
            const candY = d.nodeStart.y + dy
            const hiddenNow = foldedHidden(nodesNow)
            const others = Object.entries(nodesNow)
              .filter(([id, n]) => !d.groupIds.includes(id) && n.type !== 'problem' && !hiddenNow.has(id))
              .map(([, n]) => n)
            const snap = snapPosition(candX, candY, w, h, others, zoom)
            dx += snap.x - candX
            dy += snap.y - candY
            setSnapGuides(snap.guideX != null || snap.guideY != null ? { x: snap.guideX, y: snap.guideY } : null)
          }
        } else {
          setSnapGuides(null)
        }
        d.groupIds.forEach((id) => {
          const start = d.groupStart[id]
          if (start) setMapNodePosition(scriptId, id, start.x + dx, start.y + dy)
        })
      } else if (d.type === 'connect') {
        const world = screenToWorld(e.clientX, e.clientY)
        setConnectPreview({ fromId: d.fromId, x: world.x, y: world.y })
      } else if (d.type === 'select') {
        d.curWorld = screenToWorld(e.clientX, e.clientY)
        setSelectionBox({ x1: d.startWorld.x, y1: d.startWorld.y, x2: d.curWorld.x, y2: d.curWorld.y })
      } else if (d.type === 'bend') {
        const clientPos = d.axis === 'x' ? e.clientX : e.clientY
        const delta = (clientPos - d.startClientPos) / zoom
        setMapEdgeBendOffset(scriptId, d.edgeId, d.startBendOffset + delta)
      } else if (d.type === 'resize') {
        const dx = d.axis === 'y' ? 0 : (e.clientX - d.startX) / zoom
        const dy = d.axis === 'x' ? 0 : (e.clientY - d.startY) / zoom
        setMapNodeSize(scriptId, d.nodeId, Math.max(60, d.startWidth + dx), Math.max(40, d.startHeight + dy))
      }
    }
    function onMouseUp(e) {
      const d = dragRef.current
      if (d && d.type === 'connect') {
        const el = document.elementFromPoint(e.clientX, e.clientY)
        const targetCard = el && el.closest && el.closest('.map-node')
        if (targetCard && targetCard.dataset.sectionId && targetCard.dataset.sectionId !== d.fromId) {
          addMapEdge(scriptId, d.fromId, targetCard.dataset.sectionId)
        }
      } else if (d && d.type === 'resize') {
        syncFrames(scriptId, null, d.nodeId)
      } else if (d && d.type === 'node') {
        if (d.moved) syncFrames(scriptId, d.groupIds)
        if (!d.moved) {
          if (d.shiftKey) {
            setSelectedNodeIds((prev) => (prev.includes(d.sectionId) ? prev.filter((id) => id !== d.sectionId) : [...prev, d.sectionId]))
          } else {
            setSelectedNodeIds([d.sectionId])
          }
        }
      } else if (d && d.type === 'select') {
        const x1 = Math.min(d.startWorld.x, d.curWorld.x)
        const y1 = Math.min(d.startWorld.y, d.curWorld.y)
        const x2 = Math.max(d.startWorld.x, d.curWorld.x)
        const y2 = Math.max(d.startWorld.y, d.curWorld.y)
        const cur = useStore.getState()
        const curScript = cur.scripts.find((sc) => sc.id === scriptId)
        const nodesNow = curScript ? curScript.mapLayout.nodes : {}
        const hiddenNow = foldedHidden(nodesNow)
        const hitIds = Object.entries(nodesNow)
          .filter(([hid, n]) => {
            if (n.type === 'problem' || hiddenNow.has(hid)) return false // a frame is picked by its bar, not by a drag across it
            const { w, h } = nodeSize(n)
            return n.x < x2 && n.x + w > x1 && n.y < y2 && n.y + h > y1
          })
          .map(([id]) => id)
        if (hitIds.length) {
          setSelectedNodeIds((prev) => (d.shiftKey ? Array.from(new Set([...prev, ...hitIds])) : hitIds))
        }
        setSelectionBox(null)
      }
      dragRef.current = null
      setConnectPreview(null)
      setSnapGuides(null)
      if (canvasRef.current) canvasRef.current.style.cursor = spaceDownRef.current ? 'grab' : ''
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
    // Deliberately NOT depending on script.mapLayout.nodes/edges — those
    // change reference on every setMapNodePosition call, which fires on
    // every mousemove while dragging a node. Depending on them here would
    // tear down and rebuild these window listeners on every single
    // mousemove during a drag, which is what made dragging feel like it
    // "wasn't following the mouse". Fresh node/edge data is read via
    // useStore.getState() inside the handlers instead, right where it's
    // actually needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, scriptId])

  function goToSection(sectionId) {
    toggleMapView()
    jumpToSection(scriptId, sectionId, false)
  }

  // `at`, when given, is a world-space point (e.g. wherever the user
  // right-clicked) to center the new node on instead of the viewport —
  // used by the canvas right-click menu; the toolbar buttons call these
  // with no `at` and keep the original viewport-center placement.
  function viewportCenterWorld() {
    if (!canvasRef.current) return null
    const rect = canvasRef.current.getBoundingClientRect()
    return screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2)
  }

  // Only a real {x, y} point counts as `at`. A button wired straight to a
  // handler (onClick={handleAddSection}) hands it the click event, whose
  // missing x/y made a NaN position: the node saved as null, drew at the
  // origin, looked like nothing was created, and threw off Fit.
  function placementPoint(at) {
    return at && Number.isFinite(at.x) && Number.isFinite(at.y) ? at : viewportCenterWorld()
  }

  // At the cursor the menu goes to <body> (fixed positioning inside a
  // toolbar with a backdrop-filter, as some themes have, would be relative
  // to the toolbar instead of the window).
  const floatIfAtCursor = (el) => (ideaMenuAt ? createPortal(el, document.body) : el)

  // The floating idea menu's spot: at the cursor, kept on screen.
  function cursorMenuStyle(at, rows) {
    const w = 190
    const h = Math.min(280, rows * 32 + 12)
    return {
      position: 'fixed',
      left: Math.max(8, Math.min(at.x, window.innerWidth - w - 8)),
      top: Math.max(8, Math.min(at.y, window.innerHeight - h - 8))
    }
  }

  function handleAddSection(at) {
    const world = placementPoint(at)
    if (!world) return
    addSectionFromMap(scriptId, world.x - NODE_WIDTH / 2, world.y - NODE_H / 2)
  }

  function handleAddIdeaNode(preset, at) {
    const world = placementPoint(at)
    if (!world) return
    const x = world.x - NODE_WIDTH / 2
    const y = world.y - NODE_H / 2
    // A preset spawns its whole chain (If it has a "then add": the next
    // preset below it, linked); the lot ends up selected together.
    const ids = preset ? addIdeaNodeChain(scriptId, x, y, preset.id) : [addIdeaNode(scriptId, x, y, {})]
    const made = ids.filter(Boolean)
    // Opened with Tab off the end of a chain: the new node hangs off that one,
    // and if the caret was in it, carries on in the new one.
    const from = menuFromRef.current
    menuFromRef.current = null
    if (made.length && from) {
      addMapEdge(scriptId, from.nodeId, made[0])
      growFrameFor(scriptId, from.nodeId, made) // added inside a frame: the frame takes it in

      setSelectedNodeIds([made[0]])
      revealNode(made[0])
      if (from.typing) setTimeout(() => focusNodeField(made[0]), 0)
    } else if (made.length) {
      setSelectedNodeIds(made)
    }
    setIdeaMenuOpen(false)
  }

  // Fold a frame into a card / open it again.
  function foldProblem(id) {
    toggleProblemFolded(scriptId, id)
    setSelectedNodeIds([id])
  }
  // The "+ Add to this problem" button: the idea menu after the last node in the
  // frame (so the new one is connected to it), or in the middle of an empty frame.
  function addInsideFrame(frameId) {
    const cur = useStore.getState().scripts.find((sc) => sc.id === scriptId)
    if (!cur) return
    const ns = cur.mapLayout.nodes
    const members = Object.entries(ns).filter(([, n]) => n.parent === frameId && n.type === 'idea')
    const edgesNow = cur.mapLayout.edges
    const ends = members.filter(([id]) => !edgesNow.some((e) => e.from === id && ns[e.to] && ns[e.to].parent === frameId))
    const pool = ends.length ? ends : members
    const last = pool.sort((a, b) => b[1].y - a[1].y || b[1].x - a[1].x)[0]
    if (last) {
      openMenuAfterNode(last[0], false)
      return
    }
    const f = ns[frameId]
    const rect = canvasRef.current && canvasRef.current.getBoundingClientRect()
    if (!f || !rect) return
    const { w } = nodeSize(f)
    const world = { x: f.x + w / 2, y: f.y + 140 }
    const z = zoomRef.current
    const pn = panRef.current
    menuFromRef.current = null
    setPresetManagerOpen(false)
    setSelectedNodeIds([])
    setIdeaMenuAt({ x: rect.left + pn.x + world.x * z, y: rect.top + pn.y + world.y * z, world })
    setIdeaMenuIndex(0)
    setIdeaMenuOpen(true)
  }
  // Focus on a problem (dims the rest); null clears it.
  function focusProblem(id) {
    if (!id) return setMapFocus(scriptId, null)
    const cur = useStore.getState().scripts.find((sc) => sc.id === scriptId)
    if (cur && isProblemNode(cur.mapLayout.nodes[id])) setMapFocus(scriptId, id)
  }
  // With idea nodes selected, wraps them in a new problem; with nothing to wrap, adds an empty one.
  function groupOrAddProblem(at, pickIds) {
    const ns = script.mapLayout.nodes
    const ids = (pickIds || validSelectedNodeIds).filter((id) => ns[id] && (ns[id].type === 'idea' || ns[id].type === 'problem'))
    if (ids.length) {
      const pid = groupIntoProblem(scriptId, ids)
      if (pid) setSelectedNodeIds([pid])
      return
    }
    const world = placementPoint(at)
    if (!world) return
    const pid = addProblemNode(scriptId, world.x - NODE_WIDTH / 2, world.y - NODE_H / 2)
    if (pid) setSelectedNodeIds([pid])
  }

  function handleAddChapterNode(at) {
    const world = placementPoint(at)
    if (!world) return
    const newId = addChapterNode(scriptId, world.x - NODE_WIDTH / 2, world.y - NODE_H / 2)
    if (newId) setSelectedNodeIds([newId])
  }

  function handleCanvasContextMenu(e) {
    if (e.target.closest('.map-node') || e.target.closest('.map-edge-hit')) return
    e.preventDefault()
    blurActiveEditableField()
    const world = screenToWorld(e.clientX, e.clientY)
    openContextMenu({ type: 'mapCanvas', scriptId, worldX: world.x, worldY: world.y, x: e.clientX, y: e.clientY })
  }

  function handleAddInDirection(fromId, dir) {
    if (isIdeaNode(script.mapLayout.nodes[fromId])) {
      addConnectedIdeaNodeFromMap(scriptId, fromId, dir)
    } else {
      addConnectedSectionFromMap(scriptId, fromId, dir)
    }
  }

  // Everything below is derived from the layout alone, so it is worked out when
  // the layout changes, not on every render: panning and zooming only change
  // `pan`/`zoom`, and used to redo all of it (and re-render every node) per tick.
  const mapLayout = script.mapLayout
  const nodes = mapLayout.nodes
  const { order, litEdgeIds } = useMemo(() => computeMainThread(mapLayout), [mapLayout])
  // What each problem frame says: how many nodes are in it, and its way out.
  const hiddenIds = useMemo(() => foldedHidden(nodes), [nodes])
  const stillToCome = useCardsStillToCome(scriptId, nodes)
  const notYet = (id) => !!stillToCome && stillToCome.has(id)
  const { childCount, wayOutById, frames, depthById } = useMemo(() => {
    const counts = {}
    const outs = {}
    const list = []
    const short = (t) => (t.length > 70 ? t.slice(0, 68) + '…' : t)
    Object.keys(nodes).forEach((id) => {
      const n = nodes[id]
      if (n.type === 'problem') list.push(id)
      if (n.parent && nodes[n.parent]) {
        counts[n.parent] = (counts[n.parent] || 0) + 1
        if (n.exit) outs[n.parent] = short(n.type === 'problem' ? n.label || 'Untitled problem' : [n.title, n.text].filter(Boolean).join(': ') || 'Untitled idea')
      }
    })
    // Bigger frames first, so a frame inside another is drawn on top of it.
    list.sort((a, b) => {
      const sa = nodeSize(nodes[a])
      const sb = nodeSize(nodes[b])
      return sb.w * sb.h - sa.w * sa.h
    })
    const depths = {}
    list.forEach((id) => (depths[id] = ancestorChain(nodes, id).length))
    return { childCount: counts, wayOutById: outs, frames: list, depthById: depths }
  }, [nodes])
  // The lines: a link into a frame that is folded away is drawn to its card.
  const lines = useMemo(() => visibleLines(mapLayout), [mapLayout])
  // Built once per layout, reused per-edge below (each edge just filters
  // out its own two endpoints) rather than rebuilt inside the edges.map
  // loop — same box list, only the exclusion differs per edge.
  const routingObstacles = useMemo(
    () =>
      Object.entries(nodes)
        .filter(([id, n]) => (n.type !== 'problem' || n.folded) && !hiddenIds.has(id))
        .map(([id, n]) => ({
          id,
          x: n.x,
          y: n.y,
          width: n.type === 'problem' ? FOLD_W : n.width || NODE_WIDTH,
          // A real measured height (auto-sizing shape nodes) is trustworthy
          // as-is; anything else still only has the nominal NODE_H to go on,
          // so keep using the generous estimate for those.
          height: n.type === 'problem' ? FOLD_H : n.height || OBSTACLE_EST_HEIGHT
        })),
    [nodes, hiddenIds]
  )
  // Which connector dots each node has a line on, and the end-of-thread "+"
  // direction, from one pass over the edges. A node's Set is reused while its
  // sides are unchanged, so a memoised node does not re-render because some
  // other node moved.
  const sidesCache = useRef(new Map())
  const { sidesById, endDirById } = useMemo(() => {
    const incident = {}
    lines.forEach((edge) => {
      ;(incident[edge.from] = incident[edge.from] || []).push(edge)
      ;(incident[edge.to] = incident[edge.to] || []).push(edge)
    })
    const sides = {}
    const ends = {}
    const next = new Map()
    Object.keys(nodes).forEach((id) => {
      const mine = incident[id] || []
      const set = new Set(mine.map((edge) => anchorSideForNode(edge, id, nodes)).filter(Boolean))
      const old = sidesCache.current.get(id)
      const keep = old && old.size === set.size && [...set].every((x) => old.has(x)) ? old : set
      next.set(id, keep)
      sides[id] = keep
      // same rule as threadEndDirection(): nothing growing out of it, something feeding in
      const incoming = mine.filter((edge) => edge.to === id)
      if (mine.some((edge) => edge.from === id) || !incoming.length) {
        ends[id] = null
      } else {
        const src = nodes[incoming[incoming.length - 1].from]
        const me = nodes[id]
        if (!src || !me) ends[id] = null
        else {
          const dx = me.x - src.x
          const dy = me.y - src.y
          ends[id] = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'down' : 'up') : dx >= 0 ? 'right' : 'left'
        }
      }
    })
    sidesCache.current = next
    return { sidesById: sides, endDirById: ends }
  }, [nodes, lines])
  // The handlers handed to every node, stable across renders (they read the latest closures through a ref),
  // so React.memo on the node components can skip them.
  const handlersRef = useRef({})
  handlersRef.current = { handleNodeMouseDown, handleConnectorMouseDown, goToSection, handleAddInDirection, handleNodeContextMenu, handleResizeMouseDown, handleBendMouseDown, focusProblem, foldProblem, addInsideFrame }
  const stable = useMemo(
    () => ({
      onNodeMouseDown: (...a) => handlersRef.current.handleNodeMouseDown(...a),
      onConnectorMouseDown: (...a) => handlersRef.current.handleConnectorMouseDown(...a),
      onDoubleClick: (...a) => handlersRef.current.goToSection(...a),
      onAddInDirection: (...a) => handlersRef.current.handleAddInDirection(...a),
      onContextMenu: (...a) => handlersRef.current.handleNodeContextMenu(...a),
      onResizeMouseDown: (...a) => handlersRef.current.handleResizeMouseDown(...a),
      onBendMouseDown: (...a) => handlersRef.current.handleBendMouseDown(...a),
      onFocusProblem: (...a) => handlersRef.current.focusProblem(...a),
      onFoldProblem: (...a) => handlersRef.current.foldProblem(...a),
      onAddInside: (...a) => handlersRef.current.addInsideFrame(...a)
    }),
    []
  )
  // The routed lines: re-routed when nodes or edges change, not when the view pans or zooms.
  const edgeEls = useMemo(
    () =>
      lines.map((line) => {
        const from = nodes[line.from]
        const to = nodes[line.to]
        if (!from || !to) return null
        const edge = line.edge
        const [sideA, sideB] = pickSides(from, to)
        const a = sideAnchor(from, sideA)
        const b = sideAnchor(to, sideB)
        const obstacles = routingObstacles.filter((n) => n.id !== line.from && n.id !== line.to)
        const { axis, points, handle } = routeElbow(a, sideA, b, sideB, edge ? edge.bendOffset : undefined, obstacles)
        const d = pathFromPoints(points)
        // A line that only stands in for links crossing a problem's border: drawn, but nothing to grab.
        if (!edge) {
          return (
            <g key={line.id} className="map-edge-group is-proj">
              <path d={d} className="map-edge map-edge-proj" markerEnd="url(#map-arrow)" />
            </g>
          )
        }
        const lit = litEdgeIds.has(edge.id)
        const selected = selectedEdgeId === edge.id
        // A link between two nodes of the same problem is drawn in that problem's colour.
        const pfParent = from.parent && from.parent === to.parent && nodes[from.parent] ? from.parent : null
        const pf = pfParent ? (depthById[pfParent] || 0) % 3 : null
        return (
          <g key={edge.id} className={'map-edge-group' + (selected ? ' is-selected' : '')} data-edge-from={edge.from} data-edge-to={edge.to} data-pf={pf == null ? undefined : pf}>
            <path
              d={d}
              className={'map-edge-hit'}
              onClick={(e) => {
                e.stopPropagation()
                setSelectedEdgeId(edge.id)
              }}
            />
            <path
              d={d}
              className={'map-edge' + (lit ? ' is-lit' : '') + (selected ? ' is-selected' : '')}
              markerEnd={lit ? 'url(#map-arrow-lit)' : pf != null ? 'url(#map-arrow-pf' + pf + ')' : 'url(#map-arrow)'}
            />
            {/* Reroute handle — a fat invisible hit-circle plus a small
                visible dot, hover/selection-revealed in CSS (same
                convention as .map-node-connector). Dragging it moves
                edge.bendOffset via the shared 'bend' drag mode. */}
            <circle
              cx={handle.x}
              cy={handle.y}
              r="9"
              className="map-edge-bend-hit"
              style={{ cursor: axis === 'x' ? 'ew-resize' : 'ns-resize' }}
              onMouseDown={(e) => stable.onBendMouseDown(e, edge, axis)}
            />
            <circle cx={handle.x} cy={handle.y} r="3.5" className="map-edge-bend-handle" />
          </g>
        )
      }),
    [lines, nodes, routingObstacles, litEdgeIds, selectedEdgeId, stable, depthById]
  )

  return (
    <div className="main map-main">
      <div className="map-toolbar">
        <button className="icon-btn tb-icon" onClick={() => handleAddSection()} title={'Add section (' + keybinds.mapAddSection + ')'}>
          <Icon name="addSection" />
        </button>
        <div className="map-idea-menu-wrap" style={{ position: 'relative' }}>
          <button
            className={'icon-btn tb-icon tb-icon-menu' + (ideaMenuOpen ? ' active' : '')}
            onClick={() => {
              menuFromRef.current = null
              setIdeaMenuAt(null)
              setIdeaMenuIndex(0)
              setIdeaMenuOpen((v) => !v)
              setPresetManagerOpen(false)
            }}
            title={'Add idea node (' + keybinds.mapAddIdeaNode + ')'}
          >
            <Icon name="note" />
            <Icon name="chevron" size={9} className="tb-icon-caret" />
          </button>
          {ideaMenuOpen && floatIfAtCursor(
            <div
              className={'map-idea-menu' + (ideaMenuAt ? ' at-cursor' : '')}
              style={ideaMenuAt ? cursorMenuStyle(ideaMenuAt, ideaNodePresets.length + 2) : undefined}
            >
              {[null, ...ideaNodePresets].map((preset, i) => (
                <div
                  key={preset ? preset.id : 'blank'}
                  className={'map-idea-menu-item' + (i === ideaMenuIndex ? ' highlighted' : '')}
                  onMouseEnter={() => setIdeaMenuIndex(i)}
                  onClick={() => handleAddIdeaNode(preset || undefined, ideaMenuAt && ideaMenuAt.world)}
                >
                  <span className="map-idea-swatch" style={{ color: preset ? preset.color : 'var(--ink-faint)' }}>
                    <Icon name={((preset && SHAPES.find((s) => s.id === (preset.shape || 'rectangle'))) || SHAPES[0]).icon} size={13} />
                  </span>
                  {preset ? preset.label : 'Blank'}
                  {preset && preset.then && presetChain(ideaNodePresets, preset.id).length > 1 && (
                    <span className="map-idea-then" title="Spawns these after it, linked">
                      {presetChain(ideaNodePresets, preset.id)
                        .slice(1)
                        .map((p) => '→ ' + p.label)
                        .join(' ')}
                    </span>
                  )}
                  {i < 9 && <span className="map-idea-num">{i + 1}</span>}
                </div>
              ))}
              <div
                className="map-idea-menu-item map-idea-menu-manage"
                onClick={() => {
                  setPresetManagerOpen(true)
                  setIdeaMenuOpen(false)
                }}
              >
                Manage presets…
              </div>
            </div>
          )}
          {presetManagerOpen && (
            <PresetManager
              presets={ideaNodePresets}
              onAdd={addIdeaNodePreset}
              onDelete={deleteIdeaNodePreset}
              onUpdate={updateIdeaNodePreset}
              onClose={() => setPresetManagerOpen(false)}
            />
          )}
        </div>
        <button className="icon-btn tb-icon" onClick={() => handleAddChapterNode()} title="Add chapter — a group header for the Outline">
          <Icon name="layers" />
        </button>
        <button
          className="icon-btn tb-icon"
          onClick={() => groupOrAddProblem()}
          title={'Problem — wraps the selected idea nodes in one you can step inside, or adds an empty one (' + keybinds.mapGroupProblem + ')'}
        >
          <Icon name="problem" />
        </button>
        <div className="divider-v" />
        <button
          className={'icon-btn tb-icon' + (script.mapLayout.hideSummaries ? ' active' : '')}
          onClick={() => toggleMapHideSummaries(scriptId)}
          title={(script.mapLayout.hideSummaries ? 'Show summaries' : 'Hide summaries') + ' (' + keybinds.mapToggleSummaries + ')'}
        >
          <Icon name={script.mapLayout.hideSummaries ? 'eyeOff' : 'eye'} />
        </button>
        <button
          className={'icon-btn tb-icon' + (script.mapLayout.hideOutlines ? ' active' : '')}
          onClick={() => toggleMapHideOutlines(scriptId)}
          title={
            (script.mapLayout.hideOutlines ? 'Show' : 'Hide') +
            " idea nodes' colored outlines — the status dot keeps its color either way"
          }
        >
          <Icon name="noColor" />
        </button>
        <div className="divider-v" />
        <div className="tb-zoom">
          <button className="icon-btn tb-icon" onClick={() => zoomByCenter(1 / 1.2)} title="Zoom out">
            <Icon name="minus" size={12} />
          </button>
          <span className="tb-zoom-value">{Math.round(zoom * 100)}%</span>
          <button className="icon-btn tb-icon" onClick={() => zoomByCenter(1.2)} title="Zoom in">
            <Icon name="plus" size={12} />
          </button>
        </div>
        <button className="icon-btn tb-icon" onClick={recenterView} title="Fit every node on screen">
          <Icon name="fit" />
        </button>
        <button
          className={'icon-btn tb-icon' + (mapHideBars ? ' active' : '')}
          onClick={toggleMapHideBars}
          title={(mapHideBars ? 'Show' : 'Hide') + ' the top bars, leaving just this toolbar (' + keybinds.mapHideBars + ')'}
        >
          <Icon name="hideBars" />
        </button>
        <button
          className={'icon-btn tb-icon' + (padOpen ? ' active' : '')}
          onClick={toggleScratchpad}
          title={'Notepad — a floating pad for throwaway notes (' + keybinds.toggleScratchpad + ')'}
        >
          <Icon name="pad" />
        </button>
        <div className="topbar-spacer" />
        <span
          className="map-help"
          title={[
            'Drag on empty space to select',
            'Right-click for options',
            'Tab / Shift+Tab: next / previous connected node — off the end, it adds one',
            'Enter on a selected node: start typing in it (Esc to stop)',
            'Problems: Ctrl+G draws a frame around the selected idea nodes; Enter on a frame dims everything else (Esc shows it all again)',
            'Ctrl+C / Ctrl+V to duplicate',
            'Pull a connector dot onto another node to link them',
            'Click or pull a connected dot to disconnect it',
            'Hold Alt while dragging to skip snapping'
          ].join('\n')}
        >
          <Icon name="help" size={15} />
        </span>
      </div>
      <div
        className={'map-canvas' + (focusId ? ' has-focus' : '') + (focusId && focusHide ? ' focus-hide' : '')}
        ref={canvasRef}
        onMouseMove={(e) => (pointerRef.current = { x: e.clientX, y: e.clientY })}
        onMouseLeave={() => (pointerRef.current = null)}
        onWheel={handleWheel}
        onMouseDown={handleCanvasMouseDown}
        onContextMenu={handleCanvasContextMenu}
      >
        {script.sections.length === 0 && <div className="filter-empty">No sections yet.</div>}
        {focusId && (
          <div className="map-focus-pill" onMouseDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
            <Icon name="target" size={12} />
            <span>
              Focus: <b>{nodes[focusId] && nodes[focusId].label ? nodes[focusId].label : 'Untitled problem'}</b>
            </span>
            <span className="map-focus-seg" title="What happens to everything outside it">
              <button className={focusHide ? '' : 'active'} onClick={() => setFocusHide(false)}>
                Dim the rest
              </button>
              <button className={focusHide ? 'active' : ''} onClick={() => setFocusHide(true)}>
                Hide the rest
              </button>
            </span>
            <button className="map-crumb map-crumb-back" onClick={() => setMapFocus(scriptId, null)} title="Show everything again (Esc)">
              Show all
            </button>
          </div>
        )}
        <div className="map-canvas-inner" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          <svg className="map-edges-svg">
            <defs>
              <marker id="map-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="var(--ink-faint)" />
              </marker>
              <marker id="map-arrow-lit" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="var(--cyan)" />
              </marker>
              {['--amber', '--cyan', '--pink'].map((c, i) => (
                <marker key={c} id={'map-arrow-pf' + i} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0 L10,5 L0,10 z" fill={'var(' + c + ')'} />
                </marker>
              ))}
            </defs>
            {edgeEls}
            {connectPreview &&
              nodes[connectPreview.fromId] &&
              (() => {
                const a = centerOf(nodes[connectPreview.fromId])
                return <line x1={a.x} y1={a.y} x2={connectPreview.x} y2={connectPreview.y} className="map-edge map-edge-preview" />
              })()}
            {snapGuides && snapGuides.x != null && (
              <line x1={snapGuides.x} y1={-4000} x2={snapGuides.x} y2={4000} className="map-snap-guide" />
            )}
            {snapGuides && snapGuides.y != null && (
              <line x1={-4000} y1={snapGuides.y} x2={4000} y2={snapGuides.y} className="map-snap-guide" />
            )}
            {selectionBox && (
              <rect
                className="map-selection-box"
                x={Math.min(selectionBox.x1, selectionBox.x2)}
                y={Math.min(selectionBox.y1, selectionBox.y2)}
                width={Math.abs(selectionBox.x2 - selectionBox.x1)}
                height={Math.abs(selectionBox.y2 - selectionBox.y1)}
              />
            )}
          </svg>
          {script.sections.map((sec) => {
            const node = nodes[sec.id]
            if (!node || notYet(sec.id)) return null
            return (
              <MapNode
                key={sec.id}
                scriptId={scriptId}
                sec={sec}
                node={node}
                isMain={script.mapLayout.mainThreadId === sec.id}
                isLit={order.has(sec.id)}
                isSelected={validSelectedNodeIds.includes(sec.id)}
                order={order.get(sec.id)}
                hideSummaries={script.mapLayout.hideSummaries}
                threadEndDir={endDirById[sec.id]}
                connectedSides={sidesById[sec.id]}
                onNodeMouseDown={stable.onNodeMouseDown}
                onConnectorMouseDown={stable.onConnectorMouseDown}
                onDoubleClick={stable.onDoubleClick}
                onAddInDirection={stable.onAddInDirection}
                onContextMenu={stable.onContextMenu}
                onResizeMouseDown={stable.onResizeMouseDown}
              />
            )
          })}
          {Object.entries(nodes)
            .filter(([id, n]) => isIdeaNode(n) && !hiddenIds.has(id) && !notYet(id))
            .map(([id, node]) => (
              <IdeaNode
                key={id}
                scriptId={scriptId}
                id={id}
                node={node}
                isLit={order.has(id)}
                isSelected={validSelectedNodeIds.includes(id)}
                hideSummaries={script.mapLayout.hideSummaries}
                hideOutlines={script.mapLayout.hideOutlines}
                order={order.get(id)}
                threadEndDir={endDirById[id]}
                connectedSides={sidesById[id]}
                onNodeMouseDown={stable.onNodeMouseDown}
                onConnectorMouseDown={stable.onConnectorMouseDown}
                onAddInDirection={stable.onAddInDirection}
                onContextMenu={stable.onContextMenu}
                onResizeMouseDown={stable.onResizeMouseDown}
              />
            ))}
          {Object.entries(nodes)
            .filter(([id, n]) => isChapterNode(n) && !notYet(id))
            .map(([id, node]) => (
              <ChapterNode
                key={id}
                scriptId={scriptId}
                id={id}
                node={node}
                isSelected={validSelectedNodeIds.includes(id)}
                threadEndDir={endDirById[id]}
                connectedSides={sidesById[id]}
                onNodeMouseDown={stable.onNodeMouseDown}
                onConnectorMouseDown={stable.onConnectorMouseDown}
                onAddInDirection={stable.onAddInDirection}
                onContextMenu={stable.onContextMenu}
                onResizeMouseDown={stable.onResizeMouseDown}
              />
            ))}
          {/* Frames are drawn over the nodes, so a frame's bar is never hidden behind a neighbouring card; their middle lets clicks through. */}
          {frames
            .filter((id) => !hiddenIds.has(id))
            .map((id) => (
            <ProblemFrame
              key={id}
              scriptId={scriptId}
              id={id}
              node={nodes[id]}
              depth={depthById[id] || 0}
              isSelected={validSelectedNodeIds.includes(id)}
              isFocused={focusId === id}
              insideCount={childCount[id] || 0}
              wayOut={wayOutById[id] || null}
              onNodeMouseDown={stable.onNodeMouseDown}
              onContextMenu={stable.onContextMenu}
              onResizeMouseDown={stable.onResizeMouseDown}
              onFocus={stable.onFocusProblem}
              onFold={stable.onFoldProblem}
              onAddInside={stable.onAddInside}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

function PresetManager({ presets, onAdd, onDelete, onUpdate, onClose }) {
  const [label, setLabel] = useState('')
  const [color, setColor] = useState('#8a8d99')
  const [shape, setShape] = useState('rectangle')
  const ref = useRef(null)

  useEffect(() => {
    function onDocMouseDown(e) {
      if (ref.current && !ref.current.contains(e.target)) onClose()
    }
    document.addEventListener('mousedown', onDocMouseDown)
    return () => document.removeEventListener('mousedown', onDocMouseDown)
  }, [onClose])

  return (
    <div className="map-idea-menu map-preset-manager" ref={ref}>
      <div className="map-preset-manager-title">Idea node presets</div>
      {presets.map((p) => (
        <div key={p.id} className="map-preset-item">
          <div className="map-idea-menu-item map-preset-row">
            <input
              type="color"
              className="map-preset-color-input"
              value={p.color}
              title="Change preset color"
              onChange={(e) => onUpdate(p.id, { color: e.target.value })}
            />
            <ShapePicker value={p.shape || 'rectangle'} onChange={(s) => onUpdate(p.id, { shape: s })} />
            <input
              className="map-preset-label-input"
              style={{ flex: 1 }}
              value={p.label}
              title="Rename preset"
              onChange={(e) => onUpdate(p.id, { label: e.target.value })}
            />
            <button className="map-preset-delete" onClick={() => onDelete(p.id)} title="Delete preset">
              <Icon name="x" size={11} />
            </button>
          </div>
          {/* Chaining: using this preset also spawns the one picked here, below it and linked. */}
          <label className="map-preset-then" title="Spawn this preset too, right below it and linked to it">
            <span>then add</span>
            <select
              className="map-preset-then-select"
              value={presets.some((q) => q.id === p.then) ? p.then : ''}
              onChange={(e) => onUpdate(p.id, { then: e.target.value || null })}
            >
              <option value="">nothing</option>
              {presets
                .filter((q) => q.id !== p.id && !wouldLoop(presets, p.id, q.id))
                .map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label}
                  </option>
                ))}
            </select>
          </label>
        </div>
      ))}
      <div className="map-preset-add">
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          title="Preset color"
        />
        <ShapePicker value={shape} onChange={setShape} />
        <input
          className="map-preset-add-input"
          placeholder="New preset label…"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && label.trim()) {
              onAdd(label.trim(), color, shape)
              setLabel('')
            }
          }}
        />
        <button
          className="icon-btn"
          style={{ padding: '5px 8px' }}
          disabled={!label.trim()}
          onClick={() => {
            if (!label.trim()) return
            onAdd(label.trim(), color, shape)
            setLabel('')
          }}
        >
          Add
        </button>
      </div>
    </div>
  )
}
