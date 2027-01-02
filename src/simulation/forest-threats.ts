import { clamp, randomStream } from './math.ts'
import { groundHeight } from './terrain.ts'
import type { TracerTarget } from './guns.ts'

export type ForestThreatKind =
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

export type ForestThreatCategory = 'creature' | 'vehicle'

/** Which kinds of threat a forest mission sends in its waves. */
export type ForestThreatMode = 'creature' | 'vehicle' | 'mixed'

/**
 * Weapon families that can strike forest threats. Armoured vehicles only yield
 * to some of them: rifle and heavy machine-gun rounds glance off, autocannon
 * rounds need sustained bursts and TOW missiles are the dedicated anti-tank arm.
 */
export type ForestArmorWeapon = 'rifle' | 'heavy-mg' | 'autocannon' | 'tow' | 'bomb' | 'ram'

/**
 * Damage multipliers for an armoured vehicle threat per weapon family.
 * Zero means the attack is deflected and leaves the vehicle's health untouched.
 */
export type ForestThreatArmor = Record<ForestArmorWeapon, number>

export interface ForestThreatSpec {
  id: ForestThreatKind
  label: string
  category: ForestThreatCategory
  /** Health points; small-arms hits deal 1-3 points depending on calibre. */
  health: number
  /** Armour multipliers for vehicle threats; absent on creatures, which take full damage. */
  armor?: ForestThreatArmor
  /** Overland chase speed in metres per second. */
  speed: number
  /** Base integrity damage per successful attack (scaled by difficulty). */
  damage: number
  attackRange: number
  attackInterval: number
  /** Collision and hit sphere radius. */
  radius: number
  /** Real-world height in metres, used for aim points and rendering. */
  height: number
  /** Number of creatures spawned together around one pack anchor. */
  pack: number
  /** Flying threats cruise this many metres above the terrain. */
  hover?: number
  /** Armed vehicles stop at attackRange and fire shells at the player. */
  ranged?: boolean
  /** Shell travel speed in metres per second, used for time of flight. */
  shellSpeed?: number
  /** Blast radius within which a landed shell damages the player vehicle. */
  blastRadius?: number
  /** Turret traverse speed in rad/s relative to the hull; zero or absent keeps the turret fixed. */
  turretTraverse?: number
}

/** Aiming tolerance for a tank gun (about 1.7 degrees): the gunner waits for the turret to settle. */
export const forestTurretAimTolerance = 0.03

