// A tiny synth, so the meadow has sound without shipping audio files: a soft wind-and-pad ambience,
// music-box notes as commits land, bells for releases, chirps for birds.
let ctx: AudioContext | null = null
let master: GainNode | null = null
let muted = typeof localStorage !== 'undefined' && localStorage.getItem('tree:muted') === '1'
const listeners = new Set<(m: boolean) => void>()
export const isMuted = () => muted
export const onMute = (f: (m: boolean) => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export function setMuted(m: boolean) {
  muted = m
  try { localStorage.setItem('tree:muted', m ? '1' : '0') } catch { /* private mode */ }
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.1)
  listeners.forEach((f) => f(m))
}

function ac() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
      master = ctx.createGain(); master.gain.value = muted ? 0 : 1
      const comp = ctx.createDynamicsCompressor()
      master.connect(comp).connect(ctx.destination)
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return muted ? null : ctx
  } catch { return null }
}

let verb: ConvolverNode | null = null
function reverb(a: AudioContext) {
  if (verb) return verb
  const len = a.sampleRate * 2.2, buf = a.createBuffer(2, len, a.sampleRate)
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) }
  verb = a.createConvolver(); verb.buffer = buf
  const wet = a.createGain(); wet.gain.value = 0.35
  verb.connect(wet).connect(master!)
  return verb
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.08, slide = 0, delay = 0, wet = true) {
  const a = ac(); if (!a) return
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + delay
  o.type = type; o.frequency.setValueAtTime(freq, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur)
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g); g.connect(master!); if (wet) g.connect(reverb(a))
  o.start(t); o.stop(t + dur + 0.05)
}

function noise(dur: number, from: number, to: number, gain: number, delay = 0) {
  const a = ac(); if (!a) return
  const len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const src = a.createBufferSource(); src.buffer = buf
  const f = a.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2
  const t = a.currentTime + delay
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur)
  const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(master!); src.start(t)
}

// C major pentatonic, two octaves up from C5
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1568, 1760]
let lastNote = 0

// ---- ambience: wind through the meadow and a slow pad ----
let amb: { wind: GainNode; windF: BiquadFilterNode; pad: GainNode; padF: BiquadFilterNode; oscs: OscillatorNode[] } | null = null
function startAmbience() {
  const a = ac(); if (!a || amb) return
  const len = a.sampleRate * 4, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5 }
  const src = a.createBufferSource(); src.buffer = buf; src.loop = true
  const windF = a.createBiquadFilter(); windF.type = 'lowpass'; windF.frequency.value = 500
  const wind = a.createGain(); wind.gain.value = 0
  src.connect(windF).connect(wind).connect(master!); src.start()
  const pad = a.createGain(); pad.gain.value = 0
  const padF = a.createBiquadFilter(); padF.type = 'lowpass'; padF.frequency.value = 900
  pad.connect(padF).connect(master!); padF.connect(reverb(a))
  const oscs = [130.81, 196, 261.63, 329.63].map((f, i) => {
    const o = a.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = f; o.detune.value = (i - 1.5) * 4
    const g = a.createGain(); g.gain.value = 0.035 / (1 + i * 0.4)
    o.connect(g).connect(pad); o.start(); return o
  })
  amb = { wind, windF, pad, padF, oscs }
  pad.gain.setTargetAtTime(1, a.currentTime, 2)
  wind.gain.setTargetAtTime(0.05, a.currentTime, 2)
}
/** Shape the ambience to the day: windier in quiet snowy stretches, a darker pad at dusk. */
export function ambience(snow: number, dusk: number) {
  if (!amb || !ctx) return
  const t = ctx.currentTime
  amb.wind.gain.setTargetAtTime(0.04 + snow * 0.16, t, 0.4)
  amb.windF.frequency.setTargetAtTime(350 + snow * 900, t, 0.4)
  amb.padF.frequency.setTargetAtTime(1400 - dusk * 800 - snow * 500, t, 0.6)
  amb.oscs[3].frequency.setTargetAtTime(snow > 0.5 ? 311.13 : 329.63, t, 0.8) // minor in the quiet weeks
}
export function stopAmbience() {
  if (!amb || !ctx) return
  const a = amb; amb = null
  a.pad.gain.setTargetAtTime(0, ctx.currentTime, 0.5); a.wind.gain.setTargetAtTime(0, ctx.currentTime, 0.5)
  setTimeout(() => a.oscs.forEach((o) => o.stop()), 2500)
}

export const sfx = {
  unlock: () => { ac() },
  ambience: startAmbience,
  /** A music-box note for a day of commits: busier days ring higher. */
  pluck: (busy: number) => {
    const now = performance.now(); if (now - lastNote < 70) return; lastNote = now
    const i = Math.max(0, Math.min(SCALE.length - 1, Math.round(busy * (SCALE.length - 1))))
    tone(SCALE[i], 0.9, 'triangle', 0.035); tone(SCALE[i] * 2, 0.4, 'sine', 0.008)
  },
  bell: () => { const f = SCALE[3 + Math.floor(Math.random() * 4)]; tone(f, 2.2, 'sine', 0.06); tone(f * 2.76, 1.2, 'sine', 0.02); tone(f * 5.4, 0.5, 'sine', 0.008) },
  chirp: () => { for (let i = 0; i < 3; i++) tone(2600 + Math.random() * 600, 0.07, 'sine', 0.03, 900, i * 0.09 + Math.random() * 0.02, false) },
  fruit: () => [0, 2, 4, 5, 7, 9].forEach((n, i) => tone(SCALE[n], 0.8, 'triangle', 0.045, 0, i * 0.07)),
  plantFall: () => noise(0.7, 3000, 400, 0.06),
  plantLand: () => { tone(110, 0.25, 'sine', 0.14, -50, 0, false); noise(0.25, 800, 200, 0.08) },
  sprout: () => [0, 2, 4, 7].forEach((n, i) => tone(SCALE[n], 1.4, 'triangle', 0.04, 0, i * 0.11)),
  snow: () => noise(1.6, 400, 1600, 0.05),
  rustle: () => { noise(0.5, 2500, 5000, 0.05); noise(0.35, 1800, 3500, 0.03, 0.12) },
  whoosh: () => noise(0.9, 300, 2400, 0.05),
  flip: () => tone(880, 0.08, 'sine', 0.04),
  tick: (f = 600) => tone(f, 0.05, 'sine', 0.03, 0, 0, false),
  finale: () => [0, 4, 7, 9, 12].forEach((n, i) => { const f = n < SCALE.length ? SCALE[Math.min(n, SCALE.length - 1)] : SCALE[SCALE.length - 1]; tone(f, 1.6, 'triangle', 0.045, 0, i * 0.12) }),
}
