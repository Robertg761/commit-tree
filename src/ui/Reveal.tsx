import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import { drawCard } from '../card'

export function Reveal() {
  const data = useGame((s) => s.data)!
  const run = useGame((s) => s.run)
  const startRun = useGame((s) => s.startRun)
  const goHome = useGame((s) => s.goHome)
  const slug = data.repo ? data.repo.fullName.replace('/', '-') : String(data.year)
  const ref = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    drawCard(c, data)
    setUrl(c.toDataURL('image/png'))
    c.toBlob((b) => b && setFile(new File([b], `commit-tree-${slug}.png`, { type: 'image/png' })), 'image/png')
  }, [data, run, slug])
  const canShareFile = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  return (
    <div className="reveal">
      <canvas ref={ref} className="card" role="img" aria-label={`${run?.persona ?? 'Commit Tree'} share card: ${data.totals.commits} commits over ${data.totals.activeDays} days`} />
      <div className="row center">
        <button onClick={startRun}>Grow it again</button>
        <button onClick={goHome}>Try another repo</button>
        {url && <a className="button primary" href={url} download={`commit-tree-${slug}.png`}>Download card</a>}
        {canShareFile && <button onClick={() => navigator.share({ files: [file!], title: `Commit Tree ${data.year}`, url: location.href }).catch(() => {})}>Share…</button>}
      </div>
    </div>
  )
}