export const forestThreatSpecs: Record<ForestThreatKind, ForestThreatSpec> = {
  wolf: {
    id: 'wolf',
    label: 'Serigala',
    category: 'creature',
    health: 34,
    speed: 13.5,
    damage: 0.035,
    attackRange: 2.7,
    attackInterval: 0.95,
    radius: 0.9,
    height: 1.5,
    pack: 3,
  },
  bear: {
    id: 'bear',
    label: 'Beruang',
    category: 'creature',
    health: 105,
    speed: 9.4,
    damage: 0.085,
    attackRange: 3.3,
    attackInterval: 1.55,
    radius: 1.35,
    height: 2.2,
    pack: 1,
  },
  tiger: {
    id: 'tiger',
    label: 'Harimau Siberia',
    category: 'creature',
    health: 72,
    speed: 16.2,
    damage: 0.075,
    attackRange: 3.1,
    attackInterval: 1.15,
    radius: 1.15,
    height: 1.8,
    pack: 1,
  },
  zombie: {
    id: 'zombie',
    label: 'Zombie',
    category: 'creature',
    health: 52,
    speed: 4.8,
    damage: 0.045,
    attackRange: 2.5,
    attackInterval: 1.35,
    radius: 0.9,
    height: 1.9,
    pack: 3,
  },
  giant: {
    id: 'giant',
    label: 'Raksasa Rimba',
    category: 'creature',
    health: 340,
    speed: 5.6,
    damage: 0.17,
    attackRange: 5.4,
    attackInterval: 2.4,
    radius: 2.5,
    height: 5.6,
    pack: 1,
  },
  monster: {
    id: 'monster',
    label: 'Monster Rimba',
    category: 'creature',
    // A hulking clawed brute: slower than a bear, but far tougher and hits harder.
    health: 190,
    speed: 7,
    damage: 0.12,
    attackRange: 4,
    attackInterval: 1.85,
    radius: 1.85,
    height: 3.3,
    pack: 1,
  },
  reaper: {
    id: 'reaper',
    label: 'Malaikat Maut',
    category: 'creature',
    // A fast, relentless stalker whose scythe lands heavy, frequent blows.
    health: 96,
    speed: 11.6,
    damage: 0.105,
    attackRange: 3,
    attackInterval: 1.2,
    radius: 1.05,
    height: 2.35,
    pack: 1,
  },
  rhamph: {
    id: 'rhamph',
    label: 'Rhamphorhynchus',
    category: 'creature',
    // A swift winged reptile that shadows the vehicle from above and dives to strike.
    health: 44,
    speed: 19.5,
    damage: 0.045,
    attackRange: 3.4,
    attackInterval: 1.05,
    radius: 1.15,
    height: 1.15,
    pack: 2,
    hover: 5.4,
  },
  t90: {
    id: 't90',
    label: 'Tank T-90M3',
    category: 'vehicle',
    // Main battle tank: closes to cannon range, halts and shells the player.
    // Two 152 mm TOW warheads (2 x 250) are needed to knock it out; 25/30 mm
    // autocannon rounds deal two thirds damage, so a long burst is required.
    health: 500,
    armor: { rifle: 0, 'heavy-mg': 0, autocannon: 2 / 3, tow: 1, bomb: 1, ram: 0 },
    speed: 8.2,
    damage: 0.12,
    attackRange: 92,
    // 2A46M-5 carousel autoloader: about 7-8 s per round, so 7.5 s between shells.
    attackInterval: 7.5,
    radius: 3,
    height: 2.4,
    pack: 1,
    ranged: true,
    shellSpeed: 120,
    blastRadius: 3.8,
    // The turret slews on its ring like the player's Bradley instead of swinging the hull.
    // 2E42-2 stabilised ring: a full 360 degrees takes about 21 s (17 deg/s = 0.30 rad/s).
    turretTraverse: 0.3,
  },
  merkava: {
    id: 'merkava',
    label: 'Merkava Mark IV',
    category: 'vehicle',
    // Heavier, longer-ranged tank whose shells hit harder. Three TOW warheads
    // (3 x 250) are needed, and autocannon rounds only deal half damage.
    health: 750,
    armor: { rifle: 0, 'heavy-mg': 0, autocannon: 0.5, tow: 1, bomb: 1, ram: 0 },
    speed: 7.4,
    damage: 0.15,
    attackRange: 104,
    // Human loader feeding the 120 mm gun from the 10-round revolving magazine: about 7 s.
    attackInterval: 7,
    radius: 3.2,
    height: 3.2,
    pack: 1,
    ranged: true,
    shellSpeed: 135,
    blastRadius: 3.4,
    // Electric Elbit turret drive: a full 360 degrees takes about 12 s (30 deg/s = 0.52 rad/s).
    turretTraverse: 0.52,
  },
}

/**
 * Damage a weapon family actually deals to a threat. Creatures have no armour
 * and take the full hit; armoured vehicles scale it by their armour profile.
 * Omitting the weapon (scripted or test kills) bypasses armour.
 */
export function forestArmorDamage(spec: ForestThreatSpec, damage: number, weapon?: ForestArmorWeapon) {
  const base = Math.max(0, damage)
  if (!spec.armor || !weapon) return base
  return base * spec.armor[weapon]
}

