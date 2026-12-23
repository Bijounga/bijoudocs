import { app, shell, BrowserWindow, ipcMain, dialog, session } from 'electron'
import { autoUpdater } from 'electron-updater'
import https from 'https'
import path from 'path'
import fs from 'fs'
import * as fileStore from './fileStore.js'
import { migrateScript, newBlankScript } from './scriptSchema.js'
import * as scriptWatcher from './scriptWatcher.js'
import * as macUpdate from './macUpdate.js'
import * as footage from './footage.js'
import { findDeepLinkArg, parseDeepLink } from './deepLink.js'
import { registerPadIpc, followMainWindow } from './padWindow.js'

const isDev = !app.isPackaged
const isMac = process.platform === 'darwin'

// ---- bijoudocs:// links ("show this in BijouDocs", from the Premiere panel) ----
// A second launch (the OS opening a bijoudocs:// link) must reach THIS running
// instance instead of starting another, so installed builds take the
// single-instance lock. Dev runs skip it - a dev server and an installed
// copy share a data folder and would otherwise lock each other out - unless
// BIJOU_SINGLE_INSTANCE is set (used to test this path from a dev build).
const useInstanceLock = !isDev || !!process.env.BIJOU_SINGLE_INSTANCE
const gotInstanceLock = useInstanceLock ? app.requestSingleInstanceLock() : true
if (!gotInstanceLock) app.quit()

let mainWindow = null
let linkRendererReady = false
let pendingLink = null

function deliverLink(link) {
  if (!link) return
  if (mainWindow && !mainWindow.isDestroyed() && linkRendererReady) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    mainWindow.webContents.send('deeplink:open', link)
  } else {
    // Cold start (or window still loading): the renderer asks for it when ready.
    pendingLink = link
  }
}

app.on('second-instance', (_e, argv) => deliverLink(parseDeepLink(findDeepLinkArg(argv))))
// macOS hands links over as an event, not an argument.
app.on('open-url', (e, url) => {
  e.preventDefault()
  deliverLink(parseDeepLink(url))
})

