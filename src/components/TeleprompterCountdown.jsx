import React, { useEffect, useRef } from 'react'

// The teleprompter's 3-2-1, like the start of an old film reel: time to look up
// before the text moves. In the last second the script brightens again, so your
// eyes are already on the line when it starts.

const SECONDS = 3

export default function TeleprompterCountdown({ onDone, onCancel, onWheel }) {
  const root = useRef(null)
  const number = useRef(null)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    const began = performance.now()
    let frame = 0
    const draw = () => {
      const t = (performance.now() - began) / 1000
      if (t >= SECONDS) return
      root.current.style.setProperty('--turn', (t % 1).toFixed(4))
      root.current.style.setProperty('--last', Math.max(0, t - (SECONDS - 1)).toFixed(3))
      number.current.textContent = SECONDS - Math.floor(t)
      frame = requestAnimationFrame(draw)
    }
    draw()
    // The clock says when it's over, not the drawing, which stops while the window is covered.
    const timer = setTimeout(() => done.current(), SECONDS * 1000)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div className="tp-count" ref={root} onClick={onCancel} onWheel={onWheel} aria-hidden="true">
      <div className="tp-count-shade" />
      <div className="tp-count-reel">
        <div className="tp-count-sweep" />
        <div className="tp-count-cross" />
        <div className="tp-count-hand" />
        <div className="tp-count-ring" />
        <div className="tp-count-number" ref={number}>{SECONDS}</div>
      </div>
    </div>
  )
}
