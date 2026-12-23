// The picture behind a theme, handed to styles.css as --theme-wallpaper and its
// friends (see themeVariants.js for the choices), blurred if the theme's
// Background blur slider says so.
//
// The blur is baked into a copy of the picture, once per change, instead of a
// CSS filter: a filter over the whole window would have to be worked out again
// whenever something in front of it changes, and every theme already reads the
// picture from the one variable, so the mind map and the glass panels get the
// blurred one for free.

const root = document.documentElement
const MAX_BLUR = 40 // px on screen with the slider all the way up

let shown = null // the variant on screen
let shownUrl = '' // its blurred copy, if it has one
let want = null // the latest thing asked for: { variant, blur }
let busy = false
let source = { url: '', picture: null } // the last picture opened, so dragging the slider doesn't reopen it

// Shows a variant (null = the theme has no wallpaper). `amount` is the slider, 0 to 100.
export function showWallpaper(variant, amount) {
  const blur = variant && variant.url ? ((amount || 0) / 100) * MAX_BLUR : 0
  want = { variant, blur }
  if (!blur) {
    put(variant, '', 0)
    return
  }
  // Nothing up yet (the app just opened): the theme's plain color, not a flash of the sharp picture.
  if (!shown) root.style.setProperty('--theme-wallpaper', 'none')
  if (!busy) work()
}

// One blur at a time; while the slider moves, whatever was asked for last is done next.
async function work() {
  busy = true
  let job = null
  while (want !== job && want.blur) {
    job = want
    let url = ''
    try {
      url = await blurredCopy(job.variant, job.blur)
    } catch (err) {
      console.warn('BijouDocs: could not blur the background, showing it sharp', err)
    }
    if (want.blur && want.variant === job.variant) put(job.variant, url, url ? job.blur : 0)
    else if (url) URL.revokeObjectURL(url)
  }
  busy = false
}

function put(v, blurredUrl, blur) {
  const style = root.style
  const set = (name, value) => (value == null ? style.removeProperty(name) : style.setProperty(name, value))
  // Absolute, because a relative url() inside a custom property can
  // resolve against the stylesheet's folder instead of the page's in
  // the packaged build (where asset URLs are './assets/...').
  // A variant is either an image (url) or pure CSS (css: gradients).
  set('--theme-wallpaper', v ? v.css || 'url("' + (blurredUrl || new URL(v.url, document.baseURI).href) + '")' : null)
  // Repeating tiles (Doodle Club) set their own size, a number for a
  // square tile or [width, height]; photos cover.
  const tile = v && v.tile ? tileSize(v) : null
  set('--theme-wallpaper-size', tile && tile[0] + 'px ' + tile[1] + 'px')
  set('--theme-wallpaper-repeat', tile && 'repeat')
  set('--theme-wallpaper-pos', v ? v.position || 'center' : null)
  set('--theme-wallpaper-render', v ? (v.pixel && !blurredUrl ? 'pixelated' : 'auto') : null)
  // A theme's built-in tint (Aero's green/blue wash) belongs to its own
  // default photo only; other variants opt out with overlay: false.
  const plain = v && v.overlay === false
  set('--theme-wallpaper-overlay', plain ? 'none' : null)
  set('--theme-overlay-display', plain ? 'none' : null)
  // For what a theme draws over its picture itself (Vaporwave's neon grid).
  root.toggleAttribute('data-wallpaper-blur', blur > 0)
  set('--theme-wallpaper-blur', blur > 0 ? blur.toFixed(1) + 'px' : null)
  shown = v
  const old = shownUrl
  shownUrl = blurredUrl
  if (old && old !== blurredUrl) setTimeout(() => URL.revokeObjectURL(old), 2000)
}

const tileSize = (v) => (Array.isArray(v.tile) ? v.tile : [v.tile, v.tile])

// An <img>, not fetch(): the smallest pictures are built into the page as data:
// URLs, which the page's security policy lets it show but not fetch.
async function open(url) {
  if (source.url === url) return source.picture
  const picture = new Image()
  picture.src = new URL(url, document.baseURI).href
  await picture.decode()
  source = { url, picture }
  return picture
}

// A blurred copy of a variant's picture, as a blob: URL that is ready to paint.
async function blurredCopy(v, blur) {
  const pic = await open(v.url)
  // How big one picture is on screen, and how big to draw the copy: the more
  // blur, the less detail is left, so the smaller (and quicker) it can be.
  let shownW
  let w
  if (v.tile) {
    shownW = tileSize(v)[0]
    w = Math.min(pic.width, shownW * 2)
  } else {
    shownW = Math.max(screen.width, (screen.height * pic.width) / pic.height)
    const most = blur < 4 ? 1920 : blur < 10 ? 1400 : 1000
    w = v.pixel || pic.width < 200 ? most : Math.min(pic.width, most)
  }
  const h = Math.round((w * pic.height) / pic.width)
  const sigma = (blur * w) / shownW
  // Room around the picture for the blur to reach into: the next tile along, or
  // the picture's own edge pulled outward. Without it the edges would fade out.
  const pad = Math.ceil(sigma * 3)
  const wide = new OffscreenCanvas(w + pad * 2, h + pad * 2)
  const a = wide.getContext('2d')
  a.imageSmoothingEnabled = !v.pixel
  if (v.tile) {
    for (let y = pad - Math.ceil(pad / h) * h; y < h + pad * 2; y += h) {
      for (let x = pad - Math.ceil(pad / w) * w; x < w + pad * 2; x += w) a.drawImage(pic, x, y, w, h)
    }
  } else {
    const xs = [[0, 1, 0, pad], [0, pic.width, pad, w], [pic.width - 1, 1, pad + w, pad]]
    const ys = [[0, 1, 0, pad], [0, pic.height, pad, h], [pic.height - 1, 1, pad + h, pad]]
    for (const [sx, sw, dx, dw] of xs) for (const [sy, sh, dy, dh] of ys) a.drawImage(pic, sx, sy, sw, sh, dx, dy, dw, dh)
  }
  const out = new OffscreenCanvas(w, h)
  const b = out.getContext('2d')
  b.filter = 'blur(' + sigma.toFixed(2) + 'px)'
  b.drawImage(wide, -pad, -pad)
  const url = URL.createObjectURL(await out.convertToBlob({ type: 'image/jpeg', quality: 0.93 }))
  // Decoded before it goes up, so swapping it in doesn't blink.
  const img = new Image()
  img.src = url
  await img.decode()
  return url
}
