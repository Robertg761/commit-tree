// A warm, acoustic Web Audio soundscape with zero audio files:
// gentle breathing meadow breeze, soft kalimba/marimba plucks, warm felt chimes,
// natural distant songbird calls, and subtle wooden tactile clicks.
let ctx: AudioContext | null = null
let master: GainNode | null = null
let warmth: BiquadFilterNode | null = null
let muted = typeof localStorage !== 'undefined' && localStorage.getItem('tree:muted') === '1'
const listeners = new Set<(m: boolean) => void>()
export const isMuted = () => muted
export const onMute = (f: (m: boolean) => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export function setMuted(m: boolean) {
  muted = m
  try { localStorage.setItem('tree:muted', m ? '1' : '0') } catch { /* private mode */ }
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.12)
  listeners.forEach((f) => f(m))
}

function ac() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
      master = ctx.createGain(); master.gain.value = muted ? 0 : 1
      // gentle master warmth filter so nothing ever sounds harsh or piercing
      warmth = ctx.createBiquadFilter(); warmth.type = 'lowpass'; warmth.frequency.value = 4200; warmth.Q.value = 0.5
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -18; comp.ratio.value = 3
      master.connect(warmth).connect(comp).connect(ctx.destination)
      // (a tab in the background goes quiet, and picks up again where it was when it comes back)
      document.addEventListener('visibilitychange', () => {
        if (!ctx || !master) return
        if (document.hidden) { master.gain.setTargetAtTime(0, ctx.currentTime, 0.08); setTimeout(() => { if (document.hidden && ctx?.state === 'running') void ctx.suspend() }, 400) }
        else { if (ctx.state === 'suspended') void ctx.resume(); master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.3) }
      })
    }
    if (ctx.state === 'suspended' && !document.hidden) void ctx.resume()
    return muted ? null : ctx
  } catch { return null }
}

let verb: ConvolverNode | null = null
function reverb(a: AudioContext) {
  if (verb) return verb
  const len = Math.floor(a.sampleRate * 1.9), buf = a.createBuffer(2, len, a.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c)
    let lp = 0
    for (let i = 0; i < len; i++) {
      // soft low-passed impulse response for a warm wooden room rather than metallic shimmer
      lp = lp * 0.72 + (Math.random() * 2 - 1) * 0.28
      d[i] = lp * Math.pow(1 - i / len, 3.0)
    }
  }
  verb = a.createConvolver(); verb.buffer = buf
  const damp = a.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 1800
  const wet = a.createGain(); wet.gain.value = 0.28
  verb.connect(damp).connect(wet).connect(master!)
  return verb
}

/** A soft, low-passed acoustic tone with a gentle attack and natural exponential decay. */
function softTone(freq: number, dur: number, gain = 0.04, opts: { attack?: number; slide?: number; delay?: number; wet?: boolean; cutoff?: number; body?: number } = {}) {
  const a = ac(); if (!a) return
  const { attack = 0.016, slide = 0, delay = 0, wet = true, cutoff = 1800, body = 0 } = opts
  const t = a.currentTime + delay
  const o = a.createOscillator(), f = a.createBiquadFilter(), g = a.createGain()
  o.type = 'sine'
  o.frequency.setValueAtTime(freq, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur)
  f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.Q.value = 0.6
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(gain, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(f).connect(g).connect(master!)
  if (wet) g.connect(reverb(a))
  o.start(t); o.stop(t + dur + 0.06)

  // optional woody marimba/kalimba overtone (2x harmonic with fast decay)
  if (body > 0) {
    const o2 = a.createOscillator(), g2 = a.createGain()
    o2.type = 'sine'; o2.frequency.setValueAtTime(freq * 2, t)
    g2.gain.setValueAtTime(0.0001, t)
    g2.gain.linearRampToValueAtTime(gain * body, t + Math.min(0.01, attack))
    g2.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.11, dur * 0.25))
    o2.connect(f); o2.connect(g2).connect(master!)
    o2.start(t); o2.stop(t + Math.min(0.14, dur * 0.3) + 0.03)
  }
}

function softNoise(dur: number, from: number, to: number, gain: number, delay = 0, q = 0.9) {
  const a = ac(); if (!a) return
  const len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0)
  let lp = 0
  for (let i = 0; i < len; i++) { lp = lp * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = lp }
  const src = a.createBufferSource(); src.buffer = buf
  const f = a.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q
  const t = a.currentTime + delay
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur)
  const g = a.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(gain, t + dur * 0.32)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(master!); src.start(t)
}

