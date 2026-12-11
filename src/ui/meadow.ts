/** The last frame the meadow showed, so the tree screen can dissolve in from it rather than from a flat colour. */
export const lastMeadow: { c: HTMLCanvasElement | null; at: number; seed: { x: number; y: number } | null } = { c: null, at: 0, seed: null }

/** Until when a screen still covers the tree screen as it comes up (the share card on the way back): the tree
    screen draws its first frame under it, with no veil of its own. */
export const covered = { until: 0 }
