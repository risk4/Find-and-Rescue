import { Euler, Quaternion, Vector3 } from 'three'
import { clamp, damp, TAU } from './math.ts'
import type { GunSpec } from './models.ts'
import type { ObstacleField } from './forest-layout.ts'
import { groundHeight, surfaceDrag, surfaceGrip } from './terrain.ts'

export type LandVehicleModel = 'f150' | 'humvee' | 'lynx-kf41' | 'm2-bradley'
export type LandVehicleSpec = {
  name: string
  /** Top speed on level, firm ground in m/s. */
  maxSpeed: number
  /** Standstill acceleration in m/s² before the traction limit. */
  acceleration: number
  /** Largest yaw rate in rad/s. */
  turnRate: number
  armed: boolean
  /** Laden mass in kg. */
  mass: number
  /** Front-to-rear distance between the contact patches in m. */
  wheelbase: number
  /** Left-to-right distance between the contact patches in m. */
  track: number
  /** Tracked vehicles skid-steer and can pivot on the spot. */
  tracked: boolean
  /** Hardest service-brake deceleration in m/s². */
  brake: number
  /** Drag coefficient times frontal area in m². */
  dragArea: number
  /** Tyre or track friction multiplier. */
  grip: number
  /** Suspension natural frequency in Hz. */
  bounce: number
  /** Suspension damping ratio. */
  damping: number
  /** Height of the centre of gravity above the ground in m. */
  height: number
  /** Collision circle radius in m. */
  radius: number
  /** Overall collision length in m. */
  length: number
}

const crewGun: GunSpec = {
  name: 'M2HB .50 cal',
  caliber: '.50 BMG',
  rpm: 500,
  speed: 890,
  range: 750,
  spread: 0.009,
  muzzle: [-0.03, 2.25, -1.18],
  direction: [0, -0.045, -1],
  width: 0.09,
  flash: 0.75,
  tone: 0.3,
  // Heavy machine-gun rounds bounce off the armour of the T-90 and Merkava.
  roundClass: 'heavy-mg',
  // One M2A1 ammunition can holds 100 linked .50 BMG rounds, the same ready
  // box load carried by the M1 Abrams for its commander's M2HB.
  magazine: 100,
  reload: 5,
  casing: {
    port: [0.28, 2.16, -0.35],
    velocity: [4.2, 2.5, 1.4],
    length: 0.18,
    radius: 0.035,
  },
}

const autocannonLynx: GunSpec = {
  name: 'MK30-2 30 mm',
  caliber: '30 × 173 mm',
  rpm: 600,
  speed: 1000,
  range: 1150,
  spread: 0.0068,
  muzzle: [0.01, 2.23, -3.66],
  direction: [0, -0.05, -1],
  width: 0.13,
  flash: 1.4,
  tone: 0.82,
  // Autocannon rounds are the only gun arm that can wear down vehicle armour.
  roundClass: 'autocannon',
  // The Lance 2.0 turret's dual-feed MK30-2/ABM keeps 200 rounds ready,
  // matching the 200-round turret magazine of the Puma's MK30-2/ABM.
  magazine: 200,
  reload: 7,
  casing: {
    port: [0.34, 2.23, -0.4],
    velocity: [4.5, 2.1, 1.7],
    length: 0.24,
    radius: 0.048,
  },
}

const autocannonBradley: GunSpec = {
  name: 'M242 Bushmaster 25 mm',
  caliber: '25 × 137 mm',
  rpm: 500,
  speed: 1000,
  range: 1050,
  spread: 0.0072,
  muzzle: [0.12, 2.5, -2.34],
  direction: [0, -0.05, -1],
  width: 0.125,
  flash: 1.3,
  tone: 0.76,
  // 25 mm rounds chip vehicle armour at reduced damage; a long burst is needed.
  roundClass: 'autocannon',
  // The Bradley's two ready boxes carry 300 of its 900 25 mm rounds ready to
  // fire (70 AP in one box and 230 HE in the other).
  magazine: 300,
  reload: 8,
  casing: {
    port: [0.36, 2.42, -0.55],
    velocity: [4.4, 2.0, 1.6],
    length: 0.22,
    radius: 0.044,
  },
}

/** A rotating weapon station: ring pivot, traverse speed and firing arc relative to the hull. */
export interface TurretSpec {
  /** Turret ring pivot in vehicle-local coordinates (x right, y up, z aft). */
  pivot: [number, number, number]
  /** Maximum traverse speed in rad/s. */
  traverse: number
  /** Traverse and elevation limits relative to the heading; azimuth PI is a full circle. */
  arc: { azimuth: number; depressed: number; raised: number }
}

// Both elevation limits reach the full sphere (PI/2 up and down) so the
// turret can keep engaging flyers such as a rhamphorhynchus hovering or
// diving directly above the muzzle, even when the muzzle sits above it.
export const landVehicleTurrets: Partial<Record<LandVehicleModel, TurretSpec>> = {
  humvee: {
    pivot: [0, 2.05, -0.2],
    traverse: 2.4,
    arc: { azimuth: Math.PI, depressed: -Math.PI / 2, raised: Math.PI / 2 },
  },
  'lynx-kf41': {
    pivot: [0, 2.35, 0.41],
    traverse: 1.9,
    arc: { azimuth: Math.PI, depressed: -Math.PI / 2, raised: Math.PI / 2 },
  },
  'm2-bradley': {
    pivot: [0.08, 2.45, 0.5],
    traverse: 2,
    arc: { azimuth: Math.PI, depressed: -Math.PI / 2, raised: Math.PI / 2 },
  },
}

