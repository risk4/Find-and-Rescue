function smoothstep(edge0: number, edge1: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * Deterministic forest elevation. The trail corridor stays level so the 2D
 * vehicle handling and the road mesh remain aligned, while the forest floor
 * rolls gently on either side and rises into distant ridges.
 */
export function groundHeight(x: number, z: number) {
  const side = smoothstep(7, 70, Math.abs(x))
  const rolling =
    2.4 * Math.sin(x * 0.044 + z * 0.017) +
    1.7 * Math.sin(z * 0.063 - x * 0.021 + 1.4) +
    0.9 * Math.sin((x - z) * 0.11)
  const ridge = smoothstep(160, 760, Math.hypot(x, z)) * side * (12 + 4 * Math.sin(x * 0.01) * Math.cos(z * 0.008))
  return side * rolling + ridge
}

/** 1 on the packed-dirt trail, fading to 0 on the loose forest floor. */
export function trailBlend(x: number) {
  return 1 - smoothstep(4.2, 7.5, Math.abs(x))
}

/** Damp hollows where mud collects: 0 (firm) to 1 (soft), deterministic in x/z. */
function softness(x: number, z: number) {
  const a = 0.5 + 0.5 * Math.sin(x * 0.071 + z * 0.053 + 1.2)
  const b = 0.5 + 0.5 * Math.sin(z * 0.043 - x * 0.037 + 0.4)
  return smoothstep(0.25, 0.9, a * b * 1.35)
}

/**
 * Tyre/track friction coefficient of the ground (before weather and vehicle
 * multipliers). Packed trail soil bites well; leaf litter and mud do not.
 */
export function surfaceGrip(x: number, z: number) {
  const trail = trailBlend(x)
  const floor = 0.64 - 0.16 * softness(x, z)
  return floor + (0.86 - floor) * trail
}

/** Rolling-resistance coefficient: low on the trail, high in soft forest soil. */
export function surfaceDrag(x: number, z: number) {
  const trail = trailBlend(x)
  const floor = 0.085 + 0.05 * softness(x, z)
  return floor + (0.032 - floor) * trail
}
