import { clamp, randomStream } from './math.ts'
import { groundHeight } from './terrain.ts'
import type { TracerTarget } from './guns.ts'

export type ForestThreatKind = 'wolf' | 'bear' | 'tiger' | 'zombie' | 'giant' | 'monster' | 'reaper'

export interface ForestThreatSpec {
  id: ForestThreatKind
  label: string
  /** Health points; small-arms hits deal 2-4 points depending on calibre. */
  health: number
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
}

export const forestThreatSpecs: Record<ForestThreatKind, ForestThreatSpec> = {
  wolf: {
    id: 'wolf',
    label: 'Serigala',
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
}

export const forestThreatKinds = Object.keys(forestThreatSpecs) as ForestThreatKind[]

/** Points earned for eliminating each kind of forest threat. */
export const forestThreatPoints: Record<ForestThreatKind, number> = {
  wolf: 10,
  zombie: 15,
  tiger: 25,
  bear: 35,
  reaper: 45,
  monster: 55,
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
export const highValueForestThreatKinds = ['giant', 'monster', 'bear', 'tiger'] as const

export const isHighValueForestThreat = (kind: string | undefined) =>
  kind === 'giant' || kind === 'monster' || kind === 'bear' || kind === 'tiger'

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
  type: 'wave' | 'attack' | 'hit' | 'killed'
  kind?: ForestThreatKind
  id?: number
  x: number
  y: number
  z: number
  damage?: number
  wave?: number
  count?: number
  /** Points awarded to the player when this event is an elimination. */
  points?: number
}

export const forestBounds = { x: 2000, z: 2000 }
export const forestMissionSeconds = 300
export const maxForestThreats = 32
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
  ['zombie', 'zombie', 'wolf', 'wolf', 'reaper'],
  ['tiger', 'tiger', 'reaper', 'wolf', 'zombie', 'bear'],
  ['giant', 'monster', 'reaper', 'tiger', 'bear', 'wolf', 'zombie'],
  ['monster', 'monster', 'tiger', 'bear', 'reaper', 'wolf', 'wolf', 'zombie'],
  ['giant', 'monster', 'tiger', 'bear', 'reaper', 'wolf', 'wolf', 'zombie', 'zombie'],
]

const escalationCycle: ForestThreatKind[] = [
  'wolf', 'reaper', 'zombie', 'tiger', 'monster', 'bear', 'zombie', 'wolf', 'giant', 'reaper', 'monster', 'tiger',
]

/** Largest number of threats allowed to share the forest at mission time t. */
export function forestThreatCap(elapsedSeconds: number) {
  const progress = clamp(elapsedSeconds / forestMissionSeconds, 0, 1)
  return Math.round(8 + (maxForestThreats - 8) * progress)
}

/** Seconds between waves; intervals shrink as the mission goes on. */
export function forestWaveInterval(elapsedSeconds: number) {
  const progress = clamp(elapsedSeconds / forestMissionSeconds, 0, 1)
  return Math.max(8, 24 - 16 * progress)
}

const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