export const landVehicleSpecs: Record<LandVehicleModel, LandVehicleSpec> = {
  f150: {
    name: 'Ford F-150',
    maxSpeed: 38,
    acceleration: 8,
    turnRate: 1.2,
    armed: false,
    mass: 2700,
    wheelbase: 3.56,
    track: 1.96,
    tracked: false,
    brake: 9,
    dragArea: 1.3,
    grip: 1,
    bounce: 1.45,
    damping: 0.38,
    height: 0.95,
    radius: 1.05,
    length: 5.7,
  },
  humvee: {
    name: 'Humvee',
    maxSpeed: 31,
    acceleration: 6,
    turnRate: 0.95,
    armed: true,
    mass: 3900,
    wheelbase: 3.05,
    track: 2,
    tracked: false,
    brake: 7.5,
    dragArea: 2.4,
    grip: 1,
    bounce: 1.35,
    damping: 0.4,
    height: 1.2,
    radius: 1.15,
    length: 5.5,
  },
  'lynx-kf41': {
    name: 'Lynx KF41',
    maxSpeed: 25,
    acceleration: 4.5,
    turnRate: 0.72,
    armed: true,
    mass: 36000,
    wheelbase: 4.4,
    track: 3.08,
    tracked: true,
    brake: 6.2,
    dragArea: 4.8,
    grip: 1.05,
    bounce: 1.75,
    damping: 0.55,
    height: 1.35,
    radius: 1.75,
    length: 7.5,
  },
  'm2-bradley': {
    name: 'M2 Bradley',
    maxSpeed: 24,
    acceleration: 4.2,
    turnRate: 0.7,
    armed: true,
    mass: 30000,
    wheelbase: 4.2,
    track: 3.1,
    tracked: true,
    brake: 6,
    dragArea: 4.4,
    grip: 1.05,
    bounce: 1.75,
    damping: 0.55,
    height: 1.3,
    radius: 1.7,
    length: 7,
  },
}

const coaxM240C: GunSpec = {
  name: 'M240C 7.62 mm',
  caliber: '7.62 × 51 mm',
  rpm: 650,
  speed: 853,
  range: 900,
  spread: 0.011,
  // Right of the 25 mm barrel in the same mantlet, forward of the turret ring.
  muzzle: [0.38, 2.14, -1.95],
  direction: [0, -0.05, -1],
  width: 0.055,
  flash: 0.42,
  tone: 0.12,
  // Rifle-calibre rounds glance off the armour of the T-90 and Merkava.
  roundClass: 'rifle',
  // The M240C shares the Bradley's 7.62 mm belt feed from stowage; the ready
  // box holds 800 linked rounds (two M13 links' worth from the 2,200 carried).
  magazine: 800,
  reload: 6,
  casing: {
    port: [0.5, 2.08, -0.6],
    velocity: [3.2, 2.6, 1.2],
    length: 0.095,
    radius: 0.011,
  },
}

export interface TowSpec {
  name: string
  caliber: string
  /** Muzzle of the first launch tube in the turret's local frame (bow is -Z at zero yaw). */
  muzzle: [number, number, number]
  /** Twin tube mouths in the turret's local frame; missiles alternate between them. */
  muzzles?: [number, number, number][]
  /** Launcher door direction in the turret's local frame. */
  direction: [number, number, number]
  /** Ready missiles in the twin launch tube. */
  magazine: number
  /** Seconds to reload the launch tube from the hull's missile stowage. */
  reload: number
  /** Seconds between launches while the tube is loaded. */
  cooldown: number
  /** Missile flight speed in m/s. */
  speed: number
  /** Maximum guided flight distance in m. */
  range: number
  /** Warhead damage against forest threats. */
  damage: number
  /** Blast radius in m; nearby threats and the forest around the impact feel the explosion. */
  blastRadius: number
  /** Visual body length in m. */
  width: number
  /** Muzzle-flash visual radius in m. */
  flash: number
}

const towLauncher: TowSpec = {
  name: 'BGM-71 TOW',
  caliber: '152 mm HEAT',
  // Twin tube mouths on the left side of the Bradley turret, measured from the
  // imported turret mesh: two round 152 mm openings at y=3.059, z=-0.17.
  muzzle: [-1.291, 3.059, -0.2],
  muzzles: [
    [-1.291, 3.059, -0.2],
    [-0.969, 3.059, -0.2],
  ],
  direction: [0, -0.02, -1],
  magazine: 2,
  reload: 12,
  cooldown: 1.2,
  speed: 300,
  range: 900,
  damage: 250,
  blastRadius: 9.5,
  width: 0.18,
  flash: 2.2,
}

export const landVehicleGunSpecs: Partial<Record<LandVehicleModel, GunSpec>> = {
  humvee: crewGun,
  'lynx-kf41': autocannonLynx,
  'm2-bradley': autocannonBradley,
}

export const landVehicleSecondaryGuns: Partial<Record<LandVehicleModel, GunSpec>> = {
  'm2-bradley': coaxM240C,
}

export const landVehicleTowSpecs: Partial<Record<LandVehicleModel, TowSpec>> = {
  'm2-bradley': towLauncher,
}

