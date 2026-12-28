// Shared procedural giant-eel dimensions. The renderer, the ballistic target
// volumes and the visible-sample checks all read these profiles, so a shot at
// the rendered silhouette always has a corresponding hit sphere.

export type EelStyle = 'monster' | 'realistic'

export type EelSection = { z: number; y: number; width: number; height: number }

/** How far the rendered eel root sits below the animated water surface. */
export const EEL_BODY_LIFT = -0.12
/** Target volumes use a slightly higher origin, matching the older hit boxes. */
export const EEL_TARGET_LIFT = -0.05

// Local origin is just behind the skull, forward is -Z. A giant moray is a
// stout, muscular serpent; the leviathan is narrower but taller and sharper.
const sections: EelSection[] = [
  { z: -2.4, y: 0.2, width: 0.035, height: 0.04 },
  { z: -2.0, y: 0.2, width: 0.16, height: 0.14 },
  { z: -1.55, y: 0.18, width: 0.32, height: 0.26 },
  { z: -1.15, y: 0.14, width: 0.45, height: 0.36 },
  { z: -0.75, y: 0.09, width: 0.53, height: 0.43 },
  { z: -0.3, y: 0.06, width: 0.57, height: 0.48 },
  { z: 0.5, y: 0.05, width: 0.62, height: 0.52 },
  { z: 1.5, y: 0.03, width: 0.66, height: 0.55 },
  { z: 2.8, y: 0.02, width: 0.69, height: 0.56 },
  { z: 4.2, y: 0, width: 0.63, height: 0.51 },
  { z: 5.8, y: 0, width: 0.55, height: 0.45 },
  { z: 7.4, y: 0, width: 0.46, height: 0.38 },
  { z: 9.0, y: 0, width: 0.36, height: 0.3 },
  { z: 10.6, y: 0, width: 0.26, height: 0.22 },
  { z: 12.0, y: 0, width: 0.16, height: 0.14 },
  { z: 13.2, y: 0, width: 0.08, height: 0.07 },
  { z: 13.9, y: 0, width: 0.02, height: 0.02 },
]

export function eelBodySections(style: EelStyle): EelSection[] {
  // The realistic moray reads broad and muscular, while the fictional
  // leviathan is a laterally compressed predator with a taller back.
  const widthScale = style === 'realistic' ? 1.08 : 0.95
  const heightScale = style === 'realistic' ? 0.92 : 1.08
  return sections.map((section) => ({
    ...section,
    width: section.width * widthScale,
    height: section.height * heightScale,
  }))
}

/** Linearly interpolated body section at an arbitrary local z. */
export function eelSectionAt(style: EelStyle, z: number): EelSection {
  const profile = eelBodySections(style)
  if (z <= profile[0].z) return profile[0]
  const last = profile[profile.length - 1]
  if (z >= last.z) return last
  for (let i = 1; i < profile.length; i++) {
    const next = profile[i]
    if (z <= next.z) {
      const previous = profile[i - 1]
      const amount = (z - previous.z) / (next.z - previous.z)
      return {
        z,
        y: previous.y + (next.y - previous.y) * amount,
        width: previous.width + (next.width - previous.width) * amount,
        height: previous.height + (next.height - previous.height) * amount,
      }
    }
  }
  return last
}

/** Height of the back at a local z, used to root the dorsal fin in the body. */
export function eelBackTop(style: EelStyle, z: number) {
  const section = eelSectionAt(style, z)
  return section.y + section.height
}

export type EelDorsalSample = { z: number; rise: number }

/**
 * Upper edge of the dorsal fin, as (z, rise above the back). The realistic
 * moray carries one low continuous ribbon; the leviathan grows a jagged sail.
 */
export function eelDorsalProfile(style: EelStyle): EelDorsalSample[] {
  if (style === 'realistic') {
    return [
      { z: -0.55, rise: 0.1 },
      { z: 0.15, rise: 0.3 },
      { z: 1.0, rise: 0.4 },
      { z: 2.1, rise: 0.46 },
      { z: 3.4, rise: 0.44 },
      { z: 4.8, rise: 0.38 },
      { z: 6.4, rise: 0.3 },
      { z: 8.0, rise: 0.22 },
      { z: 9.7, rise: 0.15 },
      { z: 11.3, rise: 0.09 },
      { z: 12.9, rise: 0.04 },
    ]
  }
  return [
    { z: -0.7, rise: 0.18 },
    { z: 0.1, rise: 0.55 },
    { z: 0.9, rise: 1.0 },
    { z: 1.7, rise: 1.25 },
    { z: 2.6, rise: 0.85 },
    { z: 3.5, rise: 1.35 },
    { z: 4.4, rise: 0.95 },
    { z: 5.3, rise: 1.45 },
    { z: 6.2, rise: 0.9 },
    { z: 7.2, rise: 1.25 },
    { z: 8.1, rise: 0.7 },
    { z: 9.1, rise: 1.0 },
    { z: 10.0, rise: 0.55 },
    { z: 11.0, rise: 0.75 },
    { z: 12.0, rise: 0.35 },
    { z: 13.0, rise: 0.45 },
  ]
}