export function waveComposition(wave: number): ForestThreatKind[] {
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

/** Deterministic forest predator simulation: waves, packs, pursuit and melee attacks. */
export class ForestThreats {
  readonly list: ForestThreat[] = []
  kills = 0
  /** Points earned from eliminating threats during the current mission. */
  points = 0
  wave = 0
  elapsed = 0
  nextWave = 2.5
  private nextId = 1
  private readonly seed: number
  private rng: () => number
  private damageScale: number

  constructor(seed = 0x51f0e57, damageScale = 1) {
    this.seed = seed >>> 0
    this.rng = randomStream(this.seed)
    this.damageScale = Math.max(0.25, Math.min(2.5, damageScale))
  }

  get count() {
    return this.list.length
  }

  /** Spawn one decorative predator for the landing scene without starting mission waves. */
  seedAmbient(kind: ForestThreatKind, x: number, z: number, heading: number) {
    const id = this.nextId++
    const threat: ForestThreat = {
      id,
      kind,
      state: 'chase',
      x,
      y: groundHeight(x, z),
      z,
      heading,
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

  /** Reset the wave schedule and optionally apply the difficulty for the new mission. */
  reset(damageScale = this.damageScale) {
    this.list.length = 0
    this.kills = 0
    this.points = 0
    this.wave = 0
    this.elapsed = 0
    this.nextWave = 2.5
    this.nextId = 1
    this.rng = randomStream(this.seed)
    this.damageScale = Math.max(0.25, Math.min(2.5, damageScale))
  }

  /** Resolve a close-quarters vehicle impact using the same health/removal rules as gunfire. */
  ram(id: number, damage: number): ForestThreatEvent | null {
    return this.hit(id, damage)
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
        const cap = forestThreatCap(this.elapsed)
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
      threat.cooldown = Math.max(0, threat.cooldown - dt)
      threat.phase += dt
      const dx = player.x - threat.x
      const dz = player.z - threat.z
      const distance = Math.hypot(dx, dz)
      if (distance <= spec.attackRange) {
        threat.state = 'attack'
        threat.speed = 0
        threat.vx = 0
        threat.vz = 0
        if (distance > 0.001) threat.heading = Math.atan2(dx, -dz)
        if (threat.cooldown <= 0) {
          threat.cooldown = spec.attackInterval
          events.push({
            type: 'attack',
            kind: threat.kind,
            id: threat.id,
            x: threat.x,
            y: threat.y,
            z: threat.z,
            damage: spec.damage * this.damageScale,
          })
        }
        continue
      }

      threat.state = 'chase'
      const desired = Math.atan2(dx, -dz)
      const turn = clamp(wrapAngle(desired - threat.heading), -3.2 * dt, 3.2 * dt)
      threat.heading = wrapAngle(threat.heading + turn)
      const close = distance < spec.attackRange * 1.7 ? 0.4 : 1
      threat.speed = spec.speed * close
      threat.vx = Math.sin(threat.heading) * threat.speed
      threat.vz = -Math.cos(threat.heading) * threat.speed

      // A light separation pass keeps packs from collapsing into one silhouette.
      let pushX = 0
      let pushZ = 0
      for (const other of this.list) {
        if (other === threat) continue
        const ox = threat.x - other.x
        const oz = threat.z - other.z
        const min = spec.radius + forestThreatSpecs[other.kind].radius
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
      threat.y = groundHeight(threat.x, threat.z)
    }
    return events
  }

  hit(id: number, damage: number): ForestThreatEvent | null {
    const index = this.list.findIndex((threat) => threat.id === id)
    if (index < 0) return null
    const threat = this.list[index]
    const spec = forestThreatSpecs[threat.kind]
    threat.health -= Math.max(1, damage)
    if (threat.health > 0) {
      return {
        type: 'hit',
        kind: threat.kind,
        id: threat.id,
        x: threat.x,
        y: threat.y + spec.height * 0.55,
        z: threat.z,
        damage,
      }
    }
    this.list.splice(index, 1)
    this.kills++
    const points = forestThreatPoints[threat.kind]
    this.points += points
    return {
      type: 'killed',
      kind: threat.kind,
      id: threat.id,
      x: threat.x,
      y: threat.y + spec.height * 0.55,
      z: threat.z,
      points,
    }
  }

  /** Spend earned points on a call-in; returns false when the balance is short. */
  spendPoints(cost: number): boolean {
    if (!(cost > 0) || this.points < cost) return false
    this.points -= cost
    return true
  }

  /**
   * Applies a TOW blast to every other threat inside `radius`, scaling damage
   * by each creature's distance from the impact. Events are returned nearest
   * first; `excludeId` skips a target that already took the direct hit.
   */
  blast(x: number, z: number, radius: number, damage: number, excludeId = 0): ForestThreatEvent[] {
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
      const event = this.hit(threat.id, damage * forestBlastFalloff(distance, radius))
      if (event) events.push(event)
    }
    return events
  }

  private spawnWave(player: { x: number; z: number }, wave: number, cap: number) {
    const pattern = waveComposition(wave)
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
        y: groundHeight(x, z),
        z,
        heading: Math.atan2(player.x - x, -(player.z - z)),
        speed: 0,
        vx: 0,
        vz: 0,
        health: spec.health,
        maxHealth: spec.health,
        cooldown: 0.2 + this.rng() * 0.5,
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
