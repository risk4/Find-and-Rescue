/**
 * Pure geometry helpers for the land vehicles. They know nothing about three.js
 * so they can be unit tested on their own; vehicle-parts.ts wraps the numbers
 * into meshes.
 */

export interface LoftSection {
  /** Position along the vehicle in metres (negative is the front). */
  z: number
  /** Lowest and highest points of the cross-section. */
  yb: number
  yt: number
  /** Half width at the bottom and at the top, which allows tumblehome and tapering. */
  wb: number
  wt: number
  /** Superellipse exponent: 2 is an ellipse, higher is squarer. Defaults to 4. */
  n?: number
  /** Sideways shift of the section centre. */
  cx?: number
}

export interface LoftData {
  positions: Float32Array
  indices: Uint32Array
  ring: number
  sections: number
}

/**
 * Skins a smooth solid through cross-sections along the z axis. Each section is
 * a superellipse whose width interpolates between its bottom and top, so a
 * sequence of sections gives curved fenders, sloped glacis plates and rounded
 * roofs instead of the stacked boxes of a blocky model. The ends are closed
 * with flat caps.
 */
export function loftData(sections: readonly LoftSection[], ring = 20): LoftData {
  const count = sections.length
  if (count < 2) throw new Error('A loft needs at least two sections')
  if (ring < 6) throw new Error('A loft ring needs at least six points')
  const vertices = ring * count + 2 * (ring + 1)
  const positions = new Float32Array(vertices * 3)
  const indices: number[] = []

  const ringPoint = (section: LoftSection, k: number, out: number[]) => {
    const exponent = 2 / (section.n ?? 4)
    const angle = (k / ring) * Math.PI * 2
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const u = Math.sign(c) * Math.abs(c) ** exponent
    const v = Math.sign(s) * Math.abs(s) ** exponent
    const half = (section.yt - section.yb) / 2
    const width = section.wb + (section.wt - section.wb) * ((v + 1) / 2)
    out[0] = (section.cx ?? 0) + u * width
    out[1] = (section.yb + section.yt) / 2 + v * half
    out[2] = section.z
  }

  const point = [0, 0, 0]
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < ring; k++) {
      ringPoint(sections[i], k, point)
      positions.set(point, (i * ring + k) * 3)
    }
  }
  for (let i = 0; i < count - 1; i++) {
    for (let k = 0; k < ring; k++) {
      const next = (k + 1) % ring
      const a = i * ring + k
      const b = i * ring + next
      const c = (i + 1) * ring + k
      const d = (i + 1) * ring + next
      indices.push(a, b, c, b, d, c)
    }
  }

  // End caps get their own vertices so they shade flat against the curved sides.
  const cap = (section: LoftSection, base: number, facing: 1 | -1) => {
    for (let k = 0; k < ring; k++) {
      ringPoint(section, k, point)
      positions.set(point, (base + k) * 3)
    }
    const centre = base + ring
    positions.set([section.cx ?? 0, (section.yb + section.yt) / 2, section.z], centre * 3)
    for (let k = 0; k < ring; k++) {
      const next = base + ((k + 1) % ring)
      if (facing > 0) indices.push(centre, base + k, next)
      else indices.push(centre, next, base + k)
    }
  }
  cap(sections[0], ring * count, -1)
  cap(sections[count - 1], ring * count + ring + 1, 1)

  return { positions, indices: Uint32Array.from(indices), ring, sections: count }
}

/** Signed enclosed volume of an indexed triangle mesh; positive when faces point outwards. */
export function meshVolume(positions: ArrayLike<number>, indices: ArrayLike<number>) {
  let volume = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3
    const b = indices[i + 1] * 3
    const c = indices[i + 2] * 3
    const ax = positions[a]
    const ay = positions[a + 1]
    const az = positions[a + 2]
    const bx = positions[b]
    const by = positions[b + 1]
    const bz = positions[b + 2]
    const cx = positions[c]
    const cy = positions[c + 1]
    const cz = positions[c + 2]
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
  }
  return volume
}

export interface TrackPoint {
  z: number
  y: number
  /** Direction of travel in the (z, y) plane, in radians from +z towards +y. */
  angle: number
}

export interface TrackPath {
  /** Total length of the loop in metres. */
  total: number
  /** Centre-line radius of the end arcs. */
  radius: number
  /** Writes the point at arc length s (wrapping) into out. */
  at(s: number, out: TrackPoint): TrackPoint
}

/**
 * Closed loop followed by the track plates: a flat run on the ground, an arc
 * round the drive sprocket at the rear, a run along the top and an arc round
 * the idler at the front. Travelling along it the ground run moves towards +z,
 * which is how the track slides backwards under a vehicle driving forwards.
 */
export function makeTrackPath(length: number, endRadius: number, bottom: number, thickness: number): TrackPath {
  const radius = endRadius + thickness / 2
  const half = length / 2 - endRadius
  const centreY = bottom + thickness / 2 + radius
  const straight = 2 * half
  const arc = Math.PI * radius
  const total = 2 * straight + 2 * arc
  return {
    total,
    radius,
    at(s, out) {
      let p = ((s % total) + total) % total
      if (p < straight) {
        out.z = -half + p
        out.y = centreY - radius
        out.angle = 0
        return out
      }
      p -= straight
      if (p < arc) {
        const a = -Math.PI / 2 + p / radius
        out.z = half + radius * Math.cos(a)
        out.y = centreY + radius * Math.sin(a)
        out.angle = a + Math.PI / 2
        return out
      }
      p -= arc
      if (p < straight) {
        out.z = half - p
        out.y = centreY + radius
        out.angle = Math.PI
        return out
      }
      p -= straight
      const a = Math.PI / 2 + p / radius
      out.z = -half + radius * Math.cos(a)
      out.y = centreY + radius * Math.sin(a)
      out.angle = a + Math.PI / 2
      return out
    },
  }
}

/** Height of a wheel-arch cut-out at z: the arch circle where it exists, otherwise the base edge. */
export function archedEdge(z: number, base: number, arches: ReadonlyArray<{ z: number; y: number; r: number }>) {
  let edge = base
  for (const arch of arches) {
    const dz = z - arch.z
    if (Math.abs(dz) < arch.r) edge = Math.max(edge, arch.y + Math.sqrt(arch.r * arch.r - dz * dz))
  }
  return edge
}
