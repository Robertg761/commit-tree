import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import { drawCard } from '../card'

export function Reveal() {
  const data = useGame((s) => s.data)!
  const run = useGame((s) => s.run)
  const startRun = useGame((s) => s.startRun)
  const ref = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    drawCard(c, data, run)
    setUrl(c.toDataURL('image/png'))
    c.toBlob((b) => b && setFile(new File([b], `desk-year-${data.year}.png`, { type: 'image/png' })), 'image/png')
  }, [data, run])
  const canShareFile = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  return (
    <div className="reveal">
      <canvas ref={ref} className="card" role="img" aria-label={`Desk Year ${data.year} share card: ${data.totals.commits} commits over ${data.totals.activeDays} days`} />
      <div className="row center">
        <button onClick={startRun}>Live it again</button>
        {url && <a className="button primary" href={url} download={`desk-year-${data.year}.png`}>Download card</a>}
        {canShareFile && <button onClick={() => navigator.share({ files: [file!], title: `Desk Year ${data.year}` }).catch(() => {})}>Share…</button>}
      </div>
    </div>
  )
}
