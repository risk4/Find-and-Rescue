// Shared procedural shark dimensions. The renderer and the simulation use the
// same profiles so every prominent visible part has a corresponding target.

export type SharkSection = { z: number; width: number; height: number }

export const sharkSections: SharkSection[] = [
  { z: -1.55, width: 0.025, height: 0.04 },
  { z: -1.36, width: 0.13, height: 0.13 },
  { z: -1.03, width: 0.25, height: 0.24 },
  { z: -0.56, width: 0.38, height: 0.34 },
  { z: 0, width: 0.48, height: 0.43 },
  { z: 0.55, width: 0.39, height: 0.35 },
  { z: 1, width: 0.22, height: 0.21 },
  { z: 1.3, width: 0.085, height: 0.1 },
]

/** Height of the dorsal-fin tip in the shark's local body frame. */
export const SHARK_DORSAL_TIP = 0.96

// (z, y) profiles for the dorsal, pectoral and caudal fins.
export const sharkDorsalProfile: [number, number][] = [
  [0.34, 0.22],
  [-0.06, SHARK_DORSAL_TIP],
  [-0.56, 0.2],
]

export const sharkPectoralProfile: [number, number][] = [
  [-0.56, 0.31],
  [0.12, 1.08],
  [0.34, 0.27],
]

export const sharkTailUpperProfile: [number, number][] = [
  [0.08, 0.02],
  [0.58, 0.94],
  [0.42, 0.06],
]

export const sharkTailLowerProfile: [number, number][] = [
  [0.08, -0.02],
  [0.42, -0.7],
  [0.42, -0.06],
]

export const sharkEye = { x: 0.205, y: 0.115, z: -1.08 }
export const sharkMouth = { x: 0.2, y: -0.13, z: -1.25 }

export type SharkPoint = {
  localX: number
  localY: number
  localZ: number
}

export type SharkTargetPart = SharkPoint & {
  radius: number
}

/**
 * Overlapping spheres approximate the rendered body, head, dorsal fin, caudal
 * fin and both pectoral fins. Local X support is needed for the side fins.
 */
export const sharkTargetParts: SharkTargetPart[] = [
  { localX: 0, localY: -0.02, localZ: -1.43, radius: 0.2 },
  { localX: 0, localY: 0, localZ: -1.08, radius: 0.44 },
  { localX: 0, localY: -0.02, localZ: -0.62, radius: 0.5 },
  { localX: 0, localY: -0.04, localZ: -0.12, radius: 0.62 },
  { localX: 0, localY: 0.58, localZ: -0.08, radius: 0.44 },
  { localX: 0, localY: 0, localZ: 0.96, radius: 0.64 },
  { localX: 0, localY: 0.55, localZ: 1.38, radius: 0.62 },
  { localX: 0, localY: -0.34, localZ: 1.3, radius: 0.5 },
  { localX: -0.7, localY: 0, localZ: -0.08, radius: 0.46 },
  { localX: 0.7, localY: 0, localZ: -0.08, radius: 0.46 },
]

/** Prominent rendered points that must remain viable gun targets. */
export const sharkVisibleSamples: (SharkPoint & { name: string })[] = [
  { name: 'snout', localX: 0, localY: 0, localZ: -1.55 },
  { name: 'eye', localX: sharkEye.x, localY: sharkEye.y, localZ: sharkEye.z },
  { name: 'mouth', localX: sharkMouth.x, localY: sharkMouth.y, localZ: sharkMouth.z },
  { name: 'dorsal tip', localX: 0, localY: SHARK_DORSAL_TIP, localZ: -0.06 },
  { name: 'pectoral tip', localX: 1.08, localY: 0, localZ: 0.12 },
  { name: 'caudal tip', localX: 0, localY: 0.94, localZ: 1.63 },
  { name: 'caudal tip raised', localX: 0, localY: 0.7671, localZ: 1.8447 },
  { name: 'caudal tip lowered', localX: 0, localY: 1.0544, localZ: 1.3792 },
  { name: 'lower caudal tip', localX: 0, localY: -0.7, localZ: 1.47 },
  { name: 'lower caudal raised', localX: 0, localY: -0.782, localZ: 1.2837 },
  { name: 'lower caudal lowered', localX: 0, localY: -0.5744, localZ: 1.6301 },
]