export const forestThreatKinds = Object.keys(forestThreatSpecs) as ForestThreatKind[]

export const forestThreatModes: ForestThreatMode[] = ['creature', 'vehicle', 'mixed']

export interface ForestThreatModeSpec {
  id: ForestThreatMode
  label: string
  description: string
  /** Wording used in the wave-arrival HUD notice. */
  waveNotice: string
}

export const forestThreatModeSpecs: Record<ForestThreatMode, ForestThreatModeSpec> = {
  creature: {
    id: 'creature',
    label: 'Makhluk hidup',
    description: 'Serigala, harimau, zombie, monster, raksasa, dan rhamphorhynchus terbang',
    waveNotice: 'ancaman hutan mendekat',
  },
  vehicle: {
    id: 'vehicle',
    label: 'Kendaraan tempur',
    description: 'Tank T-90M3 dan Merkava Mark IV berlapis baja yang menembaki kendaraan Anda',
    waveNotice: 'kendaraan tempur mendekat',
  },
  mixed: {
    id: 'mixed',
    label: 'Campuran',
    description: 'Makhluk hidup dan kendaraan tempur menyerang bersama',
    waveNotice: 'ancaman hutan & kendaraan tempur mendekat',
  },
}

export const isForestThreatMode = (value: unknown): value is ForestThreatMode =>
  value === 'creature' || value === 'vehicle' || value === 'mixed'

export const isVehicleForestThreat = (kind: ForestThreatKind) =>
  forestThreatSpecs[kind].category === 'vehicle'

/** Points earned for eliminating each kind of forest threat. */
export const forestThreatPoints: Record<ForestThreatKind, number> = {
  wolf: 10,
  zombie: 15,
  tiger: 25,
  rhamph: 30,
  bear: 35,
  reaper: 45,
  monster: 55,
  t90: 60,
  merkava: 75,
  giant: 80,
}

/** Points required to call in an A-10 air strike from the forest HUD. */
export const forestAirSupportCost = 100

/** Points for restoring a fully damaged vehicle to full integrity (scaled by damage). */
export const forestRepairIntegrityCost = 60

/** Points for refilling an empty fuel tank to full (scaled by missing fuel). */
export const forestRepairFuelCost = 20

/**
 * Points needed to repair integrity and refill the tank in one visit to the
 * forest HUD. Scales with the missing integrity and fuel shown on the HUD
 * (whole percents, so a 100% meter never asks for points); 0 when both are full.
 */
export function forestRepairCost(integrity: number, fuel: number) {
  const damagePct = Math.round(Math.max(0, Math.min(1, Number.isFinite(integrity) ? integrity : 0)) * 100)
  const fuelPct = Math.round(Math.max(0, Math.min(1, Number.isFinite(fuel) ? fuel : 1)) * 100)
  const cost =
    (damagePct / 100) * forestRepairIntegrityCost + ((100 - fuelPct) / 100) * forestRepairFuelCost
  // Round up so a repair always costs at least one point when anything is missing,
  // while tolerating float noise such as 0.05 * 20 = 1.0000000000000002.
  return cost > 1e-6 ? Math.max(1, Math.ceil(cost - 1e-9)) : 0
}

/** Expensive TOW missiles in automatic mode are reserved for these targets. */
export const highValueForestThreatKinds = ['giant', 'monster', 'bear', 'tiger', 't90', 'merkava'] as const

export const isHighValueForestThreat = (kind: string | undefined) =>
  kind === 'giant' ||
  kind === 'monster' ||
  kind === 'bear' ||
  kind === 'tiger' ||
  kind === 't90' ||
  kind === 'merkava'

export const isForestThreatKind = (value: unknown): value is ForestThreatKind =>
  typeof value === 'string' && value in forestThreatSpecs

export type ForestThreatState = 'chase' | 'attack'