// Follows redirects manually — GitHub release asset URLs 302 to a CDN —
// and streams the response straight to disk.
function downloadFile(url, destPath, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          if (redirectsLeft <= 0) {
            reject(new Error('Too many redirects downloading ' + url))
            return
          }
          downloadFile(res.headers.location, destPath, redirectsLeft - 1).then(resolve, reject)
          return
        }
        if (res.statusCode !== 200) {
          res.resume()
          reject(new Error('Download failed: HTTP ' + res.statusCode + ' for ' + url))
          return
        }
        const file = fs.createWriteStream(destPath)
        res.pipe(file)
        file.on('finish', () => file.close(() => resolve()))
        file.on('error', reject)
      })
      .on('error', reject)
  })
}
// Lets a local script drive/inspect the renderer via CDP during development
// (see scripts/cdp.mjs) instead of OS-level mouse automation.
if (isDev) app.commandLine.appendSwitch('remote-debugging-port', '9222')

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 860,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#14151A',
    // The renderer draws its own themed title bar (TitleBar.jsx), so each
    // theme can restyle it. 'hidden' rather than frame:false: on Windows it
    // removes the native bar (the renderer draws the caption buttons), and
    // on macOS it keeps the native traffic lights, positioned to sit
    // centered in the 32px bar.
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 12, y: 10 },
    icon: path.join(__dirname, '../../build/icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      // Without this explicit flag, Electron's context-menu event doesn't
      // reliably populate params.misspelledWord/dictionarySuggestions on
      // every platform/version — it's supposed to default on, but real
      // apps (including Claude Code's own desktop app, per a near-identical
      // bug report) have hit the exact same "underlines show, but the
      // context-menu event never carries spellcheck data" symptom until
      // this was set explicitly.
      spellcheck: true
    }
  })

  win.on('ready-to-show', () => win.show())
  // Closing waits for the renderer to save what is still unsaved (the word being typed, a save
  // that hasn't started yet) and for the files to be written. If that fails, it asks first.
  let readyToClose = false
  let closing = false
  win.on('close', (e) => {
    if (readyToClose || win.webContents.isCrashed()) return
    e.preventDefault()
    if (closing) return
    closing = true
    finishSaving(win)
      .then(async (ok) => {
        if (win.isDestroyed()) return
        if (!ok) {
          const { response } = await dialog.showMessageBox(win, {
            type: 'warning',
            message: 'Your last changes could not be saved',
            detail: 'The scripts folder may be disconnected (' + fileStore.getDocsDir() + '). If you close now, what you wrote since the last save is lost.',
            buttons: ['Keep BijouDocs open', 'Close anyway'],
            defaultId: 0,
            cancelId: 0
          })
          if (response === 0) {
            quitting = false
            return
          }
        }
        readyToClose = true
        if (quitting) app.quit()
        else win.close()
      })
      .finally(() => {
        closing = false
      })
  })
  // Ctrl + / Ctrl - / Ctrl 0 would zoom the WHOLE window (every panel, tooltip and menu), which
  // leaves the layout in a mess and stays that way between launches. They zoom the script text
  // instead (the % in the top bar), and the window itself stays at 100%.
  win.webContents.setVisualZoomLevelLimits(1, 1)
  win.webContents.on('before-input-event', (event, input) => {
    // Plain Ctrl+R is Electron's built-in Reload, which restarts the whole window. It's easy to hit
    // by accident next to Ctrl+E / Ctrl+T, so it does nothing in the installed app. Ctrl+Shift+R and
    // F5 still reload on purpose. (Development keeps all of them.)
    if (!isDev && input.type === 'keyDown' && (input.control || input.meta) && !input.alt && !input.shift && String(input.key).toLowerCase() === 'r') {
      event.preventDefault()
      return
    }
    if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return
    const k = input.key
    const dir = k === '=' || k === '+' ? 'in' : k === '-' || k === '_' ? 'out' : k === '0' ? 'reset' : null
    if (!dir) return
    event.preventDefault()
    win.webContents.send('zoom:key', dir)
  })
  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(1))
  win.on('maximize', () => win.webContents.send('window:maximizedChanged', true))
  win.on('unmaximize', () => win.webContents.send('window:maximizedChanged', false))
  if (isDev) {
    win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
      console.log('[renderer]', message, '(' + sourceId + ':' + line + ')')
    })
  }

  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  loadRenderer(win)

  return win
}

// Quitting (the update installer, the Mac menu) closes the window too; once the save is done it has to quit, not just close.
let quitting = false
app.on('before-quit', () => {
  quitting = true
})

// Asks the renderer to save, then waits for the files. Resolves to false if a save failed. A renderer that doesn't answer
// (it never finished loading, or it hangs) must not keep the window open forever.
async function finishSaving(win) {
  const ok = await new Promise((resolve) => {
    const answer = (e, saved) => {
      if (e.sender !== win.webContents) return
      done(saved !== false)
    }
    const timer = setTimeout(() => done(true), 5000)
    const done = (v) => {
      clearTimeout(timer)
      ipcMain.removeListener('app:finishedSaving', answer)
      resolve(v)
    }
    ipcMain.on('app:finishedSaving', answer)
    win.webContents.send('app:finishSaving')
  })
  const written = await Promise.race([fileStore.savesFinished(), new Promise((r) => setTimeout(() => r(false), 8000))])
  return ok && written
}

// Loads the app's page into a window; `hash` picks what that page shows (the notepad window uses '#notepad').
function loadRenderer(win, hash) {
  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'] + (hash || ''))
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'), hash ? { hash: hash.replace(/^#/, '') } : undefined)
  }
}

