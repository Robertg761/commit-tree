import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import { cardDrawn, drawCardAhead } from '../card'
import { sfx } from '../sfx'

export function Reveal() {
  const data = useGame((s) => s.data)!
  const run = useGame((s) => s.run)
  const startRun = useGame((s) => s.startRun)
  const toHome = useGame((s) => s.toHome)
  const backToTree = useGame((s) => s.backToTree)
  const [saved, setSaved] = useState(false)
  // (Back, Escape or the button: the finished tree again)
  const [leaving, setLeaving] = useState(false)
  const back = () => {
    if (leaving || useGame.getState().phase !== 'reveal') return
    // (the card stays put over the tree screen until its tree is drawn, then fades away off it)
    setLeaving(true)
    if (history.state?.card) history.back(); else backToTree()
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
  // (a press before the picture is ready is kept, and carried out the moment it is: never a dead button)
  const wantRef = useRef<'share' | 'save' | null>(null)
  const [want, setWant] = useState<'share' | 'save' | null>(null)
  const queueWant = (w: 'share' | 'save') => { wantRef.current = w; setWant(w) }
  const saveRef = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    let live = true, made = ''
    const t0 = performance.now(), ahead = cardDrawn(data)
    // the card was drawn while the finale was up, so it rises with the screen; if not (a link straight here), it is
    // drawn once the screen is up, since drawing it is heavy and would freeze the screen's fade
    void (ahead ? Promise.resolve() : new Promise((r) => window.setTimeout(r, 560))).then(() => drawCardAhead(data)).then(({ c: made0, blob }) => {
      if (!live) return
      // (a beat after the screen opens, so the card rises into it rather than being there)
      window.setTimeout(() => {
        if (!live) return
        c.width = made0.width; c.height = made0.height
        c.getContext('2d')!.drawImage(made0, 0, 0)
        setDrawn(true); sfx.sprout()
        if (blob) {
          made = URL.createObjectURL(blob)
          const nextFile = new File([blob], `commit-tree-${slug}.png`, { type: 'image/png' })
          setUrl(made); setFile(nextFile)
          const pending = wantRef.current
          if (pending) {
            wantRef.current = null; setWant(null)
            if (pending === 'share' && ((navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? true)) {
              navigator.share({ files: [nextFile], title: `Commit Tree ${data.year}`, url: location.href }).catch(() => {})
            } else if (pending === 'save') {
              requestAnimationFrame(() => saveRef.current?.click())
            }
          }
        }
      }, Math.max(0, 80 - (performance.now() - t0)))
    })
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [data, run, slug])
  // (whether this phone can share a picture is known before the picture is: the buttons take their places once, and keep them)
  const [shareable] = useState(() => { try { return typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([new Blob(['x'], { type: 'image/png' })], 'card.png', { type: 'image/png' })] }) } catch { return false } })
  const canShareFile = shareable
  const share = () => { if (file) navigator.share({ files: [file], title: `Commit Tree ${data.year}`, url: location.href }).catch(() => {}) }
  const copy = () => { void navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); sfx.tick(880); setTimeout(() => setCopied(false), 1800) }) }
  return (
    <>
    {/* (outside the card's tilting stage, so it stays in the corner of the screen) */}
    <button className={`pill dark back ${leaving ? 'leaving' : ''}`} onClick={back} aria-label="Back to the tree">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14.5 5.5 8 12l6.5 6.5" /></svg><span>Back to the tree</span>
    </button>
    <div className={`reveal ${leaving ? 'leaving' : ''}`}>
      <div className={`cardwrap ${drawn ? 'ready' : ''}`}>
        <canvas ref={ref} className="card" role="img" aria-label={`${run?.persona ?? 'Commit Tree'} share card: ${data.totals.commits} commits over ${data.totals.activeDays} days`} />
      </div>
      <div className={`actions ${drawn ? 'in' : ''}`}>
        <div className="lead">
          {/* (the download is in its place from the start, and wakes when the picture is ready: nothing jumps) */}
          {canShareFile && <button className={`button primary ${file ? '' : 'wait'}`} aria-disabled={!file} onClick={() => { if (file) share(); else queueWant('share') }}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M6 12.5v6h12v-6" /></svg>{want === 'share' ? 'Preparing…' : 'Share card'}
          </button>}
          <a ref={saveRef} className={`button ${canShareFile ? 'pill dark' : 'primary'} ${url ? '' : 'wait'}`} href={url ?? undefined} download={`commit-tree-${slug}.png`} aria-disabled={!url} onClick={(e) => { if (!url) { e.preventDefault(); queueWant('save'); return } sfx.tick(880); setSaved(true); setTimeout(() => setSaved(false), 2200) }}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14" /></svg>{(!url && !canShareFile) || want === 'save' ? 'Preparing…' : saved ? 'Saved ✓' : canShareFile ? 'Download' : 'Download card'}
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