export interface ForestThreat {
  id: number
  kind: ForestThreatKind
  state: ForestThreatState
  x: number
  y: number
  z: number
  heading: number
  /** Turret yaw relative to the hull in rad, positive turns right like `heading`. */
  turretYaw: number
  speed: number
  vx: number
  vz: number
  health: number
  maxHealth: number
  cooldown: number
  /** Stable animation phase so individual creatures do not move in lockstep. */
  phase: number
}

export interface ForestThreatEvent {
  /** `deflected` marks a hit that bounced off vehicle armour without dealing damage. */
  type: 'wave' | 'attack' | 'hit' | 'killed' | 'deflected'
  kind?: ForestThreatKind
  id?: number
  x: number
  y: number
  z: number
  damage?: number
  /** Weapon family that resolved the hit, when known. */
  weapon?: ForestArmorWeapon
  wave?: number
  count?: number
  /** Points awarded to the player when this event is an elimination. */
  points?: number
  /** True for vehicle cannon shots that resolve when the shell lands. */
  ranged?: boolean
  /** Aim point of a ranged shot, in world coordinates. */
  targetX?: number
  targetZ?: number
  /** Blast radius within which a landed shell still hits the player vehicle. */
  blastRadius?: number
  /** Seconds the shell takes to reach its aim point. */
  travel?: number
}

export const forestBounds = { x: 2000, z: 2000 }
export const forestMissionSeconds = 300
export const maxForestThreats = 32
/** Armoured vehicles are far tougher than creatures, so fewer share the forest. */
export const maxVehicleThreats = 10
const maxWaveSize = 24

/** Radius in metres over which a TOW warhead's blast reaches beyond its target. */
export const forestTowBlastRadius = 9.5
/** Share of warhead damage passed to a threat at the centre of the blast. */
export const forestTowBlastCenter = 0.64
/** Share of warhead damage passed at the outer edge of the blast radius. */
export const forestTowBlastEdge = 0.14

/**
 * Fraction of TOW warhead damage felt at `distance` metres outside a threat's
 * body. The quadratic falloff keeps a pack around the target dangerous up close
 * while the blast thins out at the fringe.
 */
export function forestBlastFalloff(distance: number, radius = forestTowBlastRadius) {
  if (!(radius > 0) || !(distance < radius)) return 0
  const k = clamp(1 - Math.max(0, distance) / radius, 0, 1)
  return forestTowBlastEdge + (forestTowBlastCenter - forestTowBlastEdge) * k * k
}

// Each wave introduces more of the forest roster. Later waves keep growing
// until maxWaveSize, adding reinforcements from the escalation cycle.
const wavePatterns: ForestThreatKind[][] = [
  ['wolf', 'wolf', 'wolf', 'bear'],
  ['zombie', 'zombie', 'rhamph', 'wolf', 'reaper'],
  ['tiger', 'tiger', 'reaper', 'rhamph', 'wolf', 'bear'],
  ['giant', 'monster', 'reaper', 'tiger', 'rhamph', 'bear', 'wolf'],
  ['monster', 'monster', 'tiger', 'bear', 'reaper', 'rhamph', 'rhamph', 'zombie'],
  ['giant', 'monster', 'tiger', 'bear', 'reaper', 'rhamph', 'wolf', 'wolf', 'zombie'],
]

const escalationCycle: ForestThreatKind[] = [
  'wolf', 'reaper', 'zombie', 'tiger', 'monster', 'rhamph', 'bear', 'zombie', 'wolf', 'giant', 'reaper', 'monster', 'tiger', 'rhamph',
]

/** Largest number of threats allowed to share the forest at mission time t. */
export function forestThreatCap(elapsedSeconds: number, mode: ForestThreatMode = 'creature') {
  const progress = clamp(elapsedSeconds / forestMissionSeconds, 0, 1)
  if (mode === 'vehicle') return Math.round(3 + (maxVehicleThreats - 3) * progress)
  return Math.round(8 + (maxForestThreats - 8) * progress)
}

