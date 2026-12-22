function smoothstep(edge0: number, edge1: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Lateral world X of the winding forest trail centreline at longitudinal position z. */
export function trailCenterX(z: number) {
  return -18 * Math.sin(z * 0.011) - 6 * Math.sin(z * 0.024)
}

/** Lateral world X of the rocky forest creek running along the left valley floor. */
export function streamCenterX(z: number) {
  return trailCenterX(z) - 15.5 - 3.2 * Math.sin(z * 0.017 + 0.8)
}

/** Half-width of the packed-dirt trail ribbon drawn through the forest. */
export const trailHalfWidth = 4.75

/** Height of the trail deck above the flat corridor in metres. */
export const trailDeckHeight = 0.06

/** Width of the sloping shoulder that blends the trail deck back into the floor. */
export const trailShoulder = 0.45

/**
 * Bare forest elevation: the winding trail corridor stays level so 2D vehicle
 * handling and the floor mesh stay aligned, while the left bank dips into a
 * shallow rocky creek channel and the valley rolls into distant ridges.
 */
export function terrainHeight(x: number, z: number) {
  const dx = x - trailCenterX(z)
  const absDx = Math.abs(dx)
  const side = smoothstep(7.8, 72, absDx)
  const rolling =
    2.4 * Math.sin(x * 0.044 + z * 0.017) +
    1.7 * Math.sin(z * 0.063 - x * 0.021 + 1.4) +
    0.9 * Math.sin((x - z) * 0.11)
  const ridge = smoothstep(160, 760, Math.hypot(x, z)) * side * (12 + 4 * Math.sin(x * 0.01) * Math.cos(z * 0.008))
  const streamDist = Math.abs(x - streamCenterX(z))
  const streamCut = (1 - smoothstep(1.4, 7.6, streamDist)) * smoothstep(8.2, 11.2, absDx) * 0.78
  return side * rolling + ridge - streamCut
}

/**
 * Lift of the drawn trail deck above the bare floor at (x, z).
 * Flat across the road and ramping down to zero over its shoulders, so wheels
 * and tracks rest on the dirt surface without sinking or hitting a step.
 */
export function trailLift(x: number, z = 0) {
  const edge = Math.abs(x - trailCenterX(z))
  if (edge >= trailHalfWidth) return 0
  return trailDeckHeight * Math.min(1, (trailHalfWidth - edge) / trailShoulder)
}

/**
 * Elevation of the surface everything travels on: forest floor plus the trail
 * deck, matching both the drawn floor mesh and the raised road ribbon.
 */
export function groundHeight(x: number, z: number) {
  return terrainHeight(x, z) + trailLift(x, z)
}

/** 1 on the packed-dirt trail, fading to 0 on the loose forest floor. */
export function trailBlend(x: number, z = 0) {
  return 1 - smoothstep(4.2, 7.5, Math.abs(x - trailCenterX(z)))
}

/** Half-size of the rendered forest floor in metres. */
export const terrainExtent = 2600

/**
 * Sample lines for the rendered forest floor mesh. Cells are 2 m around the
 * trail and through the detailed forest bands so the drawn floor matches
 * terrainHeight under the wheels off-road and stays beneath the raised trail
 * deck, widen to 6 m across the drivable valley, then stretch out over the
 * distant ridges. Compact quality doubles the spacing to keep the vertex count low.
 */
export function terrainGrid(compact = false) {
  const nearStep = compact ? 4 : 2
  const valleyStep = compact ? 8 : 6
  const axis = (nearHalf: number) => {
    const half: number[] = []
    const near = Math.round(nearHalf / nearStep)
    for (let i = 0; i <= near; i++) half.push(i * nearStep)
    const valley = Math.round((2100 - nearHalf) / valleyStep)
    for (let i = 1; i <= valley; i++) half.push(nearHalf + i * valleyStep)
    let edge = half[half.length - 1]
    let step = valleyStep * 2
    while (edge < terrainExtent) {
      edge = Math.min(terrainExtent, edge + step)
      half.push(edge)
      step *= 1.6
    }
    const lines: number[] = []
    for (let i = half.length - 1; i > 0; i--) lines.push(-half[i])
    for (const value of half) lines.push(value)
    return lines
  }
  // x stays fine around the trail corridor; z keeps fine cells along the detailed bands.
  return { xs: axis(104), zs: axis(560) }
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
  const trail = trailBlend(x, z)
  const floor = 0.64 - 0.16 * softness(x, z)
  return floor + (0.86 - floor) * trail
}

/** Rolling-resistance coefficient: low on the trail, high in soft forest soil. */
export function surfaceDrag(x: number, z: number) {
  const trail = trailBlend(x, z)
  const floor = 0.085 + 0.05 * softness(x, z)
  return floor + (0.032 - floor) * trail
}
