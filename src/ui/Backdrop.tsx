import { useEffect, useLayoutEffect, useRef } from 'react'
import { drawBack, drawFront, drawGround } from '../tree/scene'

/** The living meadow behind the start screen, the loading screen and the card. */
export function Backdrop({ t, seed = false, busy = false }: { t: number; seed?: boolean; busy?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const props = useRef({ t, seed, busy })
  useLayoutEffect(() => { props.current = { t, seed, busy } })
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!
    let raf = 0
    const loop = (now: number) => {
      const { t, seed, busy } = props.current
      const time = now / 1000
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = c.clientWidth, H = c.clientHeight
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      const o = { t, time, W, H, gy: H * 0.84, cx: W / 2, snow: 0 }
      drawBack(g, o); drawGround(g, o)
      if (seed) {
        // a seed waiting to be planted, glowing over the hill
        const x = W / 2, y = o.gy - 34 - Math.sin(time * 1.6) * 8 - (busy ? 6 : 0)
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
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} className="backdrop" aria-hidden />
}
