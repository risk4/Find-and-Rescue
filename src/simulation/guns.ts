import { Vector3, type Quaternion } from 'three'
import { randomStream, TAU } from './math.ts'
import type { GunSpec } from './models.ts'
import type { Sea } from '../ocean/spectrum.ts'

/** Minimal carrier surface needed by the shared gun simulation. */
export interface GunCarrier {
  readonly attitude: Quaternion
  readonly velocity?: Vector3
  readonly course?: Vector3
  local(out: Vector3, x: number, y: number, z: number): Vector3
}

export interface Tracer {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  life: number
  width: number
  /** Ballistic damage used by hard targets. Light rounds score one point. */
  damage?: number
  /** Quadratic air drag constant in 1/m. */
  drag?: number
  /** Water ricochet can happen only once. */
  ricochets?: number
  /** Seeded at firing time so skip behavior stays deterministic. */
  ricochetRoll?: number
  /** Set on a surface skip to attenuate the next streak. */
  dim?: number
}

export interface SpentCasing {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  life: number
  length: number
  radius: number
  spinX: number
  spinY: number
  spinZ: number
  phaseX: number
  phaseY: number
  phaseZ: number
}

/** Anything solid that can stop a round: reports where along a segment it is struck, or -1. */
export interface TracerSolids {
  strike(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    ground: (x: number, z: number) => number,
  ): number
}

export const TRACER_GRAVITY = 9.81
export const CASING_GRAVITY = 9.81
export const CASING_LIFE = 2.8
export const MAX_CASINGS = 96

// A single belt-feed gun. It owns cadence and muzzle state; the caller owns the
// projectile pool so rounds stay in flight if the player swaps craft.
export class Gun {
  readonly spec: GunSpec
  cooldown = 0
  shots = 0
  readonly muzzle = new Vector3()
  readonly shotDirection = new Vector3(0, 0, -1)
  /** Extra cone half-angle in radians from vehicle motion, set by the caller each frame. */
  extraSpread = 0
  private readonly rand: () => number
  private readonly casingRand: () => number
  private readonly casingPort = new Vector3()
  private readonly perp = new Vector3()
  private readonly perp2 = new Vector3()
  private readonly casingVelocity = new Vector3()

  constructor(spec: GunSpec, seed = 0x51ed270b) {
    this.spec = spec
    this.rand = randomStream(seed)
    this.casingRand = randomStream(seed ^ 0x9e3779b9)
  }

  /** Advance the trigger. Returns the number of rounds fired this tick. */
  update(
    dt: number,
    craft: GunCarrier,
    trigger: boolean,
    out: Tracer[],
    casings?: SpentCasing[],
    // World-space unit vector. When given, rounds go there instead of down the
    // barrel's fixed bore, which is how the automatic mode tracks a threat.
    aim?: ArrayLike<number>,
  ) {
    if (!(dt > 0) || !trigger) {
      this.cooldown = 0
      return 0
    }
    const interval = 60 / this.spec.rpm
    this.cooldown -= dt
    let fired = 0
    while (this.cooldown <= 0 && fired < 8) {
      this.spawn(craft, out, casings, aim)
      this.cooldown += interval
      fired++
    }
    if (this.cooldown < 0) this.cooldown = 0
    this.shots += fired
    return fired
  }

  private spawn(craft: GunCarrier, out: Tracer[], casings?: SpentCasing[], aim?: ArrayLike<number>) {
    const spec = this.spec
    craft.local(this.muzzle, spec.muzzle[0], spec.muzzle[1], spec.muzzle[2])
    const angle = this.rand() * TAU
    const radius = Math.sqrt(this.rand()) * (spec.spread + this.extraSpread)
    const [dx, dy, dz] = spec.direction
    if (aim) {
      // Scatter inside the cone around the commanded direction.
      this.shotDirection.set(aim[0], aim[1], aim[2]).normalize()
      this.perp.set(0, 1, 0)
      if (Math.abs(this.shotDirection.y) > 0.95) this.perp.set(1, 0, 0)
      this.perp.cross(this.shotDirection).normalize()
      this.perp2.copy(this.shotDirection).cross(this.perp)
      this.shotDirection
        .addScaledVector(this.perp, Math.cos(angle) * radius)
        .addScaledVector(this.perp2, Math.sin(angle) * radius)
        .normalize()
    } else {
      this.shotDirection
        .set(dx + Math.cos(angle) * radius, dy + Math.sin(angle) * radius, dz)
        .normalize()
        .applyQuaternion(craft.attitude)
    }
    const speed = spec.speed
    // A round keeps the momentum of the vehicle that fired it.
    const carried = spec.inherit && craft.velocity ? craft.velocity : null
    const drag = spec.drag ?? 0
    out.push({
      x: this.muzzle.x,
      y: this.muzzle.y,
      z: this.muzzle.z,
      vx: this.shotDirection.x * speed + (carried?.x ?? 0),
      vy: this.shotDirection.y * speed + (carried?.y ?? 0),
      vz: this.shotDirection.z * speed + (carried?.z ?? 0),
      age: 0,
      // With drag the round slows, so covering the range takes longer than range / speed.
      life: drag > 0 ? (Math.exp(drag * spec.range) - 1) / (drag * speed) : spec.range / speed,
      drag: drag > 0 ? drag : undefined,
      width: spec.width,
      damage: 1 + Math.round(spec.tone * 3),
      ricochetRoll: this.rand(),
    })
    if (casings) this.eject(craft, casings)
  }

