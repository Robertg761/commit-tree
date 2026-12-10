// The shape of a weeping willow's crown, worked out with the tree (model.ts). Kept apart from its
// painter (willow.ts), which needs the painting code that model.ts can't import.
import type { Branch, Leaf, Style } from './model'

const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
/**
 * A willow's curtain hangs all round its dome, in front of its trunk and limbs too. Its limbs are
 * spread to either side so the crown stays balanced, and seen from the side the strands of the
 * ones that reach toward us would all hang at its edges: so part of what grows on the near side
 * hangs across the near face of the dome instead, at the height it grows (model.ts, the finished
 * tree's places; each keeps its week and its wood).
 */
export function drape(leaves: Leaf[], st: Style, branches: Branch[]) {
  for (const l of leaves) {
    if (l.d < 0.05 || hash(l.h1 * 91.3 + l.h2 * 17.9) > 0.55) continue
    const u = 0.08 + 0.6 * hash(l.h2 * 33.1 + l.v * 1.7)
    l.x = l.bx = st.cx + (l.x - st.cx) * u
  }
  // And it is a dome: rounded over the top and down its shoulders. Shoots that run out flat at the
  // top would square its corners, so what grows above that round hangs from a little lower.
  let top = -Infinity, wl = 0, wr = 0
  for (const l of leaves) { top = Math.max(top, l.y); if (l.x < st.cx) wl = Math.max(wl, st.cx - l.x); else wr = Math.max(wr, l.x - st.cx) }
  const edge = st.zA + (top - st.zA) * 0.42
  for (const l of leaves) {
    const w = (l.x < st.cx ? wl : wr) * 1.06
    if (w <= 0) continue
    const u = Math.min(1, Math.abs(l.x - st.cx) / w)
    const env = edge + (top - edge) * Math.pow(1 - Math.pow(u, 1.9), 1 / 1.9)
    // (never below the wood it hangs from: a limb's arch is under its foliage, not over it)
    if (l.y > env) l.y = l.by = Math.max(branches[l.ab].ys[l.ai] + 0.01, env - (l.y - env) * 0.3 * hash(l.h1 * 5.3 + l.v))
  }
}
