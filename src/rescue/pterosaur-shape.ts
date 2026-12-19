// Shared procedural pterosaur dimensions. Flight simulation and rendering use
// the same profiles, so every prominent visible part has a gun target volume.

export type PterosaurSection = { z: number; width: number; height: number }

// Local origin is the body centre, forward is -Z. The fuselage is a slender,
// keeled flyer: a long neck and toothy beak, a narrow waist, and a short tail.
// It should read as a soaring animal rather than a round balloon.
export const pterosaurSections: PterosaurSection[] = [
  { z: -2.0, width: 0.075, height: 0.1 },
  { z: -1.85, width: 0.15, height: 0.2 },
  { z: -1.55, width: 0.135, height: 0.22 },
  { z: -1.2, width: 0.115, height: 0.19 },
  { z: -0.85, width: 0.16, height: 0.27 },
  { z: -0.45, width: 0.24, height: 0.4 },
  { z: 0.0, width: 0.225, height: 0.35 },
  { z: 0.5, width: 0.16, height: 0.23 },
  { z: 1.05, width: 0.09, height: 0.13 },
  { z: 1.7, width: 0.045, height: 0.06 },
  { z: 2.25, width: 0.012, height: 0.016 },
]

/** Pivot of the animated wings in the pterosaur's local frame. */
export const PTEROSAUR_WING_PIVOT = { x: 0.22, y: 0.12, z: -0.45 }
/** Maximum wing flap angle used by the procedural renderer. */
export const PTEROSAUR_WING_FLAP = 0.3

// Wing planform in (x, z) relative to the shoulder pivot. The right wing uses
// this outline; the left wing mirrors it across local X. The wrist leads the
// wing and the long wing finger sweeps back to a pointed tip, with a concave
// trailing membrane returning to the body.
export const pterosaurWingProfile: [number, number][] = [
  [0.0, -0.82],
  [0.65, -0.96],
  [1.55, -1.04],
  [2.55, -0.89],
  [3.65, -0.58],
  [4.65, -0.1],
  [5.2, 0.1],
  [4.8, 0.36],
  [3.75, 0.33],
  [2.65, 0.48],
  [1.65, 0.68],
  [0.65, 0.84],
  [0.0, 0.78],
]

// Long backward-swept head crest in (z, y), thickened across X. The lower
// edge stays buried in the skull so the crest grows out of the head.
export const pterosaurCrestProfile: [number, number][] = [
  [-2.05, 0.08],
  [-1.98, 0.62],
  [-1.7, 0.96],
  [-1.25, 1.12],
  [-0.75, 0.92],
  [-0.52, 0.5],
  [-0.95, 0.12],
]

/** Keeled breastbone in (z, y), thickened across X. */
export const pterosaurKeelProfile: [number, number][] = [
  [-0.95, -0.1],
  [-0.55, -0.48],
  [0.05, -0.46],
  [0.45, -0.12],
]

export const pterosaurEye = { x: 0.125, y: 0.08, z: -1.82 }
export const pterosaurBeakTip = { x: 0, y: -0.01, z: -2.9 }
export const pterosaurCrestTip = { x: 0, y: 1.12, z: -1.25 }

export type PterosaurPoint = {
  localX: number
  localY: number
  localZ: number
}

export type PterosaurTargetPart = PterosaurPoint & {
  radius: number
}

/**
 * Overlapping spheres approximate the rendered beak, head, crest, neck,
 * keeled torso, short tail and both flapping wings.
 */
