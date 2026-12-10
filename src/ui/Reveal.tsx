import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import { drawCard } from '../card'
import { sfx } from '../sfx'

export function Reveal() {
  const data = useGame((s) => s.data)!
  const run = useGame((s) => s.run)
  const startRun = useGame((s) => s.startRun)
  const toHome = useGame((s) => s.toHome)
  const backToTree = useGame((s) => s.backToTree)
  const [saved, setSaved] = useState(false)
  // (Back, Escape or the button: the finished tree again)
  // (the card and its buttons sink away for a fifth of a second, then the tree comes back up through the meadow)
  const [leaving, setLeaving] = useState(false)
  const back = () => {
    if (leaving) return
    setLeaving(true)
    window.setTimeout(() => { if (history.state?.card) history.back(); else backToTree() }, 200)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') back() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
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
    // wait for the screen to be up (the card is drawn after it, so the tap answers at once), and for the fonts
    // (after the tree has dissolved into the meadow: drawing it is heavy, and would freeze that dissolve)
    void new Promise((r) => window.setTimeout(r, 560)).then(() => document.fonts.ready).then(() => Promise.all([document.fonts.load('800 80px "Fraunces Variable"'), document.fonts.load('600 24px "Inter Variable"')])).catch(() => {}).then(() => {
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
  // (whether this phone can share a picture is known before the picture is: the buttons take their places once, and keep them)
  const [shareable] = useState(() => { try { return typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([new Blob(['x'], { type: 'image/png' })], 'card.png', { type: 'image/png' })] }) } catch { return false } })
  const canShareFile = shareable
  const copy = () => { void navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); sfx.tick(880); setTimeout(() => setCopied(false), 1800) }) }
  return (
    <>
    {/* (outside the card's tilting stage, so it stays in the corner of the screen) */}
    <button className="pill dark back" onClick={back} aria-label="Back to the tree">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14.5 5.5 8 12l6.5 6.5" /></svg><span>Back to the tree</span>
    </button>
    <div className={`reveal ${leaving ? 'leaving' : ''}`}>
      <div className={`cardwrap ${drawn ? 'ready' : ''}`}>
        <canvas ref={ref} className="card" role="img" aria-label={`${run?.persona ?? 'Commit Tree'} share card: ${data.totals.commits} commits over ${data.totals.activeDays} days`} />
      </div>
      <div className="actions">
        <div className="lead">
          {/* (the download is in its place from the start, and wakes when the picture is ready: nothing jumps) */}
          {canShareFile && <button className={`button primary ${file ? '' : 'wait'}`} aria-disabled={!file} onClick={() => { if (file) navigator.share({ files: [file], title: `Commit Tree ${data.year}`, url: location.href }).catch(() => {}) }}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M6 12.5v6h12v-6" /></svg>Share card
          </button>}
          <a className={`button ${canShareFile ? 'pill dark' : 'primary'} ${url ? '' : 'wait'}`} href={url ?? undefined} download={`commit-tree-${slug}.png`} aria-disabled={!url} onClick={(e) => { if (!url) { e.preventDefault(); return } sfx.tick(880); setSaved(true); setTimeout(() => setSaved(false), 2200) }}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14" /></svg>{!url && !canShareFile ? 'Preparing…' : saved ? 'Saved ✓' : canShareFile ? 'Download' : 'Download card'}
          </a>
        </div>
        <div className="more">
          <button className="pill dark" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
          <button className="pill dark" onClick={startRun}>Grow it again</button>
          <button className="pill dark" onClick={toHome}>Plant another</button>
        </div>
      </div>
    </div>
    </>
  )
}