export const isLandVehicleModel = (value: unknown): value is LandVehicleModel =>
  typeof value === 'string' && value in landVehicleSpecs

/** What the vehicle drives on: terrain height, surface friction and solid obstacles. */
export interface LandWorld {
  height(x: number, z: number): number
  /** Friction coefficient of the surface under a contact patch. */
  grip?(x: number, z: number): number
  /** Rolling-resistance coefficient of the surface. */
  drag?(x: number, z: number): number
  obstacles?: ObstacleField
}

export const defaultLandWorld: LandWorld = { height: groundHeight, grip: surfaceGrip, drag: surfaceDrag }

const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const turretScratch = new Vector3()
const GRAVITY = 9.81

/** A TOW missile in guided flight toward a locked threat. */
export interface TowMissile {
  /** Forest threat ID the missile is locked onto (0 = no target). */
  id: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  life: number
  /** Warhead damage applied on a direct hit. */
  damage: number
  /** Current aim point on the locked threat. */
  targetX: number
  targetY: number
  targetZ: number
}

const TMP_MUZZLE = new Vector3()
const TMP_TIP = new Vector3()
const TMP_DIR = new Vector3()

/** Maximum steering rate of a TOW missile in flight, rad/s. */
const TOW_TURN_RATE = 5.5
/** Extra collision padding on top of a threat's hit radius, in m. */
const TOW_HIT_PAD = 0.6

// TOW flight dynamics. The 152 mm, ~19 kg airframe has a wing and fin set
// sized so the lift it can generate scales with dynamic pressure and is
// bounded by a structural lateral-acceleration limit. Thrust offsets the
// quadratic drag at the 300 m/s cruise speed; gravity acts throughout.
const TOW_GRAVITY = 9.81
const TOW_AIR_DENSITY = 1.225
const TOW_MASS = 19
const TOW_BODY_AREA = Math.PI * 0.076 * 0.076
const TOW_DRAG_COEFFICIENT = 0.35
const TOW_DRAG_FACTOR = (0.5 * TOW_AIR_DENSITY * TOW_DRAG_COEFFICIENT * TOW_BODY_AREA) / TOW_MASS
const TOW_WING_AREA = 0.09
const TOW_MAX_LIFT_COEFFICIENT = 3.5
const TOW_LIFT_FACTOR =
  (0.5 * TOW_AIR_DENSITY * TOW_MAX_LIFT_COEFFICIENT * TOW_WING_AREA) / TOW_MASS
const TOW_MAX_LATERAL_ACCEL = 900
const TOW_THRUST_ACCEL = TOW_DRAG_FACTOR * towLauncher.speed * towLauncher.speed
const TOW_GUIDANCE_GAIN = 30
const TOW_INDUCED_DRAG = 0.025

export interface TowTargetVolume {
  id: number
  x: number
  y: number
  z: number
  radius: number
  /** Target velocity for lead guidance; absent targets are treated as stationary. */
  vx?: number
  vy?: number
  vz?: number
}

export interface TowImpact {
  x: number
  y: number
  z: number
  targetId: number
  damage: number
  /** True when the warhead struck the locked threat; false for ground or burnout. */
  hit: boolean
}

/**
 * Guids every live TOW missile toward its locked target volume and resolves
 * direct hits, ground strikes and fuel burnout. Returns the number still flying.
 */