/** Seconds between waves; intervals shrink as the mission goes on. */
export function forestWaveInterval(elapsedSeconds: number) {
  const progress = clamp(elapsedSeconds / forestMissionSeconds, 0, 1)
  return Math.max(8, 24 - 16 * progress)
}

const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

function creatureWaveComposition(wave: number): ForestThreatKind[] {
  const index = Math.max(1, Math.floor(wave)) - 1
  if (index < wavePatterns.length) return [...wavePatterns[index]]
  const pattern = wavePatterns[index % wavePatterns.length]
  const target = Math.min(maxWaveSize, wavePatterns[wavePatterns.length - 1].length + (index + 1 - wavePatterns.length))
  const composition = [...pattern]
  for (let i = 0; composition.length < target; i++) {
    composition.push(escalationCycle[(index + i) % escalationCycle.length])
  }
  return composition
}

/** Vehicle-only waves grow from a pair of T-90s to a full armoured company. */
export function vehicleWaveComposition(wave: number): ForestThreatKind[] {
  const index = Math.max(1, Math.floor(wave)) - 1
  const size = Math.min(maxVehicleThreats, 2 + index)
  const composition: ForestThreatKind[] = []
  for (let i = 0; i < size; i++) {
    // The opening wave is all T-90s; Merkavas join from the second wave on.
    composition.push(i % 2 === 0 || index === 0 ? 't90' : 'merkava')
  }
  return composition
}

/** Mixed waves keep the creature growth curve but swap in tanks throughout. */
export function mixedWaveComposition(wave: number): ForestThreatKind[] {
  const composition = creatureWaveComposition(wave)
  const vehicles = Math.max(1, Math.floor(composition.length / 3))
  for (let i = 0; i < vehicles; i++) {
    const slot = composition.length - 2 - i * 2
    if (slot < 0) break
    composition[slot] = i % 2 === 0 ? 't90' : 'merkava'
  }
  return composition
}

export function waveComposition(wave: number, mode: ForestThreatMode = 'creature'): ForestThreatKind[] {
  if (mode === 'vehicle') return vehicleWaveComposition(wave)
  if (mode === 'mixed') return mixedWaveComposition(wave)
  return creatureWaveComposition(wave)
}

const restingHeight = (kind: ForestThreatKind, x: number, z: number) => {
  const ground = groundHeight(x, z)
  const hover = forestThreatSpecs[kind].hover
  return hover === undefined ? ground : ground + hover
}

/** Deterministic forest predator simulation: waves, packs, pursuit and melee attacks. */
export class ForestThreats {
  readonly list: ForestThreat[] = []
  kills = 0
  /** Points earned from eliminating threats during the current mission. */
  points = 0
  wave = 0
  elapsed = 0
  nextWave = 2.5
  mode: ForestThreatMode
  private nextId = 1
  private readonly seed: number
  private rng: () => number
  private damageScale: number

  constructor(seed = 0x51f0e57, damageScale = 1, mode: ForestThreatMode = 'creature') {
    this.seed = seed >>> 0
    this.rng = randomStream(this.seed)
    this.damageScale = Math.max(0.25, Math.min(2.5, damageScale))
    this.mode = isForestThreatMode(mode) ? mode : 'creature'
  }

  get count() {
    return this.list.length
  }

  /** Choose which threat roster future waves draw from. */
  setMode(mode: ForestThreatMode) {
    if (isForestThreatMode(mode)) this.mode = mode
  }

  /** Spawn one decorative predator for the landing scene without starting mission waves. */
  seedAmbient(kind: ForestThreatKind, x: number, z: number, heading: number) {
    const id = this.nextId++
    const threat: ForestThreat = {
      id,
      kind,
      state: 'chase',
      x,
      y: restingHeight(kind, x, z),
      z,
      heading,
      turretYaw: 0,
      speed: 0,
      vx: 0,
      vz: 0,
      health: forestThreatSpecs[kind].health,
      maxHealth: forestThreatSpecs[kind].health,
      cooldown: 0,
      phase: 0,
    }
    this.list.push(threat)
    return threat
  }