/**
 * Pectoral fin planform in (z, x), relative to the shoulder. The moray has a
 * broad paddle; the leviathan a longer, narrower blade.
 */
export function eelPectoralProfile(style: EelStyle): [number, number][] {
  return style === 'realistic'
    ? [
        [-0.35, 0.22],
        [0.05, 0.95],
        [0.65, 1.15],
        [1.15, 0.75],
        [1.3, 0.25],
      ]
    : [
        [-0.4, 0.25],
        [0.0, 1.15],
        [0.7, 1.45],
        [1.45, 0.8],
        [1.6, 0.25],
      ]
}

export const eelPectoralPivot = { x: 0.36, y: 0.04, z: -0.5 }

/** Vertical tail-fin outline in (z, y), drawn in the body's local frame. */
export function eelTailProfile(style: EelStyle): [number, number][] {
  return style === 'realistic'
    ? [
        [12.8, 0.02],
        [13.4, 0.42],
        [14.2, 0.1],
        [13.5, -0.38],
        [12.9, -0.05],
      ]
    : [
        [12.7, 0.02],
        [13.3, 0.75],
        [14.5, 0.1],
        [13.6, -0.65],
        [12.8, -0.05],
      ]
}

export const eelEye = { x: 0.34, y: 0.35, z: -1.55 }
export const eelSnoutTip = { x: 0, y: 0.2, z: -2.4 }
export const eelJawPivot = { x: 0, y: -0.18, z: -0.8 }
export const eelJawTip = { x: 0, y: -0.18, z: -2.05 }

export type EelPoint = {
  localX: number
  localY: number
  localZ: number
}

export type EelTargetPart = EelPoint & {
  radius: number
}

/**
 * Overlapping spheres approximate the rendered head, jaws, dorsal fin,
 * pectoral fins, trunk and tail blade. The centres deliberately sit between
 * the two style profiles so the same list serves moray and leviathan.
 */
export const eelTargetParts: EelTargetPart[] = [
  { localX: 0, localY: 0.2, localZ: -2.15, radius: 0.44 },
  { localX: 0, localY: 0.19, localZ: -1.45, radius: 0.6 },
  { localX: 0, localY: -0.13, localZ: -1.75, radius: 0.52 },
  { localX: 0, localY: 0.08, localZ: -0.65, radius: 0.72 },
  { localX: 0, localY: 0.05, localZ: 0.5, radius: 0.78 },
  { localX: 0, localY: 0.03, localZ: 1.5, radius: 0.8 },
  { localX: 0, localY: 0.02, localZ: 2.8, radius: 0.84 },
  { localX: 0, localY: 0, localZ: 4.2, radius: 0.78 },
  { localX: 0, localY: 0, localZ: 5.8, radius: 0.68 },
  { localX: 0, localY: 0, localZ: 7.4, radius: 0.58 },
  { localX: 0, localY: 0, localZ: 9.0, radius: 0.48 },
  { localX: 0, localY: 0, localZ: 10.6, radius: 0.38 },
  { localX: 0, localY: 0, localZ: 12.0, radius: 0.28 },
  { localX: 0, localY: 0, localZ: 13.2, radius: 0.24 },
  { localX: 0, localY: 0, localZ: 14.2, radius: 0.36 },
  { localX: 0, localY: 1.2, localZ: 2.6, radius: 1.1 },
  { localX: 0, localY: 1.25, localZ: 5.2, radius: 1.0 },
  { localX: -1.2, localY: 0.05, localZ: 0.65, radius: 0.75 },
  { localX: 1.2, localY: 0.05, localZ: 0.65, radius: 0.75 },
]

/**
 * Prominent rendered points that must stay inside a target volume. The peak
 * samples are derived from the style profiles, so both silhouettes are checked.
 */
export function eelVisibleSamples(style: EelStyle): (EelPoint & { name: string })[] {
  const dorsal = eelDorsalProfile(style).reduce((best, sample) =>
    sample.rise > best.rise ? sample : best,
  )
  const pectoral = eelPectoralProfile(style).reduce((best, sample) =>
    sample[1] > best[1] ? sample : best,
  )
  const tail = eelTailProfile(style).reduce((best, sample) =>
    sample[0] > best[0] ? sample : best,
  )
  return [
    { name: 'snout tip', localX: eelSnoutTip.x, localY: eelSnoutTip.y, localZ: eelSnoutTip.z },
    { name: 'eye', localX: eelEye.x, localY: eelEye.y, localZ: eelEye.z },
    { name: 'jaw tip', localX: eelJawTip.x, localY: eelJawTip.y, localZ: eelJawTip.z },
    { name: 'dorsal peak', localX: 0, localY: eelBackTop(style, dorsal.z) + dorsal.rise, localZ: dorsal.z },
    { name: 'dorsal ridge', localX: 0, localY: eelBackTop(style, -0.2), localZ: -0.2 },
    { name: 'pectoral tip', localX: pectoral[1], localY: eelPectoralPivot.y, localZ: pectoral[0] },
    { name: 'flank', localX: 0.68, localY: 0.02, localZ: 2.8 },
    { name: 'tail tip', localX: 0, localY: tail[1], localZ: tail[0] },
  ]
}