export function stepTowMissiles(
  missiles: TowMissile[],
  dt: number,
  targets: readonly TowTargetVolume[],
  ground: (x: number, z: number) => number,
  onImpact?: (impact: TowImpact) => void,
): number {
  if (!(dt > 0) || missiles.length === 0) return 0
  let write = 0
  for (let i = 0; i < missiles.length; i++) {
    const m = missiles[i]
    m.age += dt
    let target: TowTargetVolume | undefined
    for (const t of targets) {
      if (t.id === m.id) {
        target = t
        break
      }
    }
    if (target) {
      m.targetX = target.x
      m.targetY = target.y
      m.targetZ = target.z
    }
    // Integrate forces rather than snapping the velocity onto the line of
    // sight. Guidance lift is perpendicular to the airflow, so fins turn the
    // velocity vector toward the target without changing speed; the missile
    // airframe is aerodynamically stable and keeps its nose along that
    // velocity vector. Lift is limited by dynamic pressure and fin authority,
    // while gravity and drag act continuously.
    const speed = Math.hypot(m.vx, m.vy, m.vz)
    const ux = speed > 1e-6 ? m.vx / speed : 0
    const uy = speed > 1e-6 ? m.vy / speed : 0
    const uz = speed > 1e-6 ? m.vz / speed : -1
    let ax = 0
    let ay = -TOW_GRAVITY
    let az = 0
    let lateralApplied = 0
    if (speed > 1e-6) {
      let dx = m.targetX - m.x
      let dy = m.targetY - m.y
      let dz = m.targetZ - m.z
      const dist = Math.hypot(dx, dy, dz)
      if (dist > 0.001) {
        // Lead a moving target using the constant-speed intercept solution.
        // This is the low-cost equivalent of selecting the future aim point
        // that a missile at its current airspeed can reach.
        if (target) {
          const tvx = target.vx ?? 0
          const tvy = target.vy ?? 0
          const tvz = target.vz ?? 0
          const targetSpeedSq = tvx * tvx + tvy * tvy + tvz * tvz
          const a = targetSpeedSq - speed * speed
          const b = 2 * (dx * tvx + dy * tvy + dz * tvz)
          const c = dist * dist
          const discriminant = b * b - 4 * a * c
          if (Math.abs(a) < 1e-6) {
            const time = b < -1e-6 ? -c / b : 0
            if (time > 0 && time < 6) {
              dx += tvx * time
              dy += tvy * time
              dz += tvz * time
            }
          } else if (discriminant >= 0) {
            const root = Math.sqrt(discriminant)
            const t0 = (-b - root) / (2 * a)
            const t1 = (-b + root) / (2 * a)
            const time = t0 > 0 && t1 > 0 ? Math.min(t0, t1) : Math.max(t0, t1, 0)
            if (time > 0 && time < 6) {
              dx += tvx * time
              dy += tvy * time
              dz += tvz * time
            }
          }
        }
        const aimDistance = Math.hypot(dx, dy, dz) || 1
        dx /= aimDistance
        dy /= aimDistance
        dz /= aimDistance
        // Component of the desired line-of-sight perpendicular to velocity.
        const alongTarget = dx * ux + dy * uy + dz * uz
        const ex = dx - ux * alongTarget
        const ey = dy - uy * alongTarget
        const ez = dz - uz * alongTarget
        // Trim the component of gravity perpendicular to the flight path.
        const gravityAlong = -TOW_GRAVITY * uy
        const gx = -gravityAlong * ux
        const gy = -TOW_GRAVITY - gravityAlong * uy
        const gz = -gravityAlong * uz
        let lx = TOW_GUIDANCE_GAIN * speed * ex - gx
        let ly = TOW_GUIDANCE_GAIN * speed * ey - gy
        let lz = TOW_GUIDANCE_GAIN * speed * ez - gz
        const alongLift = lx * ux + ly * uy + lz * uz
        lx -= alongLift * ux
        ly -= alongLift * uy
        lz -= alongLift * uz
        // Aerodynamic lift rises with v^2; the structural cap keeps hard
        // steering from becoming an instantaneous snap at extreme speeds.
        const liftLimit = Math.min(
          TOW_MAX_LATERAL_ACCEL,
          TOW_TURN_RATE * speed,
          TOW_LIFT_FACTOR * speed * speed,
        )
        const cmdMag = Math.hypot(lx, ly, lz)
        if (cmdMag > 1e-9) {
          const scale = cmdMag > liftLimit ? liftLimit / cmdMag : 1
          lx *= scale
          ly *= scale
          lz *= scale
          lateralApplied = cmdMag * scale
        }
        ax += lx
        ay += ly
        az += lz
      }
      const drag = TOW_DRAG_FACTOR * speed * speed
      const inducedDrag = TOW_INDUCED_DRAG * lateralApplied
      const thrust = m.age <= m.life ? TOW_THRUST_ACCEL : 0
      const axial = thrust - drag - inducedDrag
      ax += axial * ux
      ay += axial * uy
      az += axial * uz
    }
    m.vx += ax * dt
    m.vy += ay * dt
    m.vz += az * dt
    const px = m.x
    const py = m.y
    const pz = m.z
    const nx = px + m.vx * dt
    const ny = py + m.vy * dt
    const nz = pz + m.vz * dt
    const sx = nx - px
    const sy = ny - py
    const sz = nz - pz
    m.x = nx
    m.y = ny
    m.z = nz
    // Sweep the whole step against the target sphere. At 300 m/s a TOW covers
    // several metres per frame, so checking only the end point would let it
    // tunnel straight through a small threat.
    let targetTime = -1
    if (target) {
      const reach = target.radius + TOW_HIT_PAD
      // Sweep in relative coordinates so fast-moving threats cannot cross the
      // missile between frames without registering a hit.
      const tvx = target.vx ?? 0
      const tvy = target.vy ?? 0
      const tvz = target.vz ?? 0
      const fx = px - (target.x - tvx * dt)
      const fy = py - (target.y - tvy * dt)
      const fz = pz - (target.z - tvz * dt)
      const rx = sx - tvx * dt
      const ry = sy - tvy * dt
      const rz = sz - tvz * dt
      const a = rx * rx + ry * ry + rz * rz
      const b = 2 * (fx * rx + fy * ry + fz * rz)
      const c = fx * fx + fy * fy + fz * fz - reach * reach
      if (a > 1e-12) {
        const disc = b * b - 4 * a * c
        if (disc >= 0) {
          const root = Math.sqrt(disc)
          const enter = (-b - root) / (2 * a)
          const exit = (-b + root) / (2 * a)
          if (exit >= 0 && enter <= 1) targetTime = enter >= 0 ? enter : 0
        }
      } else if (c <= 0) {
        targetTime = 0
      }
    }
    // Find where the segment first crosses the terrain as well, so a hill
    // cannot be skipped between frames.
    const startGround = ground(px, pz)
    const endGround = ground(nx, nz)
    let groundTime = -1
    if (py <= startGround) {
      groundTime = 0
    } else if (ny <= endGround) {
      const drop = py - startGround - (ny - endGround)
      groundTime = drop > 1e-9 ? (py - startGround) / drop : 1
      groundTime = Math.min(1, Math.max(0, groundTime))
    }
    let resolved = false
    if (targetTime >= 0 && (groundTime < 0 || targetTime <= groundTime)) {
      const hx = px + sx * targetTime
      const hy = py + sy * targetTime
      const hz = pz + sz * targetTime
      onImpact?.({ x: hx, y: hy, z: hz, targetId: m.id, damage: m.damage, hit: true })
      resolved = true
    } else if (groundTime >= 0) {
      const hx = px + sx * groundTime
      const hz = pz + sz * groundTime
      onImpact?.({ x: hx, y: ground(hx, hz), z: hz, targetId: m.id, damage: m.damage, hit: false })
      resolved = true
    }
    if (!resolved && m.age >= m.life) {
      onImpact?.({ x: nx, y: ny, z: nz, targetId: m.id, damage: m.damage, hit: false })
      resolved = true
    }
    if (!resolved) {
      missiles[write++] = m
    }
  }
  missiles.length = write
  return write
}
const AIR_DENSITY = 1.2
const MAX_SUBSTEP = 1 / 120
/** Stiffness of the tyre/track resistance to sideways sliding in 1/s. */
const LATERAL_STIFFNESS = 30
const RESTITUTION = 0.12

