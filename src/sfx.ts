// Tiny synth so the desk has sound without shipping audio files.
let ctx: AudioContext | null = null
let muted = false
export const setMuted = (m: boolean) => { muted = m }
export const isMuted = () => muted
function ac() {
  if (muted) return null
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch { return null }
}
function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.08, slide = 0, delay = 0) {
  const a = ac(); if (!a) return
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + delay
  o.type = type; o.frequency.setValueAtTime(freq, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur)
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02)
}
export const sfx = {
  unlock: () => { ac() },
  squash: () => tone(180, 0.12, 'square', 0.07, -120),
  build: (step: number) => tone(520 + step * 60, 0.05, 'triangle', 0.05),
  built: () => { tone(660, 0.1, 'triangle', 0.08); tone(990, 0.16, 'triangle', 0.08, 0, 0.08) },
  clear: () => tone(320, 0.07, 'sawtooth', 0.04, 200),
  file: () => tone(740, 0.06, 'sine', 0.06),
  miss: () => tone(140, 0.2, 'sine', 0.06, -60),
  robot: () => tone(1200, 0.05, 'square', 0.025, 400),
  sip: () => { tone(300, 0.12, 'sine', 0.06, 200); tone(420, 0.12, 'sine', 0.05, 200, 0.1) },
  flow: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, 'triangle', 0.06, 0, i * 0.06)),
  ship: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'square', 0.05, 0, i * 0.09)),
  lock: () => { tone(110, 0.5, 'sawtooth', 0.09, -50); tone(82, 0.6, 'square', 0.06, -30, 0.1) },
  flip: () => tone(880, 0.04, 'sine', 0.03),
  tick: (f = 600) => tone(f, 0.05, 'sine', 0.04),
}
