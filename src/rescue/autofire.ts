import {
  TRACER_GRAVITY,
  type ThreatKind,
  type TracerTarget,
} from '../simulation/guns.ts'
import type { Shark } from './sharks.ts'

// Where a mounted gun can point, relative to the craft's heading.
export const ARC = { azimuth: 2.1, depressed: -1.2, raised: 0.35 }

// Sea craft have no rotating turret mesh, but their automatic weapon station
// still engages threats from every bearing, including steep dives from above
// and targets below a hovering helicopter.
export const SEA_ARC = { azimuth: Math.PI, depressed: -1.45, raised: 1.25 }

export interface Mount {
  /** Muzzle position in the world. */
  x: number
  y: number
  z: number
  /** Craft heading; zero faces -Z and positive turns to starboard. */
  heading: number
  /** Muzzle velocity and tracer travel limit, metres per second and metres. */
  speed: number
  range: number
  /** Velocity of the shooter; rounds inherit it, so the lead is solved relative to it. */
  vx?: number
  vy?: number
  vz?: number
  /** Quadratic drag constant in 1/m of the round. */
  drag?: number
  /** Traverse and elevation limits relative to the heading; defaults to the fixed deck mount. */
  arc?: { azimuth: number; depressed: number; raised: number }
}

export interface Solution {
  kind?: ThreatKind
  id: number
  /** Unit vector in world space that sends a round onto the lead point. */
  dir: [number, number, number]
  distance: number
  /** Current world position of the target body, for slewing a turret ring at the target itself. */
  targetX: number
  targetZ: number
}

export interface Aim {
  /** A threatening shark, pterosaur or Spinosaurus that can be hit now. */
  fire: Solution | null
  /** A threatening target exists but is outside the arc or range. */
  blocked: boolean
}