/**
 * Ground-vehicle dynamics isolated from the maritime craft simulation.
 *
 * The chassis is a sprung body held up by four contact patches that follow the
 * terrain. Springs and dampers produce heave, pitch and roll (and airtime over
 * crests); the load they carry bounds the tyre friction budget that engine,
 * brakes and cornering share. Gravity pulls the vehicle along slopes, rolling
 * resistance and drag slow it, sideways velocity is resisted by the tyres until
 * they saturate and it slides, and trunks or boulders stop it with an impulse.
 */
export class LandVehicle {
  readonly kind = 'land-vehicle' as const
  readonly position = new Vector3()
  readonly attitude = new Quaternion()
  readonly velocity = new Vector3()
  readonly model: LandVehicleModel
  readonly spec: LandVehicleSpec
  readonly gun?: GunSpec
  /** Rotating weapon station; absent on unarmed vehicles. */
  readonly turret?: TurretSpec
  readonly secondaryGun?: GunSpec
  /** Twin anti-tank missile launcher state. */
  towLauncherState?: {
    /** Ready missiles loaded in the twin tubes (0 = empty, 2 = full). */
    missiles: number
    /** Seconds remaining before the next launch can fire. */
    cooldownRemaining: number
    /** Seconds remaining before an empty launcher is reloaded from the hull's stowage. */
    reloadRemaining: number
  }
  heading = 0
  /** Turret azimuth relative to the hull in rad; zero is forward (-Z), positive turns right. */
  turretYaw = 0
  throttle = 0
  damage = 0
  pitch = 0
  roll = 0
  /** Radians per second, positive turning right. */
  yawRate = 0
  /** Front wheel angle for rendering, positive turning right. */
  steer = 0
  /** Distance rolled by the vehicle, by its left and by its right side in m. */
  odometer = 0
  odometerLeft = 0
  odometerRight = 0
  /** Sideways speed in m/s, positive to the right. */
  lateral = 0
  /** Fraction of the vehicle's weight the ground carries (0 airborne, 1 at rest). */
  load = 1
  /** Strongest recent collision speed in m/s, fading out. */
  impact = 0
  /** Suspension travel per wheel (front-left, front-right, rear-left, rear-right) in m, positive up. */
  readonly wheelUp = [0, 0, 0, 0]
  /** False until the first step has settled the chassis onto the ground. */
  ready = false
  private vx = 0
  private vy = 0
  private vz = 0
  private pitchRate = 0
  private rollRate = 0
  private steerInput = 0
  private pendingImpact = 0
  private readonly contact = [0, 0, 0, 0]
  private readonly euler = new Euler(0, 0, 0, 'YXZ')

  constructor(model: LandVehicleModel = 'f150') {
    this.model = model
    this.spec = landVehicleSpecs[model]
    this.gun = landVehicleGunSpecs[model]
    this.turret = landVehicleTurrets[model]
    this.secondaryGun = landVehicleSecondaryGuns[model]
    const tow = landVehicleTowSpecs[model]
    if (tow) {
      this.towLauncherState = {
        missiles: tow.magazine,
        cooldownRemaining: 0,
        reloadRemaining: 0,
      }
    }
  }

  /** Signed speed along the heading in m/s. */
  get speed() {
    return this.vx * Math.sin(this.heading) - this.vz * Math.cos(this.heading)
  }

  set speed(value: number) {
    const delta = value - this.speed
    this.vx += Math.sin(this.heading) * delta
    this.vz -= Math.cos(this.heading) * delta
  }

  /** Puts the vehicle at rest on the ground at the given spot. */
  place(x: number, z: number, heading = 0) {
    this.position.set(x, 0, z)
    this.heading = heading
    this.turretYaw = 0
    this.vx = this.vy = this.vz = 0
    this.pitchRate = this.rollRate = this.yawRate = 0
    this.throttle = this.steerInput = this.steer = 0
    this.pendingImpact = this.impact = 0
    this.ready = false
  }

  step(dt: number, control: { thrust: number; turn: number }, world: LandWorld = defaultLandWorld) {
    const total = clamp(dt, 0, 0.1)
    if (!(total > 0)) return
    if (!this.ready) this.settle(world)
    const count = Math.ceil(total / MAX_SUBSTEP)
    const h = total / count
    const thrust = clamp(control.thrust, -1, 1)
    const turn = clamp(control.turn, -1, 1)
    for (let i = 0; i < count; i++) this.substep(h, thrust, turn, world)
    this.attitude.setFromEuler(this.euler.set(this.pitch, -this.heading, this.roll))
    this.velocity.set(this.vx, this.vy, this.vz)
    this.lateral = this.vx * Math.cos(this.heading) + this.vz * Math.sin(this.heading)
    this.impact *= Math.exp(-3 * total)
  }