function registerIpc(win) {
  ipcMain.handle('scripts:loadAll', () => {
    return fileStore.loadAllScripts()
  })

  ipcMain.handle('scripts:save', (_e, script, expectedUpdatedAt, opts) => fileStore.saveScript(script, expectedUpdatedAt, opts))

  ipcMain.handle('scripts:delete', async (_e, id) => {
    await fileStore.savesFinished(id) // a save still being written would bring the file back
    fileStore.deleteScript(id)
    return true
  })

  ipcMain.handle('scripts:saveHistory', (_e, id) => fileStore.listSaveHistory(id))
  ipcMain.handle('scripts:restoreFromHistory', async (_e, id, file) => {
    await fileStore.savesFinished(id)
    return fileStore.restoreFromHistory(id, file)
  })

  // Tells Chromium's real spellchecker to stop flagging this word (the
  // inline red-squiggly detection, which works fine on its own) — the word
  // itself comes from our own captured selection now, not from the native
  // context-menu event's data (see feedback memory: that event never
  // reliably delivered anything in real use, across several attempts).
  // Registered once here (not inside createWindow, which can run again on
  // macOS dock-reactivate). Uses session.defaultSession directly rather
  // than BrowserWindow.getFocusedWindow().webContents.session — this app
  // never creates a custom session partition, so there's only ever the one
  // session anyway, and getFocusedWindow() returning null (no *OS-level*
  // focus on the window, a real state distinct from "the user was just
  // interacting with it") meant this could silently no-op.
  ipcMain.handle('spellcheck:addToDictionary', (_e, word) => {
    session.defaultSession.addWordToSpellCheckerDictionary(word)
  })

  // "Remember words" management — lets the user see and un-remember
  // specific words, not just add new ones one at a time from the
  // right-click menu.
  ipcMain.handle('spellcheck:listDictionaryWords', () => {
    return session.defaultSession.listWordsInSpellCheckerDictionary()
  })
  ipcMain.handle('spellcheck:removeFromDictionary', (_e, word) => {
    return session.defaultSession.removeWordFromSpellCheckerDictionary(word)
  })

  ipcMain.handle('categories:loadGlobal', () => fileStore.loadGlobalCategories())
  ipcMain.handle('categories:saveGlobal', (_e, list) => fileStore.saveGlobalCategories(list))

  ipcMain.handle('scripts:newBlank', (_e, title) => {
    return newBlankScript(title)
  })

  ipcMain.handle('scripts:docsDir', () => fileStore.getDocsDir())

  ipcMain.handle('app:version', () => app.getVersion())

  // Caption buttons for the renderer-drawn title bar (the native one is
  // hidden — see titleBarStyle in createWindow).
  ipcMain.handle('window:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize())
  ipcMain.handle('window:toggleMaximize', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender)
    if (!w) return
    if (w.isMaximized()) w.unmaximize()
    else w.maximize()
  })
  ipcMain.handle('window:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close())
  ipcMain.handle('window:isMaximized', (e) => BrowserWindow.fromWebContents(e.sender)?.isMaximized() ?? false)

  // Bijou Footage's notes/markers (read-only) for the inspector's Footage tab.
  ipcMain.handle('footage:load', () => footage.loadFootage(fileStore.getDocsDir()))
  ipcMain.handle('footage:open', (_e, target) => footage.openInFootage(target))
  footage.watchFootage(win, fileStore.getDocsDir())

  ipcMain.handle('settings:load', () => fileStore.loadSettings())
  ipcMain.handle('settings:save', (_e, settings) => fileStore.saveSettings(settings))

  ipcMain.handle('settings:chooseStorageDir', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory'],
      title: 'Choose a folder to store your scripts in'
    })
    if (canceled || !filePaths.length) return { canceled: true }
    const newDir = filePaths[0]
    const oldDir = fileStore.getDocsDir()
    fileStore.migrateStorageDir(oldDir, newDir)
    fileStore.saveSettings({ storageDir: newDir })
    scriptWatcher.startWatching(win)
    return { canceled: false, dir: newDir }
  })

  ipcMain.handle('settings:resetStorageDir', () => {
    const oldDir = fileStore.getDocsDir()
    const newDir = fileStore.defaultDocsDir()
    fileStore.migrateStorageDir(oldDir, newDir)
    fileStore.saveSettings({ storageDir: undefined })
    scriptWatcher.startWatching(win)
    return { dir: newDir }
  })

  ipcMain.handle('scripts:revealInFolder', (_e, id) => {
    shell.showItemInFolder(fileStore.scriptFilePath(id))
  })

  ipcMain.handle('dialog:exportFile', async (_e, { defaultName, content, filters }) => {
    const win = BrowserWindow.getFocusedWindow()
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      defaultPath: defaultName,
      filters: filters || [{ name: 'All Files', extensions: ['*'] }]
    })
    if (canceled || !filePath) return { canceled: true }
    fs.writeFileSync(filePath, content, 'utf-8')
    return { canceled: false, filePath }
  })

  ipcMain.handle('dialog:importFile', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters: [{ name: 'BijouDocs / text', extensions: ['json', 'txt', 'md'] }]
    })
    if (canceled || !filePaths.length) return { canceled: true }
    const filePath = filePaths[0]
    const text = fs.readFileSync(filePath, 'utf-8')
    let script = null
    if (filePath.endsWith('.json')) {
      try {
        const raw = JSON.parse(text)
        if (raw && Array.isArray(raw.sections)) script = migrateScript(raw, { forceNewId: true })
      } catch (err) {
        // fall through to plain-text import below
      }
    }
    return { canceled: false, filePath, text, script }
  })
}