  /** Reset the wave schedule and optionally apply the difficulty and threat roster for the new mission. */
  reset(damageScale = this.damageScale, mode: ForestThreatMode = this.mode) {
    this.list.length = 0
    this.kills = 0
    this.points = 0
    this.wave = 0
    this.elapsed = 0
    this.nextWave = 2.5
    this.nextId = 1
    this.rng = randomStream(this.seed)
    this.damageScale = Math.max(0.25, Math.min(2.5, damageScale))
    this.mode = isForestThreatMode(mode) ? mode : 'creature'
  }

  /** Resolve a close-quarters vehicle impact using the same health/removal rules as gunfire. */
  ram(id: number, damage: number): ForestThreatEvent | null {
    return this.hit(id, damage, 'ram')
  }

  /** Discrete hit volumes consumed by the shared tracer sweep. */
  targets(): TracerTarget[] {
    return this.list.map((threat) => {
      const spec = forestThreatSpecs[threat.kind]
      return {
        kind: threat.kind,
        id: threat.id,
        x: threat.x,
        y: threat.y + spec.height * 0.55,
        z: threat.z,
        radius: spec.radius,
      }
    })
  }

  update(dt: number, player: { x: number; z: number }, allowWaves = true): ForestThreatEvent[] {
    const events: ForestThreatEvent[] = []
    if (!(dt > 0)) return events
    this.elapsed += dt
    if (allowWaves) {
      this.nextWave -= dt
      if (this.nextWave <= 0) {
        const cap = forestThreatCap(this.elapsed, this.mode)
        if (this.list.length < cap) {
          this.wave++
          const spawned = this.spawnWave(player, this.wave, cap)
          events.push({
            type: 'wave',
            wave: this.wave,
            count: spawned.length,
            x: player.x,
            y: 0,
            z: player.z,
          })
          this.nextWave = forestWaveInterval(this.elapsed)
        } else {
          this.nextWave = 4
        }
      }
    }

    for (const threat of this.list) {
      const spec = forestThreatSpecs[threat.kind]
      const flying = spec.hover !== undefined
      threat.cooldown = Math.max(0, threat.cooldown - dt)
      threat.phase += dt
      const dx = player.x - threat.x
      const dz = player.z - threat.z
      const distance = Math.hypot(dx, dz)
      const desired = distance > 0.001 ? Math.atan2(dx, -dz) : threat.heading
      // Armed vehicles keep their hull steady and slew the turret onto the player,
      // like the player's own turreted vehicles, instead of swinging the whole tank.
      const turretRate = spec.turretTraverse ?? 0
      let turretAimed = true
      const slewTurret = () => {
        if (turretRate <= 0) return
        const targetYaw = wrapAngle(desired - threat.heading)
        const limit = turretRate * dt
        threat.turretYaw = wrapAngle(
          threat.turretYaw + clamp(wrapAngle(targetYaw - threat.turretYaw), -limit, limit),
        )
        // A gunner cannot fire until the turret has settled on the target; the
        // reload clock keeps running independently while the turret slews.
        turretAimed = Math.abs(wrapAngle(targetYaw - threat.turretYaw)) <= forestTurretAimTolerance
      }
      if (distance <= spec.attackRange) {
        threat.state = 'attack'
        threat.speed = 0
        threat.vx = 0
        threat.vz = 0
        if (!spec.ranged && distance > 0.001) threat.heading = desired
        slewTurret()
        if (flying) threat.y = groundHeight(threat.x, threat.z) + spec.hover! * 0.3
        if (threat.cooldown <= 0 && turretAimed) {
          threat.cooldown = spec.attackInterval
          const event: ForestThreatEvent = {
            type: 'attack',
            kind: threat.kind,
            id: threat.id,
            x: threat.x,
            y: threat.y,
            z: threat.z,
            damage: spec.damage * this.damageScale,
          }
          if (spec.ranged) {
            // Tanks fire a shell at where the vehicle currently is; the shell
            // takes time to arrive, so a moving target can dodge the blast.
            event.ranged = true
            event.targetX = player.x
            event.targetZ = player.z
            event.blastRadius = spec.blastRadius ?? 4
            event.travel = Math.max(0.18, distance / (spec.shellSpeed ?? 150))
          }
          events.push(event)
        }
        continue
      }

      threat.state = 'chase'
      const turn = clamp(wrapAngle(desired - threat.heading), -3.2 * dt, 3.2 * dt)
      threat.heading = wrapAngle(threat.heading + turn)
      slewTurret()
      const close = distance < spec.attackRange * 1.7 ? 0.4 : 1
      threat.speed = spec.speed * close
      threat.vx = Math.sin(threat.heading) * threat.speed
      threat.vz = -Math.cos(threat.heading) * threat.speed

      // A light separation pass keeps packs from collapsing into one silhouette.
      // Flyers pass over the ground traffic instead of shoving it aside.
      let pushX = 0
      let pushZ = 0
      for (const other of this.list) {
        if (other === threat) continue
        const otherSpec = forestThreatSpecs[other.kind]
        if (flying || otherSpec.hover !== undefined) continue
        const ox = threat.x - other.x
        const oz = threat.z - other.z
        const min = spec.radius + otherSpec.radius
        const d2 = ox * ox + oz * oz
        if (d2 > 0.0001 && d2 < min * min) {
          const d = Math.sqrt(d2)
          const strength = (min - d) / min
          pushX += (ox / d) * strength * spec.speed * 0.7
          pushZ += (oz / d) * strength * spec.speed * 0.7
        }
      }

      threat.x = clamp(threat.x + (threat.vx + pushX) * dt, -forestBounds.x, forestBounds.x)
      threat.z = clamp(threat.z + (threat.vz + pushZ) * dt, -forestBounds.z, forestBounds.z)
      const ground = groundHeight(threat.x, threat.z)
      threat.y = flying
        ? ground + spec.hover! + Math.sin(threat.phase * 2.6 + threat.id) * 0.4
        : ground
    }
    return events
  }