  local(point: Vector3, x: number, y: number, z: number) {
    return point.set(x, y, z).applyQuaternion(this.attitude).add(this.position)
  }

  /** Slews the turret toward a world-space direction; returns the remaining azimuth error in rad. */
  traverseTurret(direction: ArrayLike<number>, dt: number) {
    if (!this.turret) return 0
    const desired = wrapAngle(Math.atan2(direction[0], -direction[2]) - this.heading)
    const delta = wrapAngle(desired - this.turretYaw)
    const limit = this.turret.traverse * Math.max(0, dt)
    this.turretYaw = wrapAngle(this.turretYaw + clamp(delta, -limit, limit))
    return wrapAngle(desired - this.turretYaw)
  }

  /**
   * Slews the turret ring toward a world-space point's horizontal bearing from
   * the ring pivot and returns the remaining azimuth error in rad. Aiming the
   * ring at the target itself, rather than at the aim direction from the moving
   * muzzle, stays stable when a flyer hovers or dives nearly straight overhead.
   */
  traverseTurretToward(x: number, z: number, dt: number) {
    if (!this.turret) return 0
    const pivot = this.local(turretScratch, ...this.turret.pivot)
    const dx = x - pivot.x
    const dz = z - pivot.z
    // A target directly over the ring has no horizontal bearing; any yaw is on
    // target, so hold the current one and report alignment.
    if (dx * dx + dz * dz < 0.01) return 0
    return this.traverseTurret([dx, 0, dz], dt)
  }

  /** Brings the turret back onto the hull's forward bearing at traverse speed. */
  centerTurret(dt: number) {
    if (!this.turret) return
    const limit = this.turret.traverse * Math.max(0, dt)
    this.turretYaw = wrapAngle(this.turretYaw - clamp(this.turretYaw, -limit, limit))
  }

  /** World position of a hull-local point that turns with the turret (given at zero yaw). */
  turretLocal(point: Vector3, x: number, y: number, z: number) {
    if (!this.turret) return this.local(point, x, y, z)
    const [px, , pz] = this.turret.pivot
    const dx = x - px
    const dz = z - pz
    const c = Math.cos(this.turretYaw)
    const s = Math.sin(this.turretYaw)
    return this.local(point, px + dx * c - dz * s, y, pz + dx * s + dz * c)
  }

  /** World direction of a hull-local vector that turns with the turret (given at zero yaw). */
  turretDirection(out: Vector3, x: number, y: number, z: number) {
    if (!this.turret) return out.set(x, y, z).applyQuaternion(this.attitude).normalize()
    const c = Math.cos(this.turretYaw)
    const s = Math.sin(this.turretYaw)
    return out
      .set(x * c - z * s, y, x * s + z * c)
      .applyQuaternion(this.attitude)
      .normalize()
  }

  /** The vehicle's TOW launcher spec, if it has one. */
  get tow(): TowSpec | undefined {
    return landVehicleTowSpecs[this.model]
  }

  /** Advances the TOW launcher's cooldown and reload timer. */
  updateSecondaryWeapons(dt: number) {
    if (!(dt > 0) || !this.towLauncherState) return
    const state = this.towLauncherState
    state.cooldownRemaining = Math.max(0, state.cooldownRemaining - dt)
    if (state.reloadRemaining > 0) {
      state.reloadRemaining = Math.max(0, state.reloadRemaining - dt)
      if (state.reloadRemaining === 0) state.missiles = this.tow?.magazine ?? 0
    }
  }

  /**
   * Fires a TOW missile if the launcher is loaded and not on cooldown/reload.
   * Returns the missile's initial state, or null when no launch happened.
   */
  fireTow(
    craft: { local(out: Vector3, x: number, y: number, z: number): Vector3 },
    targetId: number,
    targetX: number,
    targetY: number,
    targetZ: number,
  ): TowMissile | null {
    const spec = this.tow
    const state = this.towLauncherState
    if (!spec || !state) return null
    if (state.missiles <= 0 || state.cooldownRemaining > 0 || state.reloadRemaining > 0) return null
    const launchIndex = Math.max(0, spec.magazine - state.missiles)
    state.missiles -= 1
    state.cooldownRemaining = spec.cooldown
    if (state.missiles <= 0) state.reloadRemaining = spec.reload
    const tube = spec.muzzles?.length
      ? spec.muzzles[launchIndex % spec.muzzles.length]
      : spec.muzzle
    const [mx, my, mz] = tube
    craft.local(TMP_MUZZLE, mx, my, mz)
    const [dx, dy, dz] = spec.direction
    // The tube turns with the turret and hull, so derive its world direction
    // from the same mount transform that positions the muzzle.
    craft.local(TMP_TIP, mx + dx, my + dy, mz + dz)
    TMP_DIR.copy(TMP_TIP).sub(TMP_MUZZLE).normalize()
    const speed = spec.speed
    return {
      id: targetId,
      x: TMP_MUZZLE.x,
      y: TMP_MUZZLE.y,
      z: TMP_MUZZLE.z,
      vx: TMP_DIR.x * speed,
      vy: TMP_DIR.y * speed,
      vz: TMP_DIR.z * speed,
      age: 0,
      life: spec.range / speed,
      damage: spec.damage,
      targetX,
      targetY,
      targetZ,
    }
  }

