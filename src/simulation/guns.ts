import { Vector3, type Quaternion } from 'three'
import { clamp, damp, randomStream, TAU } from './math.ts'
import type { GunSpec } from './models.ts'
import type { Sea } from '../ocean/spectrum.ts'

/** Minimal carrier surface needed by the shared gun simulation. */
export interface GunCarrier {
  readonly attitude: Quaternion
  readonly velocity?: Vector3
  readonly course?: Vector3
  local(out: Vector3, x: number, y: number, z: number): Vector3
}

/** Calibre family carried on a tracer so armoured targets can resolve hits. */
export type TracerRound = 'rifle' | 'heavy-mg' | 'autocannon'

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
  /** Weapon family of the round; omitted on scripted or legacy tracers. */
  round?: TracerRound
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
  /** Times the case has bounced off solid ground. */
  bounces?: number
  /** True once the case has come to rest lying on solid ground. */
  resting?: boolean
}

/** Surface under spent brass. Water supplies only height; solid ground adds grip and rolling resistance. */
export interface CasingSurface extends Pick<Sea, 'height'> {
  grip?(x: number, z: number): number
  drag?(x: number, z: number): number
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
/** How long a spent casing stays in the world after ejection, in seconds. */
export const CASING_LIFE = 14
// Enough for a full Lynx KF41 belt: 200 rounds at 600 rpm over 20 s, with each
// case resting for CASING_LIFE seconds before it fades.
export const MAX_CASINGS = 160
const CASING_AIR_DRAG = 0.16
/** Inward normal speed above which a case bounces instead of settling into contact. */
const CASING_BOUNCE_MIN = 0.7
/** Ground speed below which a rolling case lies down and comes to rest. */
const CASING_REST_SPEED = 0.08
const CASING_MAX_SPIN = 28
const MAX_CASING_STEP = 1 / 120

// A single belt-feed gun. It owns cadence and muzzle state; the caller owns the
// projectile pool so rounds stay in flight if the player swaps craft.
export class Gun {
  readonly spec: GunSpec
  /** Ready rounds in the magazine or belt; Infinity for guns without a magazine limit. */
  readonly magazine: number
  /** Seconds spent reloading an empty magazine. */
  readonly reloadTime: number
  /** Rounds left in the ready magazine or belt. */
  rounds: number
  /** Seconds remaining before an empty gun is ready again; 0 when not reloading. */
  reloadRemaining = 0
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
    this.magazine = spec.magazine ?? Infinity
    this.reloadTime = spec.reload ?? 0
    this.rounds = this.magazine
    this.rand = randomStream(seed)
    this.casingRand = randomStream(seed ^ 0x9e3779b9)
  }

  /** True while an empty gun is being reloaded. */
  get reloading() {
    return this.reloadRemaining > 0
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
    if (!(dt > 0)) return 0
    if (this.reloadRemaining > 0) {
      this.reloadRemaining = Math.max(0, this.reloadRemaining - dt)
      this.cooldown = 0
      if (this.reloadRemaining > 0) return 0
      this.rounds = this.magazine
    }
    if (!trigger) {
      this.cooldown = 0
      return 0
    }
    const interval = 60 / this.spec.rpm
    this.cooldown -= dt
    let fired = 0
    while (this.cooldown <= 0 && fired < 8) {
      if (this.rounds <= 0) {
        this.beginReload()
        break
      }
      this.spawn(craft, out, casings, aim)
      this.rounds -= 1
      this.cooldown += interval
      fired++
      // The reload starts the moment the last round leaves, even if the trigger stays held.
      if (this.rounds <= 0) {
        this.beginReload()
        break
      }
    }
    if (this.reloading) this.cooldown = 0
    else if (this.cooldown < 0) this.cooldown = 0
    this.shots += fired
    return fired
  }

