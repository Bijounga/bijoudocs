import React, { useEffect } from 'react'
import { useStore } from './state/store.js'
import Topbar from './components/Topbar.jsx'
import TitleBar from './components/TitleBar.jsx'
import Tooltip from './components/Tooltip.jsx'
import Scratchpad from './components/Scratchpad.jsx'
import TabBar from './components/TabBar.jsx'
import SectionTimeline from './components/SectionTimeline.jsx'
import Sidebar from './components/Sidebar.jsx'
import Inspector from './components/inspector/Inspector.jsx'
import EditorMain from './components/editor/EditorMain.jsx'
import DiffModal from './components/DiffModal.jsx'
import WhatsNewModal from './components/WhatsNewModal.jsx'
import SaveHistoryPanel from './components/SaveHistoryPanel.jsx'
import TeleprompterView from './components/TeleprompterView.jsx'
import ContextMenu from './components/ContextMenu.jsx'
import CommentBubble from './components/CommentBubble.jsx'
import PadBridge from './components/PadBridge.jsx'
import UpdateBanner from './components/UpdateBanner.jsx'
import SaveConflictBanner from './components/SaveConflictBanner.jsx'
import { useGlobalKeydown } from './hooks/useGlobalKeydown.js'
import { installGlobalDragSelectListeners } from './state/dragSelect.js'
import { THEME_TOKENS } from './lib/themeTokens.js'
import { activeVariant } from './lib/themeVariants.js'
import { startRefraction, stopRefraction } from './lib/glassRefraction.js'
import { startFlow, stopFlow } from './lib/flowMode.js'
import { themeAttrs, baseThemeOf } from './lib/themeFamilies.js'