  hit(amount: number) {
    this.damage = clamp(this.damage + Math.max(0, amount), 0, 1)
  }

  /** Strongest collision speed since the last call, for sound and effects. */
  takeImpact() {
    const value = this.pendingImpact
    this.pendingImpact = 0
    return value
  }

  /** Rests the chassis on the terrain without any settling transient. */
  private settle(world: LandWorld) {
    const { spec } = this
    const fx = Math.sin(this.heading)
    const fz = -Math.cos(this.heading)
    const rx = Math.cos(this.heading)
    const rz = Math.sin(this.heading)
    const halfL = spec.wheelbase / 2
    const halfW = spec.track / 2
    for (let i = 0; i < 4; i++) {
      const a = i < 2 ? halfL : -halfL
      const b = i % 2 === 0 ? -halfW : halfW
      this.contact[i] = world.height(this.position.x + fx * a + rx * b, this.position.z + fz * a + rz * b)
    }
    const [fl, fr, rl, rr] = this.contact
    this.position.y = (fl + fr + rl + rr) / 4
    this.pitch = Math.atan2((fl + fr - rl - rr) / 2, spec.wheelbase)
    this.roll = Math.atan2((fr + rr - fl - rl) / 2, spec.track)
    this.vy = 0
    this.pitchRate = 0
    this.rollRate = 0
    this.wheelUp.fill(0)
    this.ready = true
  }

  private substep(h: number, thrust: number, turn: number, world: LandWorld) {
    const { spec } = this
    const fx = Math.sin(this.heading)
    const fz = -Math.cos(this.heading)
    const rx = Math.cos(this.heading)
    const rz = Math.sin(this.heading)
    const px = this.position.x
    const pz = this.position.z
    const halfL = spec.wheelbase / 2
    const halfW = spec.track / 2

    this.throttle = damp(this.throttle, thrust, 4.2, h)
    this.steerInput = damp(this.steerInput, turn, 7, h)

    // Suspension: one spring-damper per contact patch, per unit of corner mass.
    const omega = TAU * spec.bounce
    const stiffness = omega * omega
    const sag = GRAVITY / stiffness
    const damper = 2 * spec.damping * omega
    const bump = spec.tracked ? 0.22 : 0.3
    let lift = 0
    let pitchTorque = 0
    let rollTorque = 0
    let front = 0
    let rear = 0
    let left = 0
    let right = 0
    for (let i = 0; i < 4; i++) {
      const a = i < 2 ? halfL : -halfL
      const b = i % 2 === 0 ? -halfW : halfW
      const ground = world.height(px + fx * a + rx * b, pz + fz * a + rz * b)
      const groundRate = clamp((ground - this.contact[i]) / h, -20, 20)
      this.contact[i] = ground
      if (i < 2) front += ground
      else rear += ground
      if (i % 2 === 0) left += ground
      else right += ground
      const attach = this.position.y + a * this.pitch + b * this.roll
      const attachRate = this.vy + a * this.pitchRate + b * this.rollRate
      const travel = ground + sag - attach
      let push = 0
      if (travel > 0) {
        push = stiffness * travel + damper * (groundRate - attachRate)
        if (travel > bump) push += 18 * stiffness * (travel - bump)
        if (push < 0) push = 0
      }
      this.wheelUp[i] = clamp(travel - sag, -0.22, 0.3)
      lift += push * 0.25
      pitchTorque += push * 0.25 * a
      rollTorque += push * 0.25 * b
    }
    const slopeAlong = (front - rear) / 2 / spec.wheelbase
    const slopeAcross = (right - left) / 2 / spec.track

    // Tyre friction budget, shared by drive, braking and cornering.
    const vf = this.vx * fx + this.vz * fz
    const vl = this.vx * rx + this.vz * rz
    const load = clamp(lift / GRAVITY, 0, 2)
    const touching = Math.min(load, 1)
    this.load = load
    const grip = spec.grip * (world.grip ? world.grip(px, pz) : 0.8)
    const available = grip * GRAVITY * load

    const health = 1 - 0.45 * this.damage
    const c = this.throttle
    let drive = 0
    if (Math.abs(c) < 0.02) {
      // Coasting: engine braking, plus a parking brake that holds a stopped
      // vehicle on a slope as long as the tyres can bite.
      const creep = clamp((1.4 - Math.abs(vf)) / 0.8, 0, 1)
      drive = -clamp(vf * (0.5 + 14.5 * creep * creep * (3 - 2 * creep)), -6, 6)
    } else if (c * vf < -0.4) {
      drive = -Math.sign(vf) * Math.abs(c) * spec.brake
    } else if (c > 0) {
      const ratio = vf / spec.maxSpeed
      drive = c * spec.acceleration * health * clamp(1 - ratio * ratio, 0, 1)
    } else {
      const ratio = vf / (spec.maxSpeed * 0.3)
      drive = c * spec.acceleration * 0.7 * health * clamp(1 - ratio * ratio, 0, 1)
    }
    drive = clamp(drive, -available * 0.97, available * 0.97)
    const lateralLimit = Math.max(Math.sqrt(Math.max(available * available - drive * drive, 0)), available * 0.2)

    const crr = world.drag ? world.drag(px, pz) : 0.05
    const direction = clamp(vf / 0.35, -1, 1)
    const rolling = -direction * crr * GRAVITY * Math.min(load, 1.4) * (spec.tracked ? 1.25 : 1)
    const aero = (-0.5 * AIR_DENSITY * spec.dragArea * vf * Math.abs(vf)) / spec.mass
    const scrub = spec.tracked ? -direction * 0.35 * Math.abs(this.yawRate) * Math.min(Math.abs(vf), 8) : 0
    const downhill = -GRAVITY * slopeAlong * touching
    const crosshill = -GRAVITY * slopeAcross * touching
    const sideways = -clamp(LATERAL_STIFFNESS * vl, -lateralLimit, lateralLimit)

    const along = drive + rolling + aero + scrub + downhill
    const across = sideways + crosshill
    this.vx += (along * fx + across * rx) * h
    this.vz += (along * fz + across * rz) * h

    // Steering: a bicycle model for wheels, skid steering for tracks, both
    // limited by the sideways grip left over after driving.
    let want: number
    if (spec.tracked) {
      this.steer = 0
      want = this.steerInput * spec.turnRate * (1 - 0.5 * clamp(Math.abs(vf) / spec.maxSpeed, 0, 1))
    } else {
      const lock = 0.56 / (1 + (vf / 14) * (vf / 14))
      this.steer = this.steerInput * lock
      want = clamp((vf * Math.tan(this.steer)) / spec.wheelbase, -spec.turnRate, spec.turnRate)
    }
    const limit = Math.abs(vf) > 1.5 ? (1.15 * lateralLimit) / Math.abs(vf) : Infinity
    want = clamp(want, -limit, limit)
    this.yawRate += (want - this.yawRate) * (1 - Math.exp(-h * (spec.tracked ? 5 : 8) * touching))
    this.yawRate = clamp(this.yawRate, -3, 3)
    this.heading += this.yawRate * h

    // Body motion: weight transfer under acceleration and cornering pitches and
    // rolls the sprung mass about the contact patches.
    const pitchRadius = 0.3 * spec.wheelbase
    const rollRadius = 0.35 * spec.track
    this.vy += (lift - GRAVITY) * h
    this.pitchRate = clamp(this.pitchRate + ((pitchTorque + along * spec.height) / (pitchRadius * pitchRadius)) * h, -4, 4)
    this.rollRate = clamp(this.rollRate + ((rollTorque + across * spec.height) / (rollRadius * rollRadius)) * h, -4, 4)
    this.pitch += this.pitchRate * h
    this.roll += this.rollRate * h
    if (Math.abs(this.pitch) > 0.8) {
      this.pitch = clamp(this.pitch, -0.8, 0.8)
      this.pitchRate = 0
    }
    if (Math.abs(this.roll) > 0.8) {
      this.roll = clamp(this.roll, -0.8, 0.8)
      this.rollRate = 0
    }

    this.position.x += this.vx * h
    this.position.z += this.vz * h
    this.position.y += this.vy * h

    this.odometer += vf * h
    this.odometerLeft += (vf + this.yawRate * halfW) * h
    this.odometerRight += (vf - this.yawRate * halfW) * h

    this.collide(world.obstacles)
  }