  // Brass leaves the ejection port with a small velocity relative to the
  // craft, while inheriting the craft's momentum. It therefore stays readable
  // beside a fast helicopter instead of instantly falling behind it.
  private eject(craft: GunCarrier, casings: SpentCasing[]) {
    const spec = this.spec.casing
    craft.local(this.casingPort, spec.port[0], spec.port[1], spec.port[2])
    const jitter = 0.9 + this.casingRand() * 0.2
    const vx = (spec.velocity[0] + (this.casingRand() - 0.5) * 0.55) * jitter
    const vy = (spec.velocity[1] + (this.casingRand() - 0.5) * 0.45) * jitter
    const vz = (spec.velocity[2] + (this.casingRand() - 0.5) * 0.45) * jitter
    this.casingVelocity.set(vx, vy, vz).applyQuaternion(craft.attitude)
    // Prefer complete world velocity so helicopter climb/descent is inherited;
    // retain the horizontal course fallback for lightweight test/simulation rigs.
    const inherited =
      craft.velocity && craft.velocity.lengthSq() > 1e-8 ? craft.velocity : craft.course
    if (inherited) this.casingVelocity.add(inherited)
    if (casings.length >= MAX_CASINGS) casings.shift()
    casings.push({
      x: this.casingPort.x,
      y: this.casingPort.y,
      z: this.casingPort.z,
      vx: this.casingVelocity.x,
      vy: this.casingVelocity.y,
      vz: this.casingVelocity.z,
      age: 0,
      life: CASING_LIFE,
      length: spec.length,
      radius: spec.radius,
      spinX: (this.casingRand() * 2 - 1) * 15,
      spinY: (this.casingRand() * 2 - 1) * 12,
      spinZ: (this.casingRand() * 2 - 1) * 15,
      phaseX: this.casingRand() * TAU,
      phaseY: this.casingRand() * TAU,
      phaseZ: this.casingRand() * TAU,
    })
  }
}

export type TracerImpact = (
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  width: number,
  ricochet?: boolean,
) => void

export type ThreatKind =
  | 'shark'
  | 'pterosaur'
  | 'spinosaurus'
  | 'eel'
  | 'wolf'
  | 'bear'
  | 'tiger'
  | 'zombie'
  | 'giant'

/** A target volume that a tracer can strike during a frame. */
export interface TracerTarget {
  /** Which threat manager owns this volume; omitted legacy targets are sharks. */
  kind?: ThreatKind
  id: number
  x: number
  y: number
  z: number
  radius: number
}

export interface TracerTargets {
  list: readonly TracerTarget[]
  hit(
    target: TracerTarget,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    width: number,
    damage: number,
  ): void
}

// Return the first intersection of a segment with a sphere, as a fraction in
// [0, 1]. Tracers can cross more than their own length in one frame, so an
// endpoint-only test would let fast rounds pass straight through a target.
function sweepSphere(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  target: TracerTarget,
) {
  const dx = x1 - x0
  const dy = y1 - y0
  const dz = z1 - z0
  const fx = x0 - target.x
  const fy = y0 - target.y
  const fz = z0 - target.z
  const a = dx * dx + dy * dy + dz * dz
  const c = fx * fx + fy * fy + fz * fz - target.radius * target.radius
  if (c <= 0) return 0
  if (a < 1e-9) return -1
  const b = 2 * (fx * dx + fy * dy + fz * dz)
  const discriminant = b * b - 4 * a * c
  if (discriminant < 0) return -1
  const root = Math.sqrt(discriminant)
  const first = (-b - root) / (2 * a)
  const second = (-b + root) / (2 * a)
  if (first >= 0 && first <= 1) return first
  if (second >= 0 && second <= 1) return second
  return -1
}

// Find where a segment first enters the animated sea. Sampling and a short
// bisection keep the splash on the wave instead of one frame beyond it.
function waterFraction(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  sea: Pick<Sea, 'height'>,
) {
  let previous = 0
  for (let step = 1; step <= 8; step++) {
    const t = step / 8
    const x = x0 + (x1 - x0) * t
    const y = y0 + (y1 - y0) * t
    const z = z0 + (z1 - z0) * t
    if (y <= sea.height(x, z)) {
      let low = previous
      let high = t
      for (let i = 0; i < 6; i++) {
        const middle = (low + high) * 0.5
        const mx = x0 + (x1 - x0) * middle
        const my = y0 + (y1 - y0) * middle
        const mz = z0 + (z1 - z0) * middle
        if (my <= sea.height(mx, mz)) high = middle
        else low = middle
      }
      return high
    }
    previous = t
  }
  return -1
}