  /**
   * Apply weapon damage to a threat. Armoured vehicles scale damage by the
   * attacking weapon family; rounds that cannot penetrate (rifle, heavy MG,
   * ramming) return a harmless `deflected` event and leave health untouched.
   * Omit `weapon` only for scripted or test kills that should bypass armour.
   */
  hit(id: number, damage: number, weapon?: ForestArmorWeapon): ForestThreatEvent | null {
    const index = this.list.findIndex((threat) => threat.id === id)
    if (index < 0) return null
    const threat = this.list[index]
    const spec = forestThreatSpecs[threat.kind]
    const x = threat.x
    const y = threat.y + spec.height * 0.55
    const z = threat.z
    const armored = spec.armor !== undefined && weapon !== undefined
    const effective = armored ? forestArmorDamage(spec, damage, weapon) : Math.max(1, damage)
    if (armored && !(effective > 0)) {
      return { type: 'deflected', kind: threat.kind, id: threat.id, x, y, z, damage: 0, weapon }
    }
    threat.health -= effective
    if (threat.health > 0) {
      return { type: 'hit', kind: threat.kind, id: threat.id, x, y, z, damage: effective, weapon }
    }
    this.list.splice(index, 1)
    this.kills++
    const points = forestThreatPoints[threat.kind]
    this.points += points
    return {
      type: 'killed',
      kind: threat.kind,
      id: threat.id,
      x,
      y,
      z,
      points,
      damage: effective,
      weapon,
    }
  }

