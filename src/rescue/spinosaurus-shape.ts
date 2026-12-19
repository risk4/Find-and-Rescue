// Shared procedural Spinosaurus dimensions. The renderer and simulation use
// the same profiles so every prominent visible part has a gun target volume.

export type SpinosaurusSection = { z: number; y: number; width: number; height: number }

// Local origin is the waterline, forward is -Z. A swimming Spinosaurus rides
// low like a crocodilian: the torso, legs and most of the tail stay submerged,
// while the back, sail, neck and head break the surface.
export const spinosaurusSections: SpinosaurusSection[] = [
  { z: -5.75, y: 1.0, width: 0.035, height: 0.035 },
  { z: -5.3, y: 1.01, width: 0.11, height: 0.085 },
  { z: -4.8, y: 1.04, width: 0.17, height: 0.13 },
  { z: -4.2, y: 1.07, width: 0.23, height: 0.2 },
  { z: -3.6, y: 0.95, width: 0.3, height: 0.34 },
  { z: -3.0, y: 0.65, width: 0.38, height: 0.53 },
  { z: -2.4, y: 0.3, width: 0.52, height: 0.73 },
  { z: -1.7, y: 0.02, width: 0.7, height: 0.88 },
  { z: -0.5, y: -0.06, width: 0.82, height: 0.94 },
  { z: 0.8, y: -0.02, width: 0.74, height: 0.88 },
  { z: 1.8, y: 0.0, width: 0.5, height: 0.62 },
]

/** Tail sections in the tail mesh's pivot frame (pivot at z = 1.8). */
export const spinosaurusTailPivot = 1.8
export const spinosaurusTailSections: SpinosaurusSection[] = [
  { z: 0, y: 0.0, width: 0.5, height: 0.62 },
  { z: 0.7, y: -0.02, width: 0.34, height: 0.5 },
  { z: 1.4, y: -0.04, width: 0.2, height: 0.38 },
  { z: 2.1, y: -0.06, width: 0.11, height: 0.28 },
  { z: 2.8, y: -0.08, width: 0.045, height: 0.18 },
  { z: 3.3, y: -0.1, width: 0.012, height: 0.09 },
]

/** Sail outline in (z, y), thickened across X. The lower edge is buried in
 * the back so the sail grows out of the body instead of floating above it. */
export const spinosaurusSailProfile: [number, number][] = [
  [-2.1, 0.65],
  [-1.85, 1.1],
  [-1.55, 1.52],
  [-1.05, 2.05],
  [-0.45, 2.35],
  [0.15, 2.48],
  [0.75, 2.39],
  [1.25, 2.1],
  [1.7, 1.68],
  [2.05, 1.05],
  [2.35, 0.58],
]
export const SPINOSAURUS_SAIL_PEAK = 2.48

export const spinosaurusEye = { x: 0.34, y: 1.16, z: -4.2 }
export const spinosaurusSnoutTip = { x: 0, y: 1.0, z: -5.75 }
export const spinosaurusSailPeak = { x: 0, y: SPINOSAURUS_SAIL_PEAK, z: 0.3 }

export type SpinosaurusPoint = {
  localX: number
  localY: number
  localZ: number
}

export type SpinosaurusTargetPart = SpinosaurusPoint & {
  radius: number
}

/**
 * Overlapping spheres approximate the rendered snout, head, neck, torso,
 * sail, arms, thighs and tail. Only the surface-breaking parts sit near the
 * waterline; the torso volumes stay above it so auto-fire does not aim at the
 * submerged belly.
 */
export const spinosaurusTargetParts: SpinosaurusTargetPart[] = [
  { localX: 0, localY: 1.0, localZ: -5.55, radius: 0.5 },
  { localX: 0, localY: 1.02, localZ: -5.0, radius: 0.55 },
  { localX: 0, localY: 1.05, localZ: -4.6, radius: 0.6 },
  { localX: 0, localY: 1.08, localZ: -4.15, radius: 0.7 },
  { localX: 0, localY: 0.9, localZ: -3.55, radius: 0.7 },
  { localX: 0, localY: 0.62, localZ: -3.0, radius: 0.75 },
  { localX: 0, localY: 0.35, localZ: -2.4, radius: 0.85 },
  { localX: 0, localY: 0.55, localZ: -1.7, radius: 1.0 },
  { localX: 0, localY: 0.55, localZ: -0.5, radius: 1.15 },
  { localX: 0, localY: 0.5, localZ: 0.8, radius: 1.05 },
  { localX: 0, localY: 0.3, localZ: 1.8, radius: 0.85 },
  { localX: 0, localY: 0.15, localZ: 3.2, radius: 0.7 },
  { localX: 0, localY: 0.0, localZ: 4.8, radius: 0.55 },
  { localX: 0, localY: 1.9, localZ: -1.1, radius: 0.8 },
  { localX: 0, localY: 2.3, localZ: 0.3, radius: 1.0 },
  { localX: 0, localY: 1.65, localZ: 1.5, radius: 0.8 },
  { localX: 0, localY: 1.0, localZ: 2.2, radius: 0.65 },
  { localX: -1.05, localY: 0.2, localZ: -2.5, radius: 0.55 },
  { localX: 1.05, localY: 0.2, localZ: -2.5, radius: 0.55 },
  { localX: -0.8, localY: 0.05, localZ: 0.9, radius: 0.6 },
  { localX: 0.8, localY: 0.05, localZ: 0.9, radius: 0.6 },
]

/** Prominent rendered points that must remain viable gun targets. */
export const spinosaurusVisibleSamples: (SpinosaurusPoint & { name: string })[] = [
  { name: 'snout tip', localX: 0, localY: 1.0, localZ: -5.75 },
  { name: 'eye', localX: 0.34, localY: 1.16, localZ: -4.2 },
  { name: 'head brow', localX: 0, localY: 1.3, localZ: -4.4 },
  { name: 'neck crest', localX: 0, localY: 1.1, localZ: -3.0 },
  { name: 'sail peak', localX: 0, localY: 2.62, localZ: 0.3 },
  { name: 'sail front', localX: 0, localY: 2.25, localZ: -0.9 },
  { name: 'sail back', localX: 0, localY: 2.2, localZ: 1.45 },
  { name: 'sail front base', localX: 0, localY: 0.7, localZ: -2.1 },
  { name: 'sail back base', localX: 0, localY: 0.6, localZ: 2.35 },
  { name: 'dorsal ridge', localX: 0, localY: 1.02, localZ: -0.5 },
  { name: 'tail base top', localX: 0, localY: 0.7, localZ: 1.8 },
  { name: 'tail mid', localX: 0, localY: 0.0, localZ: 3.6 },
  { name: 'tail tip', localX: 0, localY: -0.1, localZ: 5.1 },
  { name: 'left claw', localX: -1.3, localY: 0.1, localZ: -2.85 },
  { name: 'right claw', localX: 1.3, localY: 0.1, localZ: -2.85 },
  { name: 'left thigh', localX: -0.95, localY: 0.0, localZ: 0.9 },
  { name: 'right thigh', localX: 0.95, localY: 0.0, localZ: 0.9 },
]
