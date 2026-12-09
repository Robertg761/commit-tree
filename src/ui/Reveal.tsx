import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import { drawCard } from '../card'
import { sfx } from '../sfx'

export function Reveal() {
  const data = useGame((s) => s.data)!
  const run = useGame((s) => s.run)
  const startRun = useGame((s) => s.startRun)
  const goHome = useGame((s) => s.goHome)
  const slug = data.repo ? data.repo.fullName.replace('/', '-') : String(data.year)
  const ref = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [drawn, setDrawn] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    let live = true, made = ''
    // wait for the fonts, so the card is set in the right type
    void document.fonts.ready.then(() => Promise.all([document.fonts.load('800 80px "Fraunces Variable"'), document.fonts.load('600 24px "Inter Variable"')])).catch(() => {}).then(() => {
      if (!live) return
      drawCard(c, data)
      setDrawn(true); sfx.sprout()
      // encode the PNG off the main thread (toDataURL would freeze the card's entrance)
      c.toBlob((b) => {
        if (!b || !live) return
        made = URL.createObjectURL(b)
        setUrl(made); setFile(new File([b], `commit-tree-${slug}.png`, { type: 'image/png' }))
      }, 'image/png')
    })
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [data, run, slug])
  const canShareFile = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  const copy = () => { void navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); sfx.tick(880); setTimeout(() => setCopied(false), 1800) }) }
  return (
    <div className="reveal">
      <div className={`cardwrap ${drawn ? 'ready' : ''}`}>
        <canvas ref={ref} className="card" role="img" aria-label={`${run?.persona ?? 'Commit Tree'} share card: ${data.totals.commits} commits over ${data.totals.activeDays} days`} />
      </div>
      <div className="row center actions">
        {url && <a className="button primary" href={url} download={`commit-tree-${slug}.png`} onClick={() => sfx.tick(880)}>⬇ Download card</a>}
        {canShareFile && <button className="primary" onClick={() => navigator.share({ files: [file!], title: `Commit Tree ${data.year}`, url: location.href }).catch(() => {})}>Share…</button>}
        <button className="glass pill" onClick={copy}>{copied ? '✓ Link copied' : '🔗 Copy link'}</button>
        <button className="glass pill" onClick={startRun}>↻ Grow it again</button>
        <button className="glass pill" onClick={goHome}>🌱 Plant another</button>
      </div>
    </div>
  )
}