  /** Pushes the hull out of trunks and boulders and bounces off them. */
  private collide(field: ObstacleField | undefined) {
    if (!field) return
    const { spec } = this
    const radius = spec.radius
    const span = Math.max(0, spec.length / 2 - radius)
    const offsets = span > 0.3 ? [-span, 0, span] : [0]
    const gyration = (spec.length * spec.length + 4 * radius * radius) / 12
    for (const a of offsets) {
      const fx = Math.sin(this.heading)
      const fz = -Math.cos(this.heading)
      const cx = this.position.x + fx * a
      const cz = this.position.z + fz * a
      field.near(cx, cz, radius, (o) => {
        const px = this.position.x + fx * a
        const pz = this.position.z + fz * a
        const dx = px - o.x
        const dz = pz - o.z
        const dist = Math.hypot(dx, dz)
        const reach = radius + o.r
        if (dist >= reach) return
        // Dead-centre overlap has no direction; push straight back instead.
        const centred = dist < 1e-4
        const nx = centred ? -fx : dx / dist
        const nz = centred ? -fz : dz / dist
        const depth = centred ? reach : reach - dist
        this.position.x += nx * depth
        this.position.z += nz * depth
        const vn = this.vx * nx + this.vz * nz
        if (vn >= 0) return
        const relX = a * fx - nx * radius
        const relZ = a * fz - nz * radius
        const lever = relX * nz - relZ * nx
        const impulse = (-(1 + RESTITUTION) * vn) / (1 + (lever * lever) / gyration)
        this.vx += impulse * nx
        this.vz += impulse * nz
        this.yawRate = clamp(this.yawRate + (impulse * lever) / gyration, -3, 3)
        const slide = -this.vx * nz + this.vz * nx
        this.vx += nz * slide * 0.04
        this.vz -= nx * slide * 0.04
        const speed = -vn
        if (speed > 1.5) {
          this.impact = Math.max(this.impact, speed)
          this.pendingImpact = Math.max(this.pendingImpact, speed)
          const hardness = spec.mass > 12000 ? 0.35 : 1
          this.hit(clamp((speed - 5) / 70, 0, 0.3) * hardness)
        }
      })
    }
  }
}
