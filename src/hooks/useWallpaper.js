import { useEffect } from 'react'
import { useStore } from '../state/store.js'
import { baseThemeOf } from '../lib/themeFamilies.js'
import { activeVariant } from '../lib/themeVariants.js'
import { showWallpaper, stretchWallpaper } from '../lib/wallpaper.js'
import { cellsIn } from '../lib/letterPicture.js'
import { scriptLetters } from '../lib/scriptLetters.js'

const REST_MS = 4000 // how long you have to stop writing before the letters are redrawn
const RESIZE_MS = 250

// Themes with background variations (see themeVariants.js) read the chosen
// picture from CSS variables; every other theme clears them.
export function useWallpaper() {
  const theme = baseThemeOf(useStore((s) => s.theme))
  const themeVariants = useStore((s) => s.themeVariants)
  const blur = useStore((s) => s.wallpaperBlur[theme] || 0)
  const letters = useStore((s) => !!s.wallpaperLetters[theme])
  const fill = useStore((s) => s.lettersFill)
  const scriptId = useStore((s) => s.currentScriptId)
  const fullTheme = useStore((s) => s.theme) // light and dark share a picture but not a paper color

  useEffect(() => {
    const variant = activeVariant(theme, themeVariants)
    if (!letters || !variant || !variant.url) {
      showWallpaper(variant, blur, null)
      return undefined
    }

    const currentScript = () => {
      const s = useStore.getState()
      return s.scripts.find((x) => x.id === s.currentScriptId) || null
    }
    let script = currentScript()
    let text = null
    const draw = (evenIfSame) => {
      script = currentScript()
      const now = scriptLetters(script, cellsIn(window.innerWidth, window.innerHeight))
      if (now === text && !evenIfSame) return
      text = now
      showWallpaper(variant, blur, { text, fill })
    }
    draw(true)

    // While you write, nothing happens; once you rest, the new letters go in.
    let rest = 0
    const waitForRest = () => {
      clearTimeout(rest)
      rest = setTimeout(() => {
        rest = 0
        draw(false)
      }, REST_MS)
    }
    const onKey = () => rest && waitForRest()
    const unsubscribe = useStore.subscribe(() => {
      if (currentScript() !== script) {
        script = currentScript()
        waitForRest()
      }
    })
    let resize = 0
    const onResize = () => {
      stretchWallpaper()
      clearTimeout(resize)
      resize = setTimeout(() => draw(true), RESIZE_MS)
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onResize)
    return () => {
      clearTimeout(rest)
      clearTimeout(resize)
      unsubscribe()
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onResize)
    }
  }, [theme, fullTheme, themeVariants, blur, letters, fill, scriptId])
}
