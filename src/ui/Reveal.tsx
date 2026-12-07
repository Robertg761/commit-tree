import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import { drawCard } from '../card'

export function Reveal() {
  const data = useGame((s) => s.data)!
  const results = useGame((s) => s.results)
  const setPhase = useGame((s) => s.setPhase)
  const ref = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!ref.current) return
    drawCard(ref.current, data, results)
    setUrl(ref.current.toDataURL('image/png'))
  }, [data, results])

  async function share() {
    if (!ref.current) return
    const blob = await new Promise<Blob | null>((r) => ref.current!.toBlob(r, 'image/png'))
    if (!blob) return
    const file = new File([blob], `desk-year-${data.year}.png`, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: `Desk Year ${data.year}` }).catch(() => {})
  }

  return (
    <div className="reveal">
      <canvas ref={ref} className="card" />
      <div className="row center">
        <button onClick={() => setPhase('desk')}>Back to the desk</button>
        {url && <a className="button primary" href={url} download={`desk-year-${data.year}.png`}>Download card</a>}
        {'canShare' in navigator && <button onClick={share}>Share…</button>}
      </div>
    </div>
  )
}