  private beginReload() {
    if (!Number.isFinite(this.magazine)) {
      this.rounds = this.magazine
      return
    }
    this.reloadRemaining = this.reloadTime
    this.cooldown = 0
    if (this.reloadRemaining <= 0) this.rounds = this.magazine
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
      round: spec.roundClass,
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
      bounces: 0,
      resting: false,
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
  | 'monster'
  | 'reaper'
  | 'rhamph'
  | 't90'
  | 'merkava'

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
    round?: TracerRound,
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
      targets?.hit(hitTarget, hx, hy, hz, t.vx, t.vy, t.vz, t.width, t.damage ?? 1, t.round)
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

// Empty brass falls independently of the projectile pool. Over solid ground it
// bounces with surface-dependent restitution, tumbles, rolls to a stop lying on
// its side and rests where it landed; water swallows it on contact.
export function stepCasings(casings: SpentCasing[], dt: number, surface: CasingSurface) {
  if (!(dt > 0) || casings.length === 0) return
  const solid = typeof surface.grip === 'function' || typeof surface.drag === 'function'
  const substeps = Math.max(1, Math.ceil(dt / MAX_CASING_STEP))
  const h = dt / substeps
  let alive = 0
  for (let i = 0; i < casings.length; i++) {
    const casing = casings[i]
    casing.age += dt
    if (casing.age >= casing.life) continue
    if (casing.resting) {
      casings[alive++] = casing
      continue
    }
    let lost = false
    for (let step = 0; step < substeps && !lost; step++) {
      // Orientation follows the angular velocity until the case lies down.
      casing.phaseX += casing.spinX * h
      casing.phaseY += casing.spinY * h
      casing.phaseZ += casing.spinZ * h

      casing.vy -= CASING_GRAVITY * h
      const air = 1 / (1 + CASING_AIR_DRAG * Math.hypot(casing.vx, casing.vy, casing.vz) * h)
      casing.vx *= air
      casing.vy *= air
      casing.vz *= air
      casing.x += casing.vx * h
      casing.y += casing.vy * h
      casing.z += casing.vz * h

      const ground = surface.height(casing.x, casing.z)
      if (casing.y > ground + casing.radius) continue
      if (!solid) {
        // Water swallows the case instead of leaving brass floating on the waves.
        lost = true
        break
      }

      // Heightfield normal from central differences so cases roll off the road shoulder.
      const span = Math.max(casing.radius * 2, 0.08)
      const slopeX =
        (surface.height(casing.x + span, casing.z) - surface.height(casing.x - span, casing.z)) / (2 * span)
      const slopeZ =
        (surface.height(casing.x, casing.z + span) - surface.height(casing.x, casing.z - span)) / (2 * span)
      const inv = 1 / Math.hypot(slopeX, slopeZ, 1)
      const nx = -slopeX * inv
      const ny = inv
      const nz = -slopeZ * inv
      casing.y = ground + casing.radius

      const grip = clamp(surface.grip?.(casing.x, casing.z) ?? 0.65, 0, 1.2)
      const drag = Math.max(0, surface.drag?.(casing.x, casing.z) ?? 0.08)
      const vn = casing.vx * nx + casing.vy * ny + casing.vz * nz
      if (vn >= 0) continue
      const restitution = clamp(0.2 + 0.24 * grip, 0.25, 0.45)
      if (-vn > CASING_BOUNCE_MIN) {
        // Reflect the normal speed and scrub tangential speed with a friction
        // impulse, but let brass skitter on: a bounce never sheds all its roll.
        const jn = -(1 + restitution) * vn
        const tx = casing.vx - vn * nx
        const ty = casing.vy - vn * ny
        const tz = casing.vz - vn * nz
        const slip = Math.hypot(tx, ty, tz)
        const scrub = Math.min(slip * 0.55, (0.28 + 0.8 * drag) * jn)
        const keep = slip > 1e-9 ? (slip - scrub) / slip : 1
        casing.vx = tx * keep - nx * vn * restitution
        casing.vy = ty * keep - ny * vn * restitution
        casing.vz = tz * keep - nz * vn * restitution
        casing.bounces = (casing.bounces ?? 0) + 1
        const roll = 1 / Math.max(casing.radius, 0.02)
        casing.spinX = clamp(casing.spinX * 0.78 + casing.vz * roll * 0.12, -CASING_MAX_SPIN, CASING_MAX_SPIN)
        casing.spinY = clamp(casing.spinY * 0.85, -CASING_MAX_SPIN, CASING_MAX_SPIN)
        casing.spinZ = clamp(casing.spinZ * 0.78 - casing.vx * roll * 0.12, -CASING_MAX_SPIN, CASING_MAX_SPIN)
        continue
      }

      // Rolling contact: cancel the inward normal speed, let slope gravity pull
      // the case and rolling resistance slow it down.
      casing.vx -= vn * nx
      casing.vy -= vn * ny
      casing.vz -= vn * nz
      casing.vx += CASING_GRAVITY * ny * nx * h
      casing.vy += (-CASING_GRAVITY + CASING_GRAVITY * ny * ny) * h
      casing.vz += CASING_GRAVITY * ny * nz * h
      const mu = 0.09 + 0.85 * drag
      const decel = mu * CASING_GRAVITY * Math.max(0.2, ny)
      const speed = Math.hypot(casing.vx, casing.vz)
      if (speed > 1e-9) {
        const keep = Math.max(0, speed - decel * h) / speed
        casing.vx *= keep
        casing.vz *= keep
      }
      const now = Math.hypot(casing.vx, casing.vz)
      const roll = 1 / Math.max(casing.radius, 0.02)
      if (now < 0.5) {
        // Lay the cylinder on its side as it slows instead of freezing upright.
        const [flatX, flatZ] = flatAngles(casing.phaseX, casing.phaseZ)
        const k = 1 - Math.exp(-10 * h)
        casing.phaseX += (flatX - casing.phaseX) * k
        casing.phaseZ += (flatZ - casing.phaseZ) * k
        casing.spinX = damp(casing.spinX, 0, 12, h)
        casing.spinY = damp(casing.spinY, 0, 12, h)
        casing.spinZ = damp(casing.spinZ, 0, 12, h)
      } else {
        casing.spinX = damp(casing.spinX, clamp(casing.vz * roll * 0.14, -CASING_MAX_SPIN, CASING_MAX_SPIN), 8, h)
        casing.spinY = damp(casing.spinY, 0, 6, h)
        casing.spinZ = damp(casing.spinZ, clamp(-casing.vx * roll * 0.14, -CASING_MAX_SPIN, CASING_MAX_SPIN), 8, h)
      }
      if (now < CASING_REST_SPEED) {
        const [flatX, flatZ] = flatAngles(casing.phaseX, casing.phaseZ)
        casing.phaseX = flatX
        casing.phaseZ = flatZ
        casing.vx = casing.vy = casing.vz = 0
        casing.spinX = casing.spinY = casing.spinZ = 0
        casing.y = ground + casing.radius
        casing.resting = true
        break
      }
    }
    if (lost) continue
    casings[alive++] = casing
  }
  casings.length = alive
}

/** Nearest lying-down Euler angles for the rendered cylinder (its local Y axis horizontal). */
function flatAngles(x: number, z: number) {
  const snapOdd = (angle: number) => Math.round((angle - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2
  const snapEven = (angle: number) => Math.round(angle / Math.PI) * Math.PI
  const a = Math.abs(x - snapOdd(x)) + Math.abs(z - snapEven(z))
  const b = Math.abs(x - snapEven(x)) + Math.abs(z - snapOdd(z))
  return a <= b ? [snapOdd(x), snapEven(z)] : [snapEven(x), snapOdd(z)]
}
