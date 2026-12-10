// Where something that lives on the tree meets the wood. The model puts a critter or a bird on a
// branch's centre line; on screen the painted branch has a thickness, so whatever stands on it is
// lifted to its upper side, whatever hangs from it is dropped to its underside, and its shade is
// laid along the way the branch runs.
import { woodAt } from './wood'

export interface Seat { x: number; y: number; /** the slope of the branch there, left to right, in radians */ a: number; /** its radius, px */ r: number }

/**
 * The seat for something at (x, y) on screen: on top of the nearest painted branch (`under`: on
 * its underside), if there is one within `reach` px and it isn't too steep to sit on. Null
 * otherwise: on a thin twig, or against the trunk, things stay where the model has them.
 */
export function seatOn(x: number, y: number, reach: number, under = false, steep = 1.05): Seat | null {
  const w = woodAt(x, y, reach)
  if (!w) return null
  let a = w.a
  if (Math.cos(a) < 0) a += Math.PI
  a = Math.atan2(Math.sin(a), Math.cos(a))
  if (Math.abs(a) > steep) return null
  // (the side of the branch that faces up, on a screen where y runs down)
  const k = (under ? -0.86 : 0.86) * w.r
  return { x: w.x + Math.sin(a) * k, y: w.y - Math.cos(a) * k, a, r: w.r }
}