// Ballistic tracers fall under gravity, strike targets and then the animated
// sea surface. Victims are never exposed as gun targets.
export function stepTracers(
  tracers: Tracer[],
  dt: number,
  sea: Pick<Sea, 'height'>,
  impact?: TracerImpact,
  targets?: TracerTargets,
  solids?: TracerSolids,
) {
  if (!(dt > 0) || tracers.length === 0) return
  let alive = 0
  for (let i = 0; i < tracers.length; i++) {
    const t = tracers[i]
    const oldX = t.x
    const oldY = t.y
    const oldZ = t.z
    t.age += dt
    if (t.drag) {
      // Implicit step of dv/dt = -k v², stable at any frame length.
      const slow = 1 / (1 + t.drag * Math.hypot(t.vx, t.vy, t.vz) * dt)
      t.vx *= slow
      t.vy *= slow
      t.vz *= slow
    }
    t.vy -= TRACER_GRAVITY * dt
    const x = oldX + t.vx * dt
    const y = oldY + t.vy * dt
    const z = oldZ + t.vz * dt

    let hitTarget: TracerTarget | null = null
    let targetFraction = Infinity
    if (targets) {
      for (const target of targets.list) {
        const fraction = sweepSphere(oldX, oldY, oldZ, x, y, z, target)
        if (fraction >= 0 && fraction < targetFraction) {
          hitTarget = target
          targetFraction = fraction
        }
      }
    }
    const wetFraction = waterFraction(oldX, oldY, oldZ, x, y, z, sea)
    // Trunks and boulders stop a round that reaches them before anything else.
    const solidFraction = solids ? solids.strike(oldX, oldY, oldZ, x, y, z, sea.height) : -1
    if (
      solidFraction >= 0 &&
      solidFraction < targetFraction &&
      (wetFraction < 0 || solidFraction < wetFraction)
    ) {
      impact?.(
        oldX + (x - oldX) * solidFraction,
        oldY + (y - oldY) * solidFraction,
        oldZ + (z - oldZ) * solidFraction,
        t.vx,
        t.vy,
        t.vz,
        t.width,
      )
      continue
    }
    if (hitTarget && targetFraction <= (wetFraction < 0 ? Infinity : wetFraction)) {
      const hx = oldX + (x - oldX) * targetFraction
      const hy = oldY + (y - oldY) * targetFraction
      const hz = oldZ + (z - oldZ) * targetFraction
      targets?.hit(hitTarget, hx, hy, hz, t.vx, t.vy, t.vz, t.width, t.damage ?? 1)
      continue
    }
    if (wetFraction >= 0) {
      const ix = oldX + (x - oldX) * wetFraction
      const iz = oldZ + (z - oldZ) * wetFraction
      const waterY = sea.height(ix, iz)
      const horizontalSpeed = Math.hypot(t.vx, t.vz)
      const incidence = horizontalSpeed > 0.001 ? Math.abs(t.vy) / horizontalSpeed : Infinity
      // Small-arms rounds occasionally skip off a glancing surface; steep
      // impacts are absorbed. A ricochet sheds most energy and is one-shot.
      if ((t.ricochets ?? 0) === 0 && incidence < 0.12 && t.width >= 0.08 && (t.ricochetRoll ?? 0) < 0.22) {
        impact?.(ix, waterY, iz, t.vx, t.vy, t.vz, t.width * 1.35, true)
        t.x = ix
        t.y = waterY + 0.035
        t.z = iz
        t.vx *= 0.68
        t.vy = Math.max(3.2, Math.abs(t.vy) * 0.7 + horizontalSpeed * 0.035)
        t.vz *= 0.68
        t.width *= 0.78
        t.dim = 0.42
        t.ricochets = 1
        tracers[alive++] = t
      } else {
        impact?.(ix, waterY, iz, t.vx, t.vy, t.vz, t.width)
      }
      continue
    }
    if (t.age >= t.life) continue
    t.x = x
    t.y = y
    t.z = z
    tracers[alive++] = t
  }
  tracers.length = alive
}

// Empty brass falls independently of the projectile pool. It disappears when
// it reaches the sea or when its short visual lifetime expires.
export function stepCasings(casings: SpentCasing[], dt: number, sea: Pick<Sea, 'height'>) {
  if (!(dt > 0) || casings.length === 0) return
  let alive = 0
  for (let i = 0; i < casings.length; i++) {
    const casing = casings[i]
    casing.age += dt
    casing.vy -= CASING_GRAVITY * dt
    const x = casing.x + casing.vx * dt
    const y = casing.y + casing.vy * dt
    const z = casing.z + casing.vz * dt
    if (y <= sea.height(x, z) || casing.age >= casing.life) continue
    casing.x = x
    casing.y = y
    casing.z = z
    casings[alive++] = casing
  }
  casings.length = alive
}
