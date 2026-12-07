import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import { drawCard } from '../card'

export function Reveal() {
  const data = useGame((s) => s.data)!
  const results = useGame((s) => s.results)
  const setPhase = useGame((s) => s.setPhase)
  const ref = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    drawCard(c, data, results)
    setUrl(c.toDataURL('image/png'))
    c.toBlob((b) => b && setFile(new File([b], `desk-year-${data.year}.png`, { type: 'image/png' })), 'image/png')
  }, [data, results])
  const canShareFile = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  const played = Object.keys(results).length

  return (
    <div className="reveal">
      <canvas ref={ref} className="card" role="img" aria-label={`Desk Year ${data.year} share card: ${data.totals.commits} commits over ${data.totals.activeDays} days, ${played} shifts worked`} />
      <div className="row center">
        <button onClick={() => setPhase('desk')}>{played < data.shifts.length ? 'Work another shift' : 'Back to the desk'}</button>
        {url && <a className="button primary" href={url} download={`desk-year-${data.year}.png`}>Download card</a>}
        {canShareFile && <button onClick={() => navigator.share({ files: [file!], title: `Desk Year ${data.year}` }).catch(() => {})}>Share…</button>}
      </div>
    </div>
  )
}
