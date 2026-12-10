import { useLayoutEffect, useRef } from 'react'
import { drawBack, drawFront, drawGround } from '../tree/scene'
import { Governor, clear, fitCanvas } from '../tree/stage'

/** The last frame the meadow showed, so the tree screen can dissolve in from it rather than from a flat colour. */
export const lastMeadow: { c: HTMLCanvasElement | null; at: number; seed: { x: number; y: number } | null } = { c: null, at: 0, seed: null }

/** The tree screen's last frame, so the share screen can dissolve up through it. */
export const handoff: { c: HTMLCanvasElement | null; at: number } = { c: null, at: 0 }

/** The living meadow behind the start screen, the loading screen and the card. `dim`: the shade the screen
    above it lays over it (kept in the frame it hands on, so what comes next starts from what was seen). */
export function Backdrop({ t, seed = false, busy = false, dim = 0 }: { t: number; seed?: boolean; busy?: boolean; dim?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const sky = useRef<HTMLCanvasElement>(null)
  const was = useRef<HTMLCanvasElement>(null)
  const props = useRef({ t, seed, busy, dim })
  useLayoutEffect(() => { props.current = { t, seed, busy, dim } })
  // (set up before the first paint, and painted once at once: the screen never shows a blank frame)
  useLayoutEffect(() => {
    // the same layering as the tree screen: soft scenery at low resolution, crisp grass on top
    const c = ref.current!, g = c.getContext('2d')!
    const sc = sky.current!, sg = sc.getContext('2d', { alpha: false })!
    const gov = new Governor()
    let raf = 0, prev = 0, shownT = NaN, lastO = false, seedAt: { x: number; y: number } | null = null
    const loop = (now: number, first = false) => {
      if (!first && !gov.due(now)) { raf = requestAnimationFrame(loop); return }
      const { t, seed, busy } = props.current
      // a change of hour (the card's night back to the home page's morning) fades across, never cuts
      if (!isNaN(shownT) && Math.abs(t - shownT) > 1 && was.current && sc.width) {
        const w = was.current, wg = w.getContext('2d')!
        w.width = sc.width; w.height = sc.height
        wg.drawImage(sc, 0, 0); wg.drawImage(c, 0, 0, w.width, w.height)
        w.style.transition = 'none'; w.style.opacity = '1'
        void w.offsetWidth
        w.style.transition = 'opacity .9s ease'; w.style.opacity = '0'
      }
      shownT = t
      const time = now / 1000
      if (prev) gov.frame(now - prev)
      prev = now
      const W = c.clientWidth, H = c.clientHeight
      if (!W || !H) { raf = requestAnimationFrame(loop); return }
      // (on a short phone the ground sits lower, so the seed is clear of the words above it)
      const o = { t, time, W, H, gy: H * (W < 600 && H < 760 ? 0.885 : 0.84), cx: W / 2 }
      lastO = true; seedAt = null
      fitCanvas(sc, sg, W, H, gov.skyScale)
      drawBack(sg, o); drawGround(sg, o)
      fitCanvas(c, g, W, H, gov.dpr)
      clear(g)
      if (seed) {
        // a seed waiting to be planted, glowing over the hill
        const x = W / 2, y = o.gy - 34 - Math.sin(time * 1.6) * 8 - (busy ? 6 : 0)
        seedAt = { x, y }
        const pulse = busy ? 1 + 0.35 * Math.sin(time * 6) : 1 + 0.15 * Math.sin(time * 2)
        const gl = g.createRadialGradient(x, y, 0, x, y, 48 * pulse)
        gl.addColorStop(0, 'rgba(255,232,160,.8)'); gl.addColorStop(1, 'rgba(255,232,160,0)')
        g.fillStyle = gl; g.beginPath(); g.arc(x, y, 48 * pulse, 0, Math.PI * 2); g.fill()
        g.save(); g.translate(x, y); g.rotate(Math.sin(time * 1.1) * 0.35 + (busy ? time * 4 : 0))
        const b = g.createLinearGradient(-7, -10, 7, 10); b.addColorStop(0, '#c08a55'); b.addColorStop(1, '#6e4524')
        g.fillStyle = b; g.beginPath(); g.ellipse(0, 0, 8, 11, 0.3, 0, Math.PI * 2); g.fill()
        g.fillStyle = 'rgba(255,240,210,.6)'; g.beginPath(); g.ellipse(-2, -4, 2, 4.5, 0.3, 0, Math.PI * 2); g.fill()
        g.restore()
        g.fillStyle = 'rgba(20,25,30,.18)'; g.beginPath(); g.ellipse(x, o.gy + 2, 16 - Math.sin(time * 1.6) * 3, 4, 0, 0, Math.PI * 2); g.fill()
      }
      drawFront(g, o)
      if (!first) raf = requestAnimationFrame(loop)
    }
    loop(performance.now(), true)
    // (coming from the tree: its last frame on top, fading)
    const hc = handoff.c, w0 = was.current
    if (hc && w0 && performance.now() - handoff.at < 3000) {
      w0.width = hc.width; w0.height = hc.height; w0.getContext('2d')!.drawImage(hc, 0, 0)
      w0.style.transition = 'none'; w0.style.opacity = '1'
      void w0.offsetWidth
      w0.style.transition = 'opacity .8s cubic-bezier(.4, 0, .2, 1)'; w0.style.opacity = '0'
    }
    handoff.c = null
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      if (!sc.width || !c.width || !lastO) return
      // (the tree screen fades up through this, holding its own seed on the same spot until it shows, then plants it)
      const k = lastMeadow.c ?? document.createElement('canvas'), kg = k.getContext('2d')!
      k.width = c.width; k.height = c.height
      kg.drawImage(sc, 0, 0, k.width, k.height); kg.drawImage(c, 0, 0)
      if (props.current.dim > 0) { kg.fillStyle = `rgba(12, 10, 32, ${props.current.dim})`; kg.fillRect(0, 0, k.width, k.height) }
      lastMeadow.c = k; lastMeadow.at = performance.now(); lastMeadow.seed = seedAt
    }
  }, [])
  return (
    <>
      <canvas ref={sky} className="backdrop" aria-hidden />
      <canvas ref={ref} className="backdrop" aria-hidden />
      <canvas ref={was} className="backdrop was" aria-hidden />
    </>
  )
}
