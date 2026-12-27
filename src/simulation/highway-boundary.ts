import { trailCenterX } from './terrain.ts'

export const highwayBarrierZ = 1925
export const highwayBarrierHalfWidth = 9

/** Detects a swept crossing of either collapsed highway bridge. */
export function crossesHighwayBarrier(
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  halfWidth = highwayBarrierHalfWidth,
) {
  const dz = endZ - startZ
  if (Math.abs(dz) < 1e-9) return false

  for (const sign of [-1, 1]) {
    const barrierZ = sign * highwayBarrierZ
    const t = (barrierZ - startZ) / dz
    if (t < 0 || t > 1) continue
    const crossingX = startX + (endX - startX) * t
    if (Math.abs(crossingX - trailCenterX(barrierZ)) <= halfWidth) return true
  }
  return false
}
