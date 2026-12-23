import React, { memo, useEffect, useRef, useState } from 'react'
import { useStore } from '../../state/store.js'
import { catInfo } from '../../lib/model.js'
import { getInk } from '../../lib/html.js'
import Icon from '../icons.jsx'
import LineText from './LineText.jsx'
import TagMenu from './TagMenu.jsx'
import NoteBox from './NoteBox.jsx'
import TakesMenu from './TakesMenu.jsx'
import SynonymMenu from './SynonymMenu.jsx'
import {
  blankLineBreakBeforeCaret,
  captureWordSelection,
  caretAtStart,
  focusLineAtOffset,
  focusLineEnd,
  saveWordReplaceSelection,
  splitHtmlAtCaret
} from '../../state/lineRefs.js'
import { handleHorizontalNav, handleVerticalNav } from '../../lib/navigation.js'
import { beginLineDragSelect } from '../../state/dragSelect.js'
import { useDropIndicator } from '../../hooks/useDropIndicator.js'

const TOOLS_ZONE = 260 // px from the right edge of a line

// Drawn again only when something about this one line changes (memo, and
// selectors that answer "is it me?" instead of handing over the whole list) —
// a long script has hundreds of these on the page while you type in one.
function LineRow({ scriptId, sectionId, line, isFirst, isOnly, categories, underSub, heldCount }) {
  const key = sectionId + ':' + line.id
  const pushUndo = useStore((s) => s.pushUndo)
  const commitLineText = useStore((s) => s.commitLineText)
  const menuOpen = useStore((s) => s.openTagMenuFor === key)
  const openTagMenu = useStore((s) => s.openTagMenu)
  const toggleLineNote = useStore((s) => s.toggleLineNote)
  const toggleLineDone = useStore((s) => s.toggleLineDone)
  const deleteLine = useStore((s) => s.deleteLine)
  const indentLine = useStore((s) => s.indentLine)
  const toggleSubCollapsed = useStore((s) => s.toggleSubCollapsed)
  const toggleSubsection = useStore((s) => s.toggleSubsection)
  const splitLineOnEnter = useStore((s) => s.splitLineOnEnter)
  const deleteEmptyLineBackspace = useStore((s) => s.deleteEmptyLineBackspace)
  const mergeLineIntoPrevious = useStore((s) => s.mergeLineIntoPrevious)
  const deleteWholeLine = useStore((s) => s.deleteWholeLine)
  const outdentLine = useStore((s) => s.outdentLine)
  const reorderLine = useStore((s) => s.reorderLine)
  const moveCheckItemToLine = useStore((s) => s.moveCheckItemToLine)
  const flash = useStore((s) => s.jumpHighlightLineKey === key)
  const selected = useStore((s) => s.selectedLines.includes(key))
  const extendLineSelection = useStore((s) => s.extendLineSelection)
  const rangeSelectLines = useStore((s) => s.rangeSelectLines)
  const toggleLineSelected = useStore((s) => s.toggleLineSelected)
  const setSelectAnchor = useStore((s) => s.setSelectAnchor)
  const clearLineSelection = useStore((s) => s.clearLineSelection)
  const openContextMenu = useStore((s) => s.openContextMenu)
  const toggleLineBookmark = useStore((s) => s.toggleLineBookmark)
  const requestComment = useStore((s) => s.requestComment)
  const isResumePoint = useStore((s) => {
    const script = s.scripts.find((sc) => sc.id === scriptId)
    return !!script && script.resumeLineKey === key
  })
  const takesOpen = useStore((s) => s.takesMenuFor === key)
  const openTakesMenu = useStore((s) => s.openTakesMenu)
  const synonymOpen = useStore((s) => s.synonymMenuFor === key)
  const openSynonymMenu = useStore((s) => s.openSynonymMenu)
  const runSpellCheck = useStore((s) => s.runSpellCheck)
  const keybinds = useStore((s) => s.keybinds)

  const cat = line.categoryId ? catInfo({ categories }, line.categoryId) : null
  const showCheck = !!cat
  // The row's tools only exist while you point at its right end (where they float) or one of its
  // menus is open, so reading and clicking in the text never brings them up.
  const [pointed, setPointed] = useState(false)
  const showTools = pointed || menuOpen || takesOpen || synonymOpen
  const hasComment = !!line.text && line.text.indexOf('data-cmt') >= 0

  function handleFindSynonyms() {
    const captured = captureWordSelection(key)
    if (!captured) return
    saveWordReplaceSelection(key, captured.range)
    openSynonymMenu(key, captured.word)
  }

  const rootRef = useRef(null)
  const dropIndicator = useDropIndicator()
  useEffect(() => {
    if (flash && rootRef.current) {
      rootRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }, [flash])

  function handleKeyDown(e, el) {
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault()
      extendLineSelection(scriptId, key, e.key === 'ArrowDown' ? 1 : -1)
      el.blur()
      return
    }
    if (handleVerticalNav(e, el)) return
    if (handleHorizontalNav(e, el, false)) return
    if (e.key === 'Tab') {
      e.preventDefault()
      indentLine(scriptId, sectionId, line.id, e.shiftKey ? -1 : 1)
      focusLineEnd(key)
      return
    }
    // Ctrl+Enter on a subsection heading folds / unfolds it (like a Notion toggle).
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && line.sub) {
      e.preventDefault()
      toggleSubCollapsed(scriptId, sectionId, line.id)
      return
    }
    // Typing "## " (or "#" / "###") at the start of an empty line makes it a subsection heading.
    if (e.key === ' ' && !line.sub && !e.ctrlKey && !e.altKey && !e.metaKey && /^#{1,3}$/.test(el.textContent)) {
      e.preventDefault()
      el.innerHTML = ''
      commitLineText(scriptId, sectionId, line.id, '')
      toggleSubsection(scriptId, sectionId, line.id)
      return
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      const { before, after } = splitHtmlAtCaret(el)
      const newKey = splitLineOnEnter(scriptId, sectionId, line.id, before, after)
      // Mirror the truncation into this line's own DOM right away — focus
      // is about to move to the new line below (deferred via setTimeout),
      // which blurs this element, and its onBlur commits whatever is in
      // ref.current.innerHTML; without this it would still be the
      // pre-split full text, clobbering the store's correctly-truncated
      // value the moment blur fires.
      el.innerHTML = before
      if (newKey) focusLineAtOffset(newKey, 0)
      return
    }
    if (e.key === 'Delete') {
      e.preventDefault()
      const focusKey = deleteWholeLine(scriptId, sectionId, line.id)
      if (focusKey) focusLineEnd(focusKey)
      return
    }
    if (e.key === 'Backspace') {
      // A blank soft-wrapped line *within* this line's own text (a <br>
      // pair from Shift+Enter) isn't a line-boundary at all, so none of
      // the whole-line checks below ever see it — left alone, the browser's
      // native backspace-in-contenteditable behavior takes over here and
      // welds the two real lines of text together instead of just closing
      // the blank-line gap. Handled explicitly so it's not at the mercy of
      // whatever the browser's default happens to do.
      const blankBreak = blankLineBreakBeforeCaret(el)
      if (blankBreak) {
        e.preventDefault()
        blankBreak.remove()
        return
      }
      // Backspace at the very start of a heading turns it back into a plain line first (nothing is merged or deleted).
      if (line.sub && caretAtStart(el)) {
        e.preventDefault()
        toggleSubsection(scriptId, sectionId, line.id)
        return
      }
      const isEmpty = el.textContent.trim() === ''
      if (line.indent > 0 && caretAtStart(el)) {
        e.preventDefault()
        outdentLine(scriptId, sectionId, line.id)
        focusLineEnd(key)
        return
      }
      if (isEmpty && !isOnly) {
        e.preventDefault()
        const focusKey = deleteEmptyLineBackspace(scriptId, sectionId, line.id)
        if (focusKey) focusLineEnd(focusKey)
        return
      }
      if (!isEmpty && !isFirst && caretAtStart(el)) {
        e.preventDefault()
        const result = mergeLineIntoPrevious(scriptId, sectionId, line.id, el.innerHTML)
        if (result) focusLineAtOffset(result.key, result.offset)
        return
      }
    }
  }

  function handleMouseDown(e) {
    if (e.shiftKey && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      rangeSelectLines(scriptId, useStore.getState().selectAnchor || key, key)
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur()
      return
    }
    if (e.shiftKey) {
      e.preventDefault()
      toggleLineSelected(key)
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur()
      return
    }
    if (useStore.getState().selectedLines.length) {
      clearLineSelection()
    } else {
      setSelectAnchor(null)
    }
    beginLineDragSelect(key)
  }

  // Lines under a subsection heading sit a little to the right of it.
  const shift = line.indent * 22 + (underSub ? 16 : 0)
  const style = { marginLeft: shift }
  if (cat) style['--tag-color'] = cat.color

  return (
    <div
      ref={rootRef}
      className={
        'line' +
        (cat ? ' tagged' : '') +
        (line.struck ? ' struck' : '') +
        (flash ? ' jump-flash' : '') +
        (selected ? ' selected' : '') +
        (line.sub ? ' sub-head' : '') +
        (underSub ? ' in-sub' : '') +
        (isResumePoint ? ' resume-point' : '') +
        (dropIndicator.edge ? ' drop-indicator-' + dropIndicator.edge : '')
      }
      style={style}
      data-parent-sec={sectionId}
      data-line-id={line.id}
      onMouseMove={(e) => {
        if (!pointed && e.clientX > e.currentTarget.getBoundingClientRect().right - TOOLS_ZONE) setPointed(true)
      }}
      onMouseLeave={() => setPointed(false)}
      onContextMenu={(e) => {
        e.preventDefault()
        // Captured right here, synchronously, rather than lazily when
        // "Find synonyms" is actually clicked — by then the selection can
        // no longer be trusted. Confirmed this with a real user report:
        // selecting a word and using the keybind (captured immediately on
        // keydown) worked, but the same word via the right-click menu
        // resolved to the first word in the line instead — the real
        // right-click here evidently doesn't leave the line's selection
        // intact all the way through to a later menu-item click the way a
        // synthetic/manual test made it look like it would.
        const captured = captureWordSelection(key)
        if (captured) {
          saveWordReplaceSelection(key, captured.range)
          // Same reasoning as the synonym capture just above — checked
          // right here, on the real right-click, not lazily later.
          runSpellCheck(key, captured.word)
        }
        openContextMenu({
          type: 'line',
          scriptId,
          sectionId,
          lineId: line.id,
          x: e.clientX,
          y: e.clientY,
          synonymWord: captured ? captured.word : null
        })
      }}
      onDragOver={(e) => {
        dropIndicator.onDragOver(e, (ev) => ev.dataTransfer.types.includes('application/x-line') || ev.dataTransfer.types.includes('application/x-checkitem'))
      }}
      onDragLeave={dropIndicator.onDragLeave}
      onDrop={(e) => {
        const edge = dropIndicator.edge
        dropIndicator.clear()
        const lineData = e.dataTransfer.getData('application/x-line')
        if (lineData) {
          e.preventDefault()
          const { sec: fromSecId, line: fromLineId } = JSON.parse(lineData)
          if (fromSecId === sectionId && fromLineId !== line.id) {
            reorderLine(scriptId, sectionId, fromLineId, line.id, edge || 'before')
          }
          return
        }
        const checkData = e.dataTransfer.getData('application/x-checkitem')
        if (checkData) {
          e.preventDefault()
          e.stopPropagation()
          const { sec: fromSecId, item: itemId } = JSON.parse(checkData)
          moveCheckItemToLine(scriptId, fromSecId, itemId, sectionId, line.id)
        }
      }}
    >
      <div className="line-main">
        <span
          className="line-drag-handle"
          draggable="true"
          onClick={() => {
            toggleLineSelected(key)
            if (document.activeElement && document.activeElement.blur) document.activeElement.blur()
          }}
          onDragStart={(e) => {
            e.dataTransfer.setData('application/x-line', JSON.stringify({ sec: sectionId, line: line.id }))
            e.dataTransfer.effectAllowed = 'move'
          }}
          title="Click to select, drag to reorder or drop into a checkpoint"
        >
          <Icon name="grip" size={11} />
        </span>
        {line.sub && (
          <button
            className={'sub-chevron' + (line.subCollapsed ? ' collapsed' : '')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => toggleSubCollapsed(scriptId, sectionId, line.id)}
            title={line.subCollapsed ? 'Show the lines under this subsection' : 'Fold the lines under this subsection away'}
          >
            <Icon name="chevron" size={12} />
          </button>
        )}
        <LineText
          dataKey={key}
          value={line.text}
          placeholder={line.sub ? 'Heading' : 'Write a line...'}
          className={'line-text' + (line.sub ? ' sub-text' : '')}
          onFocus={() => pushUndo(scriptId)}
          onUndoPoint={(html) => {
            commitLineText(scriptId, sectionId, line.id, html)
            pushUndo(scriptId)
          }}
          onCommit={(html) => commitLineText(scriptId, sectionId, line.id, html)}
          onKeyDown={handleKeyDown}
          onMouseDown={handleMouseDown}
        />
        {line.sub && line.subCollapsed && (
          <span className="sub-count" onClick={() => toggleSubCollapsed(scriptId, sectionId, line.id)} title="Click to show them">
            {heldCount || 0} {heldCount === 1 ? 'line' : 'lines'}
          </span>
        )}
        {cat && (
          <span
            className="tag-pill"
            style={{ background: cat.color, color: getInk(cat.color), '--pill-c': cat.color }}
            onClick={() => openTagMenu(key)}
          >
            {cat.label}
          </span>
        )}
        {showCheck && (
          <button
            className={'done-indicator' + (line.done ? ' is-done' : '')}
            onClick={() => toggleLineDone(scriptId, sectionId, line.id)}
            title={line.done ? 'Recorded — click to mark not done' : 'Not recorded yet — click to mark done'}
          >
            <Icon name={line.done ? 'check' : 'x'} size={12} />
          </button>
        )}
        {/* What the line has (bookmark, comment, note, other takes) always shows, and takes only the room it needs. */}
        <div className="line-marks">
          {line.bookmarked && (
            <button className="line-btn has-bookmark" onClick={() => toggleLineBookmark(scriptId, sectionId, line.id)} title="Remove bookmark">
              <Icon name="bookmark" filled />
            </button>
          )}
          {hasComment && (
            <button className="line-btn has-comment" onMouseDown={(e) => e.preventDefault()} onClick={() => requestComment(key)} title={'Comment on this line — or on the text you have selected (' + keybinds.addComment + ')'}>
              <Icon name="comment" />
            </button>
          )}
          {line.note && (
            <button className="line-btn note-trigger has-note" onClick={() => toggleLineNote(scriptId, sectionId, line.id)} title="Note">
              <Icon name="note" />
            </button>
          )}
          {line.takes.length > 0 && (
            <button className="line-btn has-takes" onClick={() => openTakesMenu(key)} title={line.takes.length + ' other take(s) — click to view'}>
              <Icon name="layers" />
            </button>
          )}
        </div>
        {showTools && <div className="line-btns">
          <button
            className={'line-btn' + (line.bookmarked ? ' has-bookmark' : '')}
            onClick={() => toggleLineBookmark(scriptId, sectionId, line.id)}
            title={line.bookmarked ? 'Remove bookmark' : 'Bookmark this line'}
          >
            <Icon name="bookmark" filled={line.bookmarked} />
          </button>
          <button className="line-btn" onClick={() => openTagMenu(key)} title="Tag">
            <Icon name="tag" />
          </button>
          <button className="line-btn" onClick={handleFindSynonyms} title={'Find synonyms (' + keybinds.findSynonyms + ')'}>
            <Icon name="search" />
          </button>
          <button
            className={'line-btn' + (line.sub ? ' has-sub' : '')}
            // Keeps the cursor where it is while you click it.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => toggleSubsection(scriptId, sectionId, line.id)}
            title={line.sub ? 'Turn this subsection heading back into a normal line' : 'Make this line a subsection heading (' + keybinds.subsection + ')'}
          >
            <Icon name="heading" />
          </button>
          <button
            className={'line-btn' + (hasComment ? ' has-comment' : '')}
            // Keeps the text you selected (and the caret) while you click it.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => requestComment(key)}
            title={'Comment on this line — or on the text you have selected (' + keybinds.addComment + ')'}
          >
            <Icon name="comment" />
          </button>
          <button
            className={'line-btn note-trigger' + (line.note ? ' has-note' : '')}
            onClick={() => toggleLineNote(scriptId, sectionId, line.id)}
            title="Note"
          >
            <Icon name="note" />
          </button>
          <button className="line-btn del-btn" onClick={() => deleteLine(scriptId, sectionId, line.id)} title="Delete line">
            <Icon name="trash" />
          </button>
        </div>}
      </div>
      {menuOpen && <TagMenu scriptId={scriptId} sectionId={sectionId} line={line} categories={categories} />}
      {takesOpen && <TakesMenu scriptId={scriptId} sectionId={sectionId} line={line} />}
      {synonymOpen && <SynonymMenu scriptId={scriptId} sectionId={sectionId} lineId={line.id} />}
      {line.note && !line.noteOpen && (
        <div
          className="note-preview"
          style={{ marginLeft: shift }}
          onClick={() => toggleLineNote(scriptId, sectionId, line.id)}
          title="Click to open the full note"
        >
          {line.note}
        </div>
      )}
      {line.noteOpen && <NoteBox scriptId={scriptId} sectionId={sectionId} line={line} indent={shift / 22} />}
    </div>
  )
}

export default memo(LineRow)