export const pterosaurTargetParts: PterosaurTargetPart[] = [
  { localX: 0, localY: 0, localZ: -2.6, radius: 0.45 },
  { localX: 0, localY: 0, localZ: -2.15, radius: 0.45 },
  { localX: 0, localY: 0.05, localZ: -1.8, radius: 0.48 },
  { localX: 0, localY: 0.1, localZ: -1.45, radius: 0.45 },
  { localX: 0, localY: 0.55, localZ: -1.55, radius: 0.5 },
  { localX: 0, localY: 0.85, localZ: -1.2, radius: 0.55 },
  { localX: 0, localY: 0.55, localZ: -0.85, radius: 0.5 },
  { localX: 0, localY: 0, localZ: -1.05, radius: 0.38 },
  { localX: 0, localY: 0, localZ: -0.55, radius: 0.52 },
  { localX: 0, localY: 0, localZ: 0.0, radius: 0.48 },
  { localX: 0, localY: 0, localZ: 0.55, radius: 0.36 },
  { localX: 0, localY: 0, localZ: 1.15, radius: 0.3 },
  { localX: 0, localY: 0, localZ: 1.8, radius: 0.25 },
  { localX: 0, localY: 0, localZ: 2.2, radius: 0.25 },
  { localX: -0.45, localY: 0.12, localZ: -1.0, radius: 0.75 },
  { localX: 0.45, localY: 0.12, localZ: -1.0, radius: 0.75 },
  { localX: -0.55, localY: 0.12, localZ: 0.15, radius: 0.65 },
  { localX: 0.55, localY: 0.12, localZ: 0.15, radius: 0.65 },
  { localX: -1.2, localY: 0.12, localZ: -0.55, radius: 0.95 },
  { localX: 1.2, localY: 0.12, localZ: -0.55, radius: 0.95 },
  { localX: -2.5, localY: 0.12, localZ: -0.65, radius: 1.15 },
  { localX: 2.5, localY: 0.12, localZ: -0.65, radius: 1.15 },
  { localX: -4.0, localY: 0.12, localZ: -0.5, radius: 1.1 },
  { localX: 4.0, localY: 0.12, localZ: -0.5, radius: 1.1 },
  { localX: -5.25, localY: 0.12, localZ: -0.35, radius: 1.3 },
  { localX: 5.25, localY: 0.12, localZ: -0.35, radius: 1.3 },
]

/** Prominent rendered points that must remain viable gun targets. */
export const pterosaurVisibleSamples: (PterosaurPoint & { name: string })[] = [
  { name: 'beak tip', localX: pterosaurBeakTip.x, localY: pterosaurBeakTip.y, localZ: pterosaurBeakTip.z },
  { name: 'eye', localX: pterosaurEye.x, localY: pterosaurEye.y, localZ: pterosaurEye.z },
  { name: 'crest tip', localX: pterosaurCrestTip.x, localY: pterosaurCrestTip.y, localZ: pterosaurCrestTip.z },
  { name: 'crest back', localX: 0, localY: 0.92, localZ: -0.75 },
  { name: 'tail tip', localX: 0, localY: 0, localZ: 2.25 },
  { name: 'left wing root leading', localX: -0.22, localY: 0.12, localZ: -1.3 },
  { name: 'left wing wrist', localX: -2.07, localY: 0.12, localZ: -1.51 },
  { name: 'left wing mid leading', localX: -3.17, localY: 0.12, localZ: -1.31 },
  { name: 'left wing tip', localX: -5.42, localY: 0.12, localZ: -0.35 },
  { name: 'right wing tip', localX: 5.42, localY: 0.12, localZ: -0.35 },
  { name: 'right wing outer leading', localX: 4.32, localY: 0.12, localZ: -0.91 },
  { name: 'right wing trailing', localX: 3.87, localY: 0.12, localZ: -0.11 },
  { name: 'right wing root trailing', localX: 0.77, localY: 0.12, localZ: 0.41 },
  { name: 'left wing trailing', localX: -5.02, localY: 0.12, localZ: -0.09 },
  // The outer wing spheres stay large enough to contain the tips through a
  // full flap, so these flapped samples must remain covered as well.
  { name: 'right wing tip raised', localX: 5.32, localY: 1.14, localZ: -0.35 },
  { name: 'right wing tip lowered', localX: 5.35, localY: -0.61, localZ: -0.35 },
]