// Warm D major pentatonic in a mellow middle register (D4 to F#5)
const SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99]
let lastNote = 0

// ---- ambience: gentle breathing breeze and a whisper-soft felt resonance ----
let amb: { wind: GainNode; windF: BiquadFilterNode; breath: GainNode; rain: GainNode; third: OscillatorNode; stop: () => void } | null = null
function startAmbience() {
  const a = ac(); if (!a || amb) return
  // warm brown-ish air buffer (4s seamless loop)
  const len = a.sampleRate * 4, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) { last = (last + 0.018 * (Math.random() * 2 - 1)) / 1.018; d[i] = last * 3.2 }
  // crossfade loop ends to prevent any click
  const xf = Math.floor(a.sampleRate * 0.15)
  for (let i = 0; i < xf; i++) { const k = i / xf; d[i] = d[i] * k + d[len - xf + i] * (1 - k) }
  const src = a.createBufferSource(); src.buffer = buf; src.loop = true
  const windF = a.createBiquadFilter(); windF.type = 'lowpass'; windF.frequency.value = 320; windF.Q.value = 0.5
  const wind = a.createGain(); wind.gain.value = 0
  // slow breeze swell (0.09 Hz) so the air breathes organically instead of sitting flat
  const windLfo = a.createOscillator(); windLfo.type = 'sine'; windLfo.frequency.value = 0.09
  const windMod = a.createGain(); windMod.gain.value = 0.008
  windLfo.connect(windMod).connect(wind.gain)
  src.connect(windF).connect(wind).connect(master!)
  src.start(); windLfo.start()

  // whisper-quiet breathing warm resonance (never a flat organ drone): swells gently in and out
  const breath = a.createGain(); breath.gain.value = 0
  const breathF = a.createBiquadFilter(); breathF.type = 'lowpass'; breathF.frequency.value = 480
  const breathLfo = a.createOscillator(); breathLfo.type = 'sine'; breathLfo.frequency.value = 0.055
  const breathDepth = a.createGain(); breathDepth.gain.value = 0.35
  const breathEnv = a.createGain(); breathEnv.gain.value = 0.65
  breathLfo.connect(breathDepth).connect(breathEnv.gain)
  breath.connect(breathF).connect(breathEnv).connect(reverb(a))
  const padOscs = [146.83, 220.0, 185.0].map((f, i) => {
    const o = a.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.detune.value = (i - 1) * 3
    const g = a.createGain(); g.gain.value = i === 2 ? 0.005 : 0.009
    o.connect(g).connect(breath); o.start(); return o
  })
  breathLfo.start()

  // soft rain texture (filtered warm noise, silent until a rainy quiet stretch)
  const wlen = a.sampleRate * 2, wbuf = a.createBuffer(1, wlen, a.sampleRate), wd = wbuf.getChannelData(0)
  let rlp = 0
  for (let i = 0; i < wlen; i++) { rlp = rlp * 0.5 + (Math.random() * 2 - 1) * 0.5; wd[i] = rlp }
  const rainSrc = a.createBufferSource(); rainSrc.buffer = wbuf; rainSrc.loop = true
  const rainBp = a.createBiquadFilter(); rainBp.type = 'bandpass'; rainBp.frequency.value = 1600; rainBp.Q.value = 0.6
  const rain = a.createGain(); rain.gain.value = 0
  rainSrc.connect(rainBp).connect(rain).connect(master!)
  rainSrc.start()

  amb = {
    wind, windF, breath, rain, third: padOscs[2],
    stop: () => {
      try { src.stop(); windLfo.stop(); breathLfo.stop(); rainSrc.stop() } catch { /* already stopped */ }
      padOscs.forEach((o) => { try { o.stop() } catch { /* already stopped */ } })
    },
  }
  wind.gain.setTargetAtTime(0.026, a.currentTime, 2.2)
  breath.gain.setTargetAtTime(1, a.currentTime, 3.0)
}