/** Shared shape understood by auto-fire for every kind of threat. */
export interface AimEntity {
  kind?: ThreatKind
  id: number
  state: string
  x: number
  z: number
  /** Absolute world height; omitted for surface swimmers. */
  y?: number
  /** Craft heading; zero faces -Z and positive turns to starboard. */
  heading: number
  speed: number
  /** Complete actual velocity when the simulation exposes it. */
  vx?: number
  vy?: number
  vz?: number
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Sharks winding up or lunging, pterosaurs diving or striking, charging Spinosaurus. */
export const isThreat = (threat: { state: string }) =>
  threat.state === 'windup' ||
  threat.state === 'lunge' ||
  threat.state === 'dive' ||
  threat.state === 'strike' ||
  threat.state === 'charge' ||
  threat.state === 'attack' ||
  threat.state === 'chase'

type Part<T, K extends keyof T> = { [P in K]: T[P] }

type SharkMotion = Part<Shark, 'state' | 'heading' | 'speed' | 'id'>

// Mirrors the speeds the shark simulation steers with in each state.
export function sharkVelocity(shark: SharkMotion): [number, number] {
  const speed =
    shark.state === 'lunge' ? 13 + shark.id * 0.35 : shark.state === 'windup' ? shark.speed + 0.8 : 0
  return [Math.sin(shark.heading) * speed, -Math.cos(shark.heading) * speed]
}

/** Infer the manager for lightweight test entities that omit an explicit kind. */
export function threatKind(threat: Pick<AimEntity, 'kind' | 'state'>): ThreatKind {
  if (threat.kind) return threat.kind
  if (
    threat.state === 'roam' ||
    threat.state === 'dive' ||
    threat.state === 'strike' ||
    threat.state === 'falling'
  )
    return 'pterosaur'
  if (threat.state === 'swim' || threat.state === 'charge') return 'spinosaurus'
  return 'shark'
}

/** Complete 3D target velocity used for the ballistic lead solution. */
export function threatVelocity(threat: AimEntity): [number, number, number] {
  const kind = threatKind(threat)
  if (kind === 'pterosaur') {
    const fallbackX = Math.sin(threat.heading) * threat.speed
    const fallbackZ = -Math.cos(threat.heading) * threat.speed
    return [threat.vx ?? fallbackX, threat.vy ?? 0, threat.vz ?? fallbackZ]
  }
  if (kind === 'spinosaurus' || kind === 'eel') {
    const fallbackX = Math.sin(threat.heading) * threat.speed
    const fallbackZ = -Math.cos(threat.heading) * threat.speed
    return [threat.vx ?? fallbackX, 0, threat.vz ?? fallbackZ]
  }
  if (
    kind === 'wolf' ||
    kind === 'bear' ||
    kind === 'tiger' ||
    kind === 'zombie' ||
    kind === 'giant' ||
    kind === 'monster' ||
    kind === 'reaper' ||
    kind === 'rhamph' ||
    kind === 't90' ||
    kind === 'merkava'
  ) {
    const fallbackX = Math.sin(threat.heading) * threat.speed
    const fallbackZ = -Math.cos(threat.heading) * threat.speed
    return [threat.vx ?? fallbackX, threat.vy ?? 0, threat.vz ?? fallbackZ]
  }
  const [vx, vz] = sharkVelocity(threat as SharkMotion)
  return [vx, 0, vz]
}

// Solve the low-angle ballistic arc onto a target moving at constant velocity,
// iterating the flight time so the round arrives where the target will be.
export function lead(
  mount: Mount,
  px: number,
  py: number,
  pz: number,
  vx: number,
  vz: number,
  vy = 0,
): { dir: [number, number, number]; distance: number } | null {
  const g = TRACER_GRAVITY
  const drag = mount.drag ?? 0
  let t = 0
  let theta = 0
  let flat = 0
  let azimuth = 0
  let v = mount.speed
  for (let i = 0; i < 5; i++) {
    const tx = px + vx * t
    const ty = py + vy * t
    const tz = pz + vz * t
    const dx = tx - mount.x
    const dz = tz - mount.z
    flat = Math.hypot(dx, dz)
    const h = ty - mount.y
    if (flat < 0.5) {
      // Nearly straight overhead (or below): no low-angle arc exists, so aim
      // directly at the target. At these metres of range the flight is so short
      // that gravity barely bends the round, and a hovering flyer above the
      // turret stays engageable instead of reading as "no solution".
      const distance = Math.hypot(flat, h)
      if (distance < 0.05 || distance > mount.range * 0.95) return null
      if (flat < 1e-6) return { dir: [0, h >= 0 ? 1 : -1, 0], distance }
      return { dir: [dx / distance, h / distance, dz / distance], distance }
    }
    // Air drag lowers the average speed over the flight; use that speed for the arc.
    const path = flat / Math.cos(theta)
    v = drag > 0 ? (drag * path * mount.speed) / (Math.exp(drag * path) - 1) : mount.speed
    const disc = v ** 4 - g * (g * flat * flat + 2 * h * v * v)
    if (disc < 0) return null
    theta = Math.atan((v * v - Math.sqrt(disc)) / (g * flat))
    azimuth = Math.atan2(dx, -dz)
    t = flat / (v * Math.cos(theta))
  }
  const distance = t * v
  if (distance > mount.range * 0.95) return null
  const c = Math.cos(theta)
  return { dir: [Math.sin(azimuth) * c, Math.sin(theta), -Math.cos(azimuth) * c], distance }
}

function urgency(state: string) {
  if (state === 'lunge' || state === 'strike') return 3
  if (state === 'windup' || state === 'charge' || state === 'attack') return 2
  if (state === 'dive') return 1
  return 0
}

// Choose the most urgent threatening target the gun can reach. Immediate
// attacks rank above wind-ups, then nearest first. Works for every threat
// class and keeps volumes of different managers separate even when ids match.
export function pickTarget(
  mount: Mount,
  threats: readonly AimEntity[],
  targets: readonly TracerTarget[],
): Aim {
  const candidates = threats
    .filter(isThreat)
    .map((threat) => {
      const kind = threatKind(threat)
      // Aim at the biggest body part of the threat that is still a target.
      let body: TracerTarget | null = null
      for (const part of targets) {
        if (part.id !== threat.id) continue
        if ((part.kind ?? 'shark') !== kind) continue
        if (!body || part.radius > body.radius) body = part
      }
      return { threat, kind, body }
    })
    .filter(
      (candidate): candidate is { threat: AimEntity; kind: ThreatKind; body: TracerTarget } =>
        candidate.body !== null,
    )
    .sort((a, b) => {
      const rank = urgency(b.threat.state) - urgency(a.threat.state)
      if (rank) return rank
      return (
        Math.hypot(a.body.x - mount.x, a.body.y - mount.y, a.body.z - mount.z) -
        Math.hypot(b.body.x - mount.x, b.body.y - mount.y, b.body.z - mount.z)
      )
    })
  if (candidates.length === 0) return { fire: null, blocked: false }
  for (const { threat, kind, body } of candidates) {
    const [vx, vy, vz] = threatVelocity(threat)
    // Rounds carry the shooter's velocity, so aim at the target's motion relative to it.
    const solution = lead(
      mount,
      body.x,
      body.y,
      body.z,
      vx - (mount.vx ?? 0),
      vz - (mount.vz ?? 0),
      vy - (mount.vy ?? 0),
    )
    if (!solution) continue
    const [dx, dy, dz] = solution.dir
    const azimuth = wrap(Math.atan2(dx, -dz) - mount.heading)
    const elevation = Math.asin(dy)
    const arc = mount.arc ?? ARC
    if (
      Math.abs(azimuth) <= arc.azimuth &&
      elevation >= arc.depressed &&
      elevation <= arc.raised
    ) {
      return {
        fire: {
          kind,
          id: threat.id,
          dir: solution.dir,
          distance: solution.distance,
          targetX: threat.x,
          targetZ: threat.z,
        },
        blocked: false,
      }
    }
  }
  return { fire: null, blocked: true }
}
