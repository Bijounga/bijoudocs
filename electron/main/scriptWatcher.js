// Watches the scripts folder for changes made by something other than this
// app instance — specifically, the Premiere extension (premiere-extension/)
// editing a script's tags/notes/done-state directly on disk while BijouDocs
// is open on the same script. Forwards the fresh script to the renderer so
// it shows up live, instead of only being noticed the next time this app
// itself tries to save (see fileStore.js's saveScript conflict comment).
import fs from 'fs'
import path from 'path'
import { getDocsDir, isOwnWrite } from './fileStore.js'
import { migrateScript } from './scriptSchema.js'

let watcher = null
let win = null
const debounceTimers = {}
const DEBOUNCE_MS = 250

// id -> updatedAt this process already forwarded to the renderer. Its own
// writes are recognised by fileStore's isOwnWrite; without that, every one of
// BijouDocs' own saves would re-trigger as if it were an external change.
const lastKnownUpdatedAt = {}

function isTrackedScriptFile(filename) {
  if (!filename || !filename.endsWith('.json')) return false
  if (filename.includes('.conflict-') || filename.includes('.snapshot-')) return false
  if (filename === 'globalCategories.json') return false
  return true
}

function handleFileEvent(dir, filename) {
  if (!isTrackedScriptFile(filename)) return
  const id = filename.slice(0, -'.json'.length)
  clearTimeout(debounceTimers[id])
  debounceTimers[id] = setTimeout(() => {
    const filePath = path.join(dir, filename)
    let script
    try {
      if (!fs.existsSync(filePath)) return
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
      script = migrateScript(raw)
    } catch (err) {
      // Unreadable, or caught mid-write — a settled follow-up event (fs.watch
      // reliably fires again once the write completes) will pick it up.
      return
    }
    if (!script || lastKnownUpdatedAt[id] === script.updatedAt || isOwnWrite(id, script.updatedAt)) return
    lastKnownUpdatedAt[id] = script.updatedAt
    if (win && !win.isDestroyed()) {
      win.webContents.send('scripts:externalChange', script)
    }
  }, DEBOUNCE_MS)
}

let retryTimer = null
const RETRY_MS = 10000

function startWatching(mainWindow) {
  win = mainWindow
  stopWatching()
  const dir = getDocsDir()
  try {
    fs.mkdirSync(dir, { recursive: true })
    watch(dir)
  } catch (err) {
    watchLater()
    // Not fatal — the app still works, it just won't pick up external
    // changes live (they'll still surface as a save conflict later, same
    // as before this feature existed).
    console.error('BijouDocs: could not watch scripts folder for external changes', err)
  }
}

function watch(dir) {
  watcher = fs.watch(dir, (_eventType, filename) => handleFileEvent(dir, filename))
  // The folder went away while the app is open (a synced drive disconnected or
  // restarted). Unhandled, this error brings up Electron's crash box.
  watcher.on('error', () => {
    stopWatching()
    watchLater()
  })
}

// Looks for the folder again every few seconds. Never creates it: a drive that
// is still coming back could end up with a second, empty folder.
function watchLater() {
  clearTimeout(retryTimer)
  retryTimer = setTimeout(() => {
    if (!win || win.isDestroyed()) return
    try {
      watch(getDocsDir())
    } catch (err) {
      watchLater()
    }
  }, RETRY_MS)
}

function stopWatching() {
  clearTimeout(retryTimer)
  if (watcher) {
    watcher.close()
    watcher = null
  }
}

export { startWatching, stopWatching }