  /** Spend earned points on a call-in; returns false when the balance is short. */
  spendPoints(cost: number): boolean {
    if (!(cost > 0) || this.points < cost) return false
    this.points -= cost
    return true
  }

  /**
   * Applies an area blast to every other threat inside `radius`, scaling damage
   * by each target's distance from the impact. It resolves with `weapon` (TOW
   * by default, or a bomb), so armoured vehicles use that weapon's multiplier.
   * Events are returned nearest first; `excludeId` skips the direct-hit target.
   */
  blast(
    x: number,
    z: number,
    radius: number,
    damage: number,
    excludeId = 0,
    weapon: ForestArmorWeapon = 'tow',
  ): ForestThreatEvent[] {
    const candidates: { threat: ForestThreat; distance: number }[] = []
    for (const threat of this.list) {
      if (threat.id === excludeId) continue
      const spec = forestThreatSpecs[threat.kind]
      const distance = Math.max(0, Math.hypot(threat.x - x, threat.z - z) - spec.radius)
      if (forestBlastFalloff(distance, radius) > 0) candidates.push({ threat, distance })
    }
    candidates.sort((a, b) => a.distance - b.distance || a.threat.id - b.threat.id)
    const events: ForestThreatEvent[] = []
    for (const { threat, distance } of candidates) {
      const event = this.hit(
        threat.id,
        damage * forestBlastFalloff(distance, radius),
        weapon,
      )
      if (event) events.push(event)
    }
    return events
  }

  private spawnWave(player: { x: number; z: number }, wave: number, cap: number) {
    const pattern = waveComposition(wave, this.mode)
    const spawned: ForestThreat[] = []
    const room = Math.min(cap, maxForestThreats) - this.list.length
    let placed = 0
    let lastKind: ForestThreatKind | null = null
    let anchor = { x: player.x, z: player.z }
    for (const kind of pattern) {
      if (placed >= room) break
      const spec = forestThreatSpecs[kind]
      if (kind !== lastKind || spec.pack === 1) {
        const point = this.spawnPoint(player)
        anchor = { x: point.x, z: point.z }
      }
      lastKind = kind
      const ring = placed > 0 ? (this.rng() - 0.5) * 6 : 0
      const x = clamp(anchor.x + ring, -forestBounds.x, forestBounds.x)
      const z = clamp(anchor.z + (placed > 0 ? (this.rng() - 0.5) * 6 : 0), -forestBounds.z, forestBounds.z)
      const threat: ForestThreat = {
        id: this.nextId++,
        kind,
        state: 'chase',
        x,
        y: restingHeight(kind, x, z),
        z,
        heading: Math.atan2(player.x - x, -(player.z - z)),
        turretYaw: 0,
        speed: 0,
        vx: 0,
        vz: 0,
        health: spec.health,
        maxHealth: spec.health,
        // Tanks take a beat to lay their gun on a freshly spotted target.
        cooldown: spec.ranged ? 1.4 + this.rng() * 1.2 : 0.2 + this.rng() * 0.5,
        phase: this.rng() * 10,
      }
      this.list.push(threat)
      spawned.push(threat)
      placed++
    }
    return spawned
  }

  private spawnPoint(player: { x: number; z: number }) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = this.rng() * Math.PI * 2
      const distance = 62 + this.rng() * 55
      const x = clamp(player.x + Math.sin(angle) * distance, -forestBounds.x, forestBounds.x)
      const z = clamp(player.z - Math.cos(angle) * distance, -forestBounds.z, forestBounds.z)
      if (Math.hypot(x - player.x, z - player.z) > 32) return { x, z }
    }
    const angle = this.rng() * Math.PI * 2
    return {
      x: clamp(player.x + Math.sin(angle) * 48, -forestBounds.x, forestBounds.x),
      z: clamp(player.z - Math.cos(angle) * 48, -forestBounds.z, forestBounds.z),
    }
  }
}