/** Shape the ambience gently to the season and weather. */
export function ambience(wx: { quiet: number; snow: number; rain: number; dry: number; fog: number }, dusk: number) {
  if (!amb || !ctx) return
  const t = ctx.currentTime
  amb.wind.gain.setTargetAtTime(Math.max(0.006, 0.024 + wx.snow * 0.07 + wx.rain * 0.015 - wx.dry * 0.014 - wx.fog * 0.008), t, 0.5)
  amb.windF.frequency.setTargetAtTime(Math.max(160, 320 + wx.snow * 420 - dusk * 90 - wx.fog * 120), t, 0.5)
  amb.third.frequency.setTargetAtTime(wx.quiet > 0.5 ? 174.61 : 185.0, t, 1.2) // F3 in quiet weather, F#3 otherwise
  amb.rain.gain.setTargetAtTime(wx.rain * 0.028, t, 0.6)
}

export function stopAmbience() {
  if (!amb || !ctx) return
  const a = amb; amb = null
  a.breath.gain.setTargetAtTime(0, ctx.currentTime, 0.5)
  a.wind.gain.setTargetAtTime(0, ctx.currentTime, 0.5)
  a.rain.gain.setTargetAtTime(0, ctx.currentTime, 0.3)
  setTimeout(() => a.stop(), 2200)
}

export const sfx = {
  unlock: () => { ac() },
  ambience: startAmbience,
  /** Warm kalimba/marimba pluck as commits grow: busier days sing slightly higher. */
  pluck: (busy: number) => {
    const now = performance.now(); if (now - lastNote < 115) return; lastNote = now
    const i = Math.max(0, Math.min(SCALE.length - 1, Math.round(busy * (SCALE.length - 1))))
    const drift = 1 + (Math.random() - 0.5) * 0.006
    softTone(SCALE[i] * drift, 0.72, 0.026, { attack: 0.014, cutoff: 1400, body: 0.22 })
  },
  /** Soft mellow harp/celesta chime for a release blossom. */
  bell: () => {
    const f = SCALE[3 + Math.floor(Math.random() * 4)]
    softTone(f, 1.8, 0.032, { attack: 0.02, cutoff: 2000 })
    softTone(f * 2, 1.0, 0.007, { attack: 0.025, cutoff: 2200 })
  },
  /** Gentle distant songbird two-note whistle. */
  chirp: () => {
    const base = 1380 + Math.random() * 260
    softTone(base, 0.14, 0.014, { attack: 0.026, slide: 140, cutoff: 2200 })
    softTone(base + 110, 0.17, 0.012, { attack: 0.028, slide: -120, delay: 0.14, cutoff: 2200 })
  },
  /** Warm rolled felt chord for the golden fruit. */
  fruit: () => [0, 2, 3, 5, 6].forEach((n, i) => softTone(SCALE[n], 1.25, 0.028, { attack: 0.024, delay: i * 0.09, cutoff: 1900, body: 0.12 })),
  plantFall: () => softNoise(0.65, 1100, 320, 0.035),
  plantLand: () => {
    softTone(96, 0.24, 0.085, { attack: 0.008, slide: -46, wet: false, cutoff: 400 })
    softNoise(0.22, 420, 140, 0.04)
  },
  sprout: () => [0, 2, 3, 5].forEach((n, i) => softTone(SCALE[n], 1.4, 0.026, { attack: 0.025, delay: i * 0.11, cutoff: 1600, body: 0.1 })),
  /** Soft weather shift cue. */
  weather: (kind: 'snow' | 'rain' | 'dry' | 'fog') => {
    if (kind === 'snow') softNoise(1.5, 320, 900, 0.03)
    else if (kind === 'rain') softNoise(2.0, 160, 65, 0.065)
    else if (kind === 'fog') softNoise(2.0, 220, 140, 0.025)
  },
  rustle: () => { softNoise(0.42, 1200, 2200, 0.025); softNoise(0.3, 900, 1700, 0.018, 0.12) },
  whoosh: () => softNoise(0.75, 260, 1100, 0.028),
  flip: () => softTone(440, 0.1, 0.022, { attack: 0.01, wet: false, cutoff: 1200 }),
  /** Soft wooden tactile tap for UI controls. */
  tick: (f = 600) => {
    const pitch = 210 + Math.max(0, Math.min(1, (f - 300) / 600)) * 120
    softTone(pitch, 0.055, 0.026, { attack: 0.004, slide: -35, wet: false, cutoff: 900 })
  },
  /** Warm closing D-major9 felt swell for the finale. */
  finale: () => [0, 2, 3, 5, 7].forEach((n, i) => softTone(SCALE[n], 2.1, 0.028, { attack: 0.04, delay: i * 0.14, cutoff: 1700 })),
}