// Checks GitHub Releases for a newer published version and downloads it
// in the background, then the renderer offers "Restart to update".
// Windows: electron-updater does it all (NSIS). macOS: electron-updater
// only finds the update — its own install path goes through Squirrel.Mac,
// which needs an Apple-signed app — so macUpdate.js downloads the Release
// .zip and swaps the app in place itself (same as Bijou Footage). If the
// app can't replace itself (running from the disk image, or no write
// access to its folder) it falls back to 'available-manual': download the
// .dmg and open it in Finder (update:downloadManualMac below).
// No-op in dev, where there's no packaged app/update feed to check against.
function setupAutoUpdater(win) {
  if (isDev) return
  autoUpdater.autoDownload = !isMac
  autoUpdater.autoInstallOnAppQuit = !isMac
  autoUpdater.on('checking-for-update', () => {
    win.webContents.send('update:status', { state: 'checking' })
  })
  autoUpdater.on('update-available', (info) => {
    if (!isMac) {
      win.webContents.send('update:status', { state: 'available', version: info.version })
      return
    }
    if (!macUpdate.canSelfUpdate()) {
      win.webContents.send('update:status', { state: 'available-manual', version: info.version })
      return
    }
    win.webContents.send('update:status', { state: 'available', version: info.version })
    const base = `https://github.com/Bijounga/bijoudocs/releases/download/v${info.version}/`
    macUpdate
      .download(info, base, () => {})
      .then(() => win.webContents.send('update:status', { state: 'downloaded', version: info.version }))
      .catch((err) => {
        console.error('BijouDocs: mac update download failed', err)
        win.webContents.send('update:status', { state: 'error', message: err && err.message })
      })
  })
  // Quitting with a Mac update waiting installs it (without reopening).
  if (isMac) app.on('will-quit', () => { if (macUpdate.isReady()) macUpdate.installAndRelaunch(false) })
  autoUpdater.on('update-not-available', () => {
    win.webContents.send('update:status', { state: 'not-available' })
  })
  autoUpdater.on('update-downloaded', (info) => {
    win.webContents.send('update:status', { state: 'downloaded', version: info.version })
  })
  autoUpdater.on('error', (err) => {
    console.error('BijouDocs: auto-update error', err)
    win.webContents.send('update:status', { state: 'error', message: err && err.message })
  })
  const check = () => autoUpdater.checkForUpdates().catch((err) => console.error('BijouDocs: update check failed', err))
  check()
  setInterval(check, 4 * 60 * 60 * 1000)
  return check
}