export default function App() {
  const loaded = useStore((s) => s.loaded)
  const init = useStore((s) => s.init)
  const loadError = useStore((s) => s.loadError)
  const initApp = init
  const chooseDir = useStore((s) => s.chooseStorageDir)
  const resetDir = useStore((s) => s.resetStorageDir)
  const noteColor = useStore((s) => s.noteColor)
  const theme = useStore((s) => s.theme)
  const customThemes = useStore((s) => s.customThemes)
  const themeVariants = useStore((s) => s.themeVariants)
  const glassFrost = useStore((s) => s.glassFrost)
  const editorPageContrast = useStore((s) => s.editorPageContrast)
  const minimalMode = useStore((s) => s.minimalMode)
  const flowMode = useStore((s) => s.flowMode)
  const flowFade = useStore((s) => s.flowFade)
  const scripts = useStore((s) => s.scripts)
  const currentScriptId = useStore((s) => s.currentScriptId)
  const focusMode = useStore((s) => s.focusMode)
  const mapBarsHidden = useStore((s) => s.mapHideBars)
  const sidebarHidden = useStore((s) => s.sidebarHidden)
  const hideTags = useStore((s) => s.hideTags)
  const hideNotes = useStore((s) => s.hideNotes)
  const openTagMenuFor = useStore((s) => s.openTagMenuFor)
  const closeTagMenu = useStore((s) => s.closeTagMenu)
  const sectionJumpOpen = useStore((s) => s.sectionJumpOpen)
  const closeSectionJump = useStore((s) => s.closeSectionJump)
  const lineSearchOpen = useStore((s) => s.lineSearchOpen)
  const closeLineSearch = useStore((s) => s.closeLineSearch)
  const exportMenuOpen = useStore((s) => s.exportMenuOpen)
  const closeExportMenu = useStore((s) => s.closeExportMenu)
  const selectedLines = useStore((s) => s.selectedLines)
  const clearLineSelection = useStore((s) => s.clearLineSelection)
  const contextMenu = useStore((s) => s.contextMenu)
  const closeContextMenu = useStore((s) => s.closeContextMenu)
  const takesMenuFor = useStore((s) => s.takesMenuFor)
  const closeTakesMenu = useStore((s) => s.closeTakesMenu)
  const synonymMenuFor = useStore((s) => s.synonymMenuFor)
  const closeSynonymMenu = useStore((s) => s.closeSynonymMenu)
  const setUpdateStatus = useStore((s) => s.setUpdateStatus)
  const finishSaving = useStore((s) => s.finishSaving)

  useGlobalKeydown()

  useEffect(() => {
    init()
  }, [init])

  useEffect(() => {
    if (window.bijou.onUpdateStatus) window.bijou.onUpdateStatus(setUpdateStatus)
  }, [setUpdateStatus])

  // Closing the window waits until this answers (electron/main/index.js).
  useEffect(() => {
    if (!window.bijou.onFinishSaving) return undefined
    return window.bijou.onFinishSaving(() => {
      finishSaving().then(
        (ok) => window.bijou.finishedSaving(ok),
        () => window.bijou.finishedSaving(false)
      )
    })
  }, [finishSaving])

  useEffect(() => {
    document.documentElement.style.setProperty('--note-color', noteColor)
  }, [noteColor])

  // A built-in theme (a plain id) is just the data-theme attribute — its
  // colors live in styles.css. A custom one ('custom:'-prefixed) has no
  // CSS of its own, so every token gets set inline instead; switching
  // *away* from a custom theme has to clear those inline overrides again,
  // or they'd keep winning over whichever built-in's stylesheet rule
  // should apply now (inline style always beats a stylesheet selector).
  useEffect(() => {
    const custom = theme.startsWith('custom:') ? customThemes.find((t) => t.id === theme) : null
    // A variant (Ink Wash Night...) wears its base theme's data-theme plus its own data-variant.
    const attrs = custom ? { theme: 'dark', variant: '' } : themeAttrs(theme)
    document.documentElement.setAttribute('data-theme', attrs.theme)
    if (attrs.variant) document.documentElement.setAttribute('data-variant', attrs.variant)
    else document.documentElement.removeAttribute('data-variant')
    THEME_TOKENS.forEach(({ key }) => {
      if (custom) document.documentElement.style.setProperty(key, custom.colors[key])
      else document.documentElement.style.removeProperty(key)
    })
  }, [theme, customThemes])

  // Liquid Glass: the Frosted slider is one CSS variable, and the side panels
  // bend the picture at their rim (declared after the data-theme effect, so
  // the panels' corner radius is already the glass one when it is measured).
  useEffect(() => {
    document.documentElement.style.setProperty('--lg-frost', String(glassFrost))
  }, [glassFrost])
  useEffect(() => {
    if (theme === 'liquidGlass' || theme === 'liquidGlassDark') startRefraction()
    else stopRefraction()
  }, [theme, loaded])

  // Themes with background variations (see themeVariants.js) read the chosen
  // image from these variables; every other theme clears them.
  useEffect(() => {
    const root = document.documentElement.style
    const v = activeVariant(baseThemeOf(theme), themeVariants)
    if (v) {
      // Absolute, because a relative url() inside a custom property can
      // resolve against the stylesheet's folder instead of the page's in
      // the packaged build (where asset URLs are './assets/...').
      // A variant is either an image (url) or pure CSS (css: gradients).
      root.setProperty('--theme-wallpaper', v.css || 'url("' + new URL(v.url, document.baseURI).href + '")')
      // Repeating tiles (Doodle Club) set their own size, a number for a
      // square tile or [width, height]; photos cover.
      if (v.tile) {
        const [tw, th] = Array.isArray(v.tile) ? v.tile : [v.tile, v.tile]
        root.setProperty('--theme-wallpaper-size', tw + 'px ' + th + 'px')
        root.setProperty('--theme-wallpaper-repeat', 'repeat')
      } else {
        root.removeProperty('--theme-wallpaper-size')
        root.removeProperty('--theme-wallpaper-repeat')
      }
      root.setProperty('--theme-wallpaper-pos', v.position || 'center')
      root.setProperty('--theme-wallpaper-render', v.pixel ? 'pixelated' : 'auto')
      // A theme's built-in tint (Aero's green/blue wash) belongs to its own
      // default photo only; other variants opt out with overlay: false.
      if (v.overlay === false) {
        root.setProperty('--theme-wallpaper-overlay', 'none')
        root.setProperty('--theme-overlay-display', 'none')
      } else {
        root.removeProperty('--theme-wallpaper-overlay')
        root.removeProperty('--theme-overlay-display')
      }
    } else {
      root.removeProperty('--theme-wallpaper-overlay')
      root.removeProperty('--theme-overlay-display')
      root.removeProperty('--theme-wallpaper-size')
      root.removeProperty('--theme-wallpaper-repeat')
      root.removeProperty('--theme-wallpaper')
      root.removeProperty('--theme-wallpaper-pos')
      root.removeProperty('--theme-wallpaper-render')
    }
  }, [theme, themeVariants])

  useEffect(() => {
    document.documentElement.setAttribute('data-editor-contrast', editorPageContrast ? 'on' : 'off')
  }, [editorPageContrast])
  useEffect(() => {
    document.documentElement.setAttribute('data-minimal', minimalMode ? 'on' : 'off')
  }, [minimalMode])
  // Flow mode (lib/flowMode.js). The strength is two opacities: the lines beside yours, and the rest.
  useEffect(() => {
    if (!flowMode) return undefined
    startFlow()
    return stopFlow
  }, [flowMode])
  useEffect(() => {
    const style = document.documentElement.style
    style.setProperty('--flow-near', String(1 - (0.6 * flowFade) / 100))
    style.setProperty('--flow-far', String(1 - (0.92 * flowFade) / 100))
  }, [flowFade])
  // Ctrl + / - / 0 zoom the script text (the main process keeps them from zooming the window).
  useEffect(() => {
    if (!window.bijou || !window.bijou.onZoomKey) return undefined
    const off = window.bijou.onZoomKey((dir) => {
      const st = useStore.getState()
      if (st.mapViewOpen || st.teleprompterOpen) return
      if (dir === 'in') st.zoomIn()
      else if (dir === 'out') st.zoomOut()
      else st.zoomReset()
    })
    // Ctrl + wheel over the script does the same (the window's own pinch/wheel zoom is switched off).
    const wheel = (e) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      const st = useStore.getState()
      if (st.mapViewOpen || st.teleprompterOpen) return
      if (!e.target.closest || !e.target.closest('.editor-wrap')) return
      if (e.deltaY < 0) st.zoomIn()
      else if (e.deltaY > 0) st.zoomOut()
    }
    window.addEventListener('wheel', wheel, { passive: false })
    return () => {
      window.removeEventListener('wheel', wheel)
      if (typeof off === 'function') off()
    }
  }, [])

  useEffect(() => installGlobalDragSelectListeners(), [])

  // While you type, the line tools under a resting mouse stay out of the way; moving the mouse brings them back.
  useEffect(() => {
    const root = document.documentElement
    const typing = (e) => {
      if (e.target.closest && e.target.closest('.line-text')) root.setAttribute('data-typing', '')
    }
    // The browser also reports a "move" when the page shifts under a still mouse, with no distance.
    const moved = (e) => {
      if (e.movementX || e.movementY) root.removeAttribute('data-typing')
    }
    document.addEventListener('input', typing)
    document.addEventListener('mousemove', moved)
    return () => {
      document.removeEventListener('input', typing)
      document.removeEventListener('mousemove', moved)
    }
  }, [])

  useEffect(() => {
    if (!selectedLines.length) return
    function onMouseDown(e) {
      if (!e.target.closest('.line-text')) clearLineSelection()
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [selectedLines.length, clearLineSelection])

  useEffect(() => {
    // Lets scripts/cdp.mjs inspect live state during development.
    if (import.meta.env.DEV) window.__bijouStore = useStore
  }, [])

  useEffect(() => {
    if (!openTagMenuFor) return
    function onDocClick(e) {
      if (!e.target.closest('.tag-menu') && !e.target.closest('.tag-pill') && !e.target.closest('.line-btn')) {
        closeTagMenu()
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [openTagMenuFor, closeTagMenu])

  useEffect(() => {
    if (!takesMenuFor) return
    function onDocClick(e) {
      if (!e.target.closest('.tag-menu') && !e.target.closest('.line-btn')) {
        closeTakesMenu()
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [takesMenuFor, closeTakesMenu])

  useEffect(() => {
    if (!synonymMenuFor) return
    function onDocClick(e) {
      if (!e.target.closest('.synonym-menu') && !e.target.closest('.line-btn') && !e.target.closest('.context-menu')) {
        closeSynonymMenu()
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [synonymMenuFor, closeSynonymMenu])

  useEffect(() => {
    if (!sectionJumpOpen) return
    function onDocClick(e) {
      if (!e.target.closest('.section-jump-menu') && !e.target.closest('[data-menu-trigger="sectionJump"]')) {
        closeSectionJump()
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [sectionJumpOpen, closeSectionJump])

  useEffect(() => {
    if (!lineSearchOpen) return
    function onDocClick(e) {
      if (!e.target.closest('.line-search-menu') && !e.target.closest('[data-menu-trigger="lineSearch"]')) {
        closeLineSearch()
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [lineSearchOpen, closeLineSearch])

  useEffect(() => {
    if (!exportMenuOpen) return
    function onDocClick(e) {
      if (!e.target.closest('.export-menu') && !e.target.closest('[data-menu-trigger="export"]')) {
        closeExportMenu()
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [exportMenuOpen, closeExportMenu])

  useEffect(() => {
    if (!contextMenu) return
    function onDocMouseDown(e) {
      if (!e.target.closest('.context-menu')) closeContextMenu()
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') closeContextMenu()
    }
    document.addEventListener('mousedown', onDocMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [contextMenu, closeContextMenu])

  if (!loaded) {
    return (
      <div className="app-root">
        <TitleBar />
        {loadError ? (
          <div className="app-loading app-load-error">
            <h2>BijouDocs can’t open your scripts folder</h2>
            <p className="app-load-dir">{loadError.dir || 'the scripts folder'}</p>
            <p>
              If it lives on a synced drive (Google Drive, Dropbox…), make sure that app is running and the drive is connected, then try again. Nothing has been changed
              or deleted.
            </p>
            <p className="app-load-detail">{loadError.message}</p>
            <div className="app-load-btns">
              <button className="comment-btn primary" onClick={() => initApp()}>
                Try again
              </button>
              <button className="comment-btn" onClick={() => chooseDir()}>
                Choose another folder…
              </button>
              <button className="comment-btn" onClick={() => resetDir()}>
                Use the default folder
              </button>
            </div>
          </div>
        ) : (
          <div className="app-loading">Loading BijouDocs…</div>
        )}
      </div>
    )
  }

  const script = scripts.find((s) => s.id === currentScriptId) || null

  return (
    <div className={'app-root ' + (hideTags ? 'hide-tags ' : '') + (hideNotes ? 'hide-notes ' : '') + (mapBarsHidden ? 'map-bars-hidden' : '')}>
      <TitleBar />
      <Topbar script={script} />
      {script && <TabBar script={script} />}
      {script && <SectionTimeline script={script} />}
      <div className={'shell' + (focusMode ? ' focus' : '') + (sidebarHidden ? ' sidebar-hidden' : '')}>
        <Sidebar />
        {script ? (
          <EditorMain scriptId={script.id} script={script} />
        ) : (
          <div className="main">
            <div className="editor-wrap">
              <p style={{ color: 'var(--ink-faint)' }}>No script open — create one from the library on the left.</p>
            </div>
          </div>
        )}
        {script && <Inspector scriptId={script.id} script={script} />}
      </div>
      <DiffModal />
      <WhatsNewModal />
      <SaveHistoryPanel />
      {script && <TeleprompterView script={script} />}
      <ContextMenu />
      {script && <CommentBubble script={script} />}
      {script && <SaveConflictBanner scriptId={script.id} />}
      <UpdateBanner />
      <Scratchpad script={script} />
      <PadBridge script={script} />
      <Tooltip />
    </div>
  )
}