app.whenReady().then(() => {
  if (!gotInstanceLock) return
  if (!isDev) app.setAsDefaultProtocolClient('bijoudocs')
  // Electron's spellchecker can leave `dictionarySuggestions` empty (and
  // sometimes `misspelledWord` unset) in the context-menu event without an
  // explicit language — the inline red-squiggly marking runs regardless
  // (a separate, always-on check), which is exactly the reported symptom:
  // visibly misspelled, but no suggestions on right-click. Doesn't rely on
  // the OS locale being detected correctly.
  try {
    session.defaultSession.setSpellCheckerLanguages(['en-US'])
    if (isDev) console.log('[spellcheck] configured en-US, available:', session.defaultSession.availableSpellCheckerLanguages)
  } catch (err) {
    console.error('BijouDocs: spellchecker language setup failed', err)
  }
  // Eject the install disk image, drop old update downloads, and offer to
  // move into Applications if launched from the .dmg.
  if (isMac && !isDev) macUpdate.tidyOnLaunch().catch((err) => console.error('BijouDocs: mac tidy failed', err))
  const win = createWindow()
  mainWindow = win
  registerIpc(win)
  registerPadIpc(() => mainWindow, { preload: path.join(__dirname, '../preload/index.js'), icon: path.join(__dirname, '../../build/icon.ico'), loadInto: loadRenderer })
  followMainWindow(win)
  // The renderer says when it can take a link (its library has loaded); a link
  // that arrived earlier - including the one this process was launched with - waits.
  pendingLink = pendingLink || parseDeepLink(findDeepLinkArg(process.argv))
  ipcMain.handle('deeplink:ready', () => {
    linkRendererReady = true
    if (pendingLink) {
      const link = pendingLink
      pendingLink = null
      deliverLink(link)
    }
  })
  scriptWatcher.startWatching(win)
  const checkNow = setupAutoUpdater(win)

  ipcMain.handle('update:installNow', () => {
    if (isMac) return macUpdate.installAndRelaunch(true)
    // Both args default to false — without them the NSIS installer runs
    // its full interactive wizard (welcome screen, install-dir picker,
    // etc.) on every single update, not just first install. `true, true`
    // installs silently in the background and relaunches the app after.
    autoUpdater.quitAndInstall(true, true)
  })

  ipcMain.handle('update:checkNow', () => {
    if (checkNow) checkNow()
    else win.webContents.send('update:status', { state: 'not-available' }) // dev — nothing to check against
  })

  // The Mac fallback from setupAutoUpdater's 'available-manual' state:
  // fetches the actual .dmg release asset directly (not the .zip
  // electron-updater's own Squirrel.Mac path uses internally) and opens
  // it, so the user just has to drag the app into Applications same as a
  // first install — no dependency on Squirrel.Mac's signature check.
  ipcMain.handle('update:downloadManualMac', async (_e, version) => {
    const fileName = `BijouDocs-${version}-universal.dmg`
    const url = `https://github.com/Bijounga/bijoudocs/releases/download/v${version}/${fileName}`
    const destPath = path.join(app.getPath('downloads'), fileName)
    // Every past manual update left its downloaded .dmg sitting in
    // Downloads forever (this flow never cleaned up after itself) — a real
    // ~185MB-per-version pileup, on top of each one's Finder volume never
    // getting ejected. Clear out any earlier BijouDocs installer .dmg
    // before fetching the new one, so this stops compounding — this
    // instance is about to become the newest one anyway, and Finder still
    // has whatever it already mounted open regardless of the source file.
    try {
      const downloadsDir = app.getPath('downloads')
      fs.readdirSync(downloadsDir)
        .filter((f) => /^BijouDocs-.+-universal\.dmg$/.test(f) && f !== fileName)
        .forEach((f) => fs.unlinkSync(path.join(downloadsDir, f)))
    } catch (err) {
      // Best-effort cleanup — a failure here shouldn't block the update itself.
    }
    win.webContents.send('update:status', { state: 'manual-downloading', version })
    try {
      await downloadFile(url, destPath)
      await shell.openPath(destPath)
      win.webContents.send('update:status', { state: 'manual-ready', version })
    } catch (err) {
      console.error('BijouDocs: manual update download failed', err)
      win.webContents.send('update:status', { state: 'error', message: err && err.message })
    }
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
