import type { Sea } from '../ocean/spectrum.ts'
import type { TracerTarget } from '../simulation/guns.ts'
import { randomStream, TAU } from '../simulation/math.ts'
import type { Victim } from './rescue.ts'
import { sharkTargetParts } from './shark-shape.ts'
import { difficultySettings, type Difficulty } from './difficulty.ts'

export {
  SHARK_DORSAL_TIP,
  sharkTargetParts,
  sharkVisibleSamples,
} from './shark-shape.ts'

export type SharkState = 'circle' | 'windup' | 'lunge' | 'repel' | 'flee' | 'dead' | 'gone'

export interface Shark {
  readonly kind: 'shark'
  readonly id: number
  victim: number
  x: number
  z: number
  /** Navigation heading: zero points towards -Z, positive turns starboard. */
  heading: number
  speed: number
  state: SharkState
  stateTime: number
  orbitAngle: number
  orbitRate: number
  orbitRadius: number
  attackDelay: number
  attackCount: number
  health: number
  /** 0 = submerged fin, 1 = body breaking the surface. */
  surface: number
  deadTime: number
  hitFlash: number
}

export type SharkEvent =
  | { type: 'threat'; shark: number; victim: number }
  | { type: 'lunge'; shark: number; victim: number }
  | { type: 'bite'; shark: number; victim: number }
  | { type: 'wounded'; shark: number; victim: number; health: number }
  | { type: 'killed'; shark: number; victim: number }

export interface SharkObserver {
  x: number
  z: number
}

const ENGAGE_RANGE = 165
const REPEL_RANGE = 28
const WINDUP_TIME = 2.6
const LUNGE_TIME = 3
const MAX_HEALTH = 4

/** Shared body lift for the simulation and procedural renderer. */
export function sharkLift(
  shark: Pick<Shark, 'state' | 'surface' | 'stateTime' | 'deadTime'>,
) {
  let lift = -0.34 + shark.surface * 0.55
  if (shark.state === 'dead') lift -= Math.max(0, shark.deadTime - 2) * 0.42
  else if (shark.state === 'lunge') {
    lift += Math.sin(Math.min(1, shark.stateTime / 0.7) * Math.PI) * 0.18
  }
  return lift
}

const angleLerp = (from: number, to: number, amount: number) => {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + delta * amount
}

const distance = (ax: number, az: number, bx: number, bz: number) =>
  Math.hypot(ax - bx, az - bz)

// One shark stalks each unsaved survivor. It circles at a visible distance,
// telegraphs a lunge, and only claims the swimmer if the rescue craft stays
// away. Approaching the victim makes even an unarmed rescue craft drive the
// shark back; armed models can kill it from farther away.
export class Sharks {
  readonly sharks: Shark[] = []
  private readonly victims: Victim[]
  private readonly rand: () => number
  private readonly targetList: TracerTarget[] = []
  private clock = 0
  private elapsed = 0
  private extraSpawned = 0
  private readonly difficulty: Difficulty

  constructor(seed: number, victims: Victim[], difficulty: Difficulty = 'standard') {
    this.difficulty = difficulty
    this.victims = victims
    this.rand = randomStream(seed)
    for (let i = 0; i < victims.length; i++) {
      const victim = victims[i]
      const angle = this.rand() * TAU
      const radius = 18 + this.rand() * 12
      const x = victim.x + Math.sin(angle) * radius
      const z = victim.z - Math.cos(angle) * radius
      this.sharks.push({
        kind: 'shark',
        id: i,
        victim: i,
        x,
        z,
        heading: Math.atan2(victim.x - x, -(victim.z - z)),
        speed: 4.4 + this.rand() * 1.5,
        state: 'circle',
        stateTime: 0,
        orbitAngle: angle,
        orbitRate: (0.15 + this.rand() * 0.08) * (this.rand() < 0.5 ? -1 : 1),
        orbitRadius: radius,
        attackDelay: 24 + this.rand() * 18,
        attackCount: 0,
        health: MAX_HEALTH,
        surface: 0.15,
        deadTime: 0,
        hitFlash: 0,
      })
    }
  }

  /** Number of living sharks, including those circling or retreating. */
  get activeCount() {
    let count = 0
    for (const shark of this.sharks) {
      if (
        shark.state === 'circle' ||
        shark.state === 'windup' ||
        shark.state === 'lunge' ||
        shark.state === 'repel'
      )
        count++
    }
    return count
  }

  /** Sharks that are actively winding up or attacking a swimmer. */
  get threatCount() {
    let count = 0
    for (const shark of this.sharks) {
      if (shark.state === 'windup' || shark.state === 'lunge') count++
    }
    return count
  }

  get targets(): readonly TracerTarget[] {
    return this.targetList
  }

  update(dt: number, observer: SharkObserver, sea: Pick<Sea, 'height'>): SharkEvent[] {
    const events: SharkEvent[] = []
    if (!(dt > 0)) {
      this.refreshTargets(sea)
      return events
    }
    this.clock += dt
    this.elapsed += dt
    this.spawnEscalation()
    for (const shark of this.sharks) {
      shark.hitFlash = Math.max(0, shark.hitFlash - dt)
      const victim = this.victims[shark.victim]
      if (shark.state === 'gone') continue
      if (shark.state === 'dead') {
        shark.deadTime += dt
        shark.surface = Math.max(0, 0.78 - shark.deadTime * 0.24)
        if (shark.deadTime >= 5) shark.state = 'gone'
        continue
      }
      if (victim.saved || victim.lost) {
        const alternative = this.victims.findIndex((candidate) => !candidate.saved && !candidate.lost)
        if (alternative >= 0) {
          shark.victim = alternative
          shark.state = 'circle'
          shark.stateTime = 0
          shark.surface = Math.min(shark.surface, 0.32)
          shark.attackDelay = 7 + this.rand() * 8
        } else {
          if (shark.state !== 'flee') {
            shark.state = 'flee'
            shark.stateTime = 0
          }
          this.flee(shark, victim, dt)
          continue
        }
      }

      const craftDistance = distance(observer.x, observer.z, victim.x, victim.z)
      if (shark.state === 'circle') {
        this.circle(shark, victim, dt, craftDistance, events)
      } else if (shark.state === 'windup') {
        this.windup(shark, victim, dt, craftDistance, events)
      } else if (shark.state === 'lunge') {
        this.lunge(shark, victim, dt, craftDistance, events)
      } else if (shark.state === 'repel') {
        this.repel(shark, victim, observer, dt)
      } else if (shark.state === 'flee') {
        this.flee(shark, victim, dt)
      }
    }
    this.refreshTargets(sea)
    return events
  }

  private circle(
    shark: Shark,
    victim: Victim,
    dt: number,
    craftDistance: number,
    events: SharkEvent[],
  ) {
    if (craftDistance <= REPEL_RANGE) {
      this.startRepel(shark)
      return
    }
    shark.stateTime += dt
    shark.surface += (0.32 - shark.surface) * Math.min(1, dt * 2.4)
    shark.orbitAngle += shark.orbitRate * dt
    const radius = shark.orbitRadius + Math.sin(this.clock * 0.55 + shark.id * 1.7) * 2.4
    const desiredX = victim.x + Math.sin(shark.orbitAngle) * radius
    const desiredZ = victim.z - Math.cos(shark.orbitAngle) * radius
    this.steer(shark, desiredX, desiredZ, shark.speed, dt)
    if (craftDistance < ENGAGE_RANGE) {
      const aggression = this.difficulty === 'extreme' ? 1.35 : this.difficulty === 'relaxed' ? 0.78 : 1
      shark.attackDelay -= dt * aggression
    }
    if (shark.attackDelay <= 0 && craftDistance < ENGAGE_RANGE) {
      shark.state = 'windup'
      shark.stateTime = 0
      shark.orbitRadius = Math.min(shark.orbitRadius, 15)
      events.push({ type: 'threat', shark: shark.id, victim: shark.victim })
    }
  }

  private windup(
    shark: Shark,
    victim: Victim,
    dt: number,
    craftDistance: number,
    events: SharkEvent[],
  ) {
    shark.stateTime += dt
    shark.surface += (0.42 - shark.surface) * Math.min(1, dt * 2.6)
    if (craftDistance <= REPEL_RANGE) {
      this.startRepel(shark)
      return
    }
    const progress = Math.min(1, shark.stateTime / WINDUP_TIME)
    shark.orbitAngle += shark.orbitRate * dt * 1.7
    const radius = shark.orbitRadius + (7 - shark.orbitRadius) * progress
    const desiredX = victim.x + Math.sin(shark.orbitAngle) * radius
    const desiredZ = victim.z - Math.cos(shark.orbitAngle) * radius
    this.steer(shark, desiredX, desiredZ, shark.speed + 0.8, dt)
    if (shark.stateTime >= WINDUP_TIME) {
      shark.state = 'lunge'
      shark.stateTime = 0
      events.push({ type: 'lunge', shark: shark.id, victim: shark.victim })
    }
  }

  private lunge(
    shark: Shark,
    victim: Victim,
    dt: number,
    craftDistance: number,
    events: SharkEvent[],
  ) {
    shark.stateTime += dt
    shark.surface += (1 - shark.surface) * Math.min(1, dt * 6)
    if (craftDistance <= REPEL_RANGE) {
      this.startRepel(shark)
      return
    }
    this.steer(shark, victim.x, victim.z, 13 + shark.id * 0.35, dt)
    if (distance(shark.x, shark.z, victim.x, victim.z) <= 2.1) {
      shark.state = 'flee'
      shark.stateTime = 0
      events.push({ type: 'bite', shark: shark.id, victim: shark.victim })
    } else if (shark.stateTime >= LUNGE_TIME) {
      this.resetCircle(shark, 11 + this.rand() * 7)
    }
  }

  private startRepel(shark: Shark) {
    if (shark.state === 'repel') return
    shark.state = 'repel'
    shark.stateTime = 0
    shark.surface = Math.min(shark.surface, 0.22)
    shark.attackCount++
  }

  private repel(shark: Shark, victim: Victim, observer: SharkObserver, dt: number) {
    shark.stateTime += dt
    shark.surface += (0.08 - shark.surface) * Math.min(1, dt * 2.2)

    // Move away from both the swimmer and the nearby craft. This makes the
    // defensive response visible instead of merely pausing the attack timer.
    const victimX = shark.x - victim.x
    const victimZ = shark.z - victim.z
    const victimLength = Math.hypot(victimX, victimZ) || 1
    const craftX = shark.x - observer.x
    const craftZ = shark.z - observer.z
    const craftLength = Math.hypot(craftX, craftZ) || 1
    let awayX = (victimX / victimLength) * 1.35 + (craftX / craftLength) * 0.9
    let awayZ = (victimZ / victimLength) * 1.35 + (craftZ / craftLength) * 0.9
    const awayLength = Math.hypot(awayX, awayZ)
    if (awayLength < 0.001) {
      awayX = victimX / victimLength
      awayZ = victimZ / victimLength
    } else {
      awayX /= awayLength
      awayZ /= awayLength
    }
    this.steer(shark, shark.x + awayX * 30, shark.z + awayZ * 30, 7.5, dt)

    if (shark.stateTime >= 3.2) {
      const radius = distance(shark.x, shark.z, victim.x, victim.z)
      shark.state = 'circle'
      shark.stateTime = 0
      shark.surface = 0.24
      shark.orbitRadius = Math.max(30, radius + 8)
      shark.attackDelay = 14 + this.rand() * 8
    }
  }

  private flee(shark: Shark, victim: Victim, dt: number) {
    shark.stateTime += dt
    shark.surface += (0 - shark.surface) * Math.min(1, dt * 1.6)
    const dx = shark.x - victim.x
    const dz = shark.z - victim.z
    const length = Math.hypot(dx, dz) || 1
    this.steer(
      shark,
      shark.x + (dx / length) * 30,
      shark.z + (dz / length) * 30,
      9,
      dt,
    )
    if (shark.stateTime >= 5.5) shark.state = 'gone'
  }

  private resetCircle(shark: Shark, delay: number) {
    shark.state = 'circle'
    shark.stateTime = 0
    shark.surface = 0.32
    shark.orbitRadius = 13 + this.rand() * 6
    shark.attackDelay = delay + this.rand() * 5
    shark.attackCount++
  }

  private steer(shark: Shark, targetX: number, targetZ: number, speed: number, dt: number) {
    const dx = targetX - shark.x
    const dz = targetZ - shark.z
    const length = Math.hypot(dx, dz)
    if (length < 0.001) return
    const step = Math.min(length, speed * dt)
    shark.x += (dx / length) * step
    shark.z += (dz / length) * step
    const heading = Math.atan2(dx, -dz)
    shark.heading = angleLerp(shark.heading, heading, 1 - Math.exp(-4.2 * dt))
  }

  private refreshTargets(sea: Pick<Sea, 'height'>) {
    this.targetList.length = 0
    for (const shark of this.sharks) {
      if (
        shark.state !== 'circle' &&
        shark.state !== 'windup' &&
        shark.state !== 'lunge' &&
        shark.state !== 'repel'
      )
        continue
      const victim = this.victims[shark.victim]
      if (victim.saved || victim.lost) continue
      const baseY = sea.height(shark.x, shark.z) + sharkLift(shark)
      const sine = Math.sin(shark.heading)
      const cosine = Math.cos(shark.heading)
      for (const part of sharkTargetParts) {
        // The shark's local +Z axis points backwards, opposite its heading.
        // Local X is needed for the paired pectoral fins.
        this.targetList.push({
          kind: 'shark',
          id: shark.id,
          x: shark.x + part.localX * cosine - part.localZ * sine,
          y: baseY + part.localY,
          z: shark.z + part.localX * sine + part.localZ * cosine,
          radius: part.radius,
        })
      }
    }
  }

  // Add a distinct hunter for each surviving swimmer at later mission stages.
  // The cap keeps long missions challenging without creating an unbounded school.
  private spawnEscalation() {
    const { sharkInterval: interval, sharkCap: cap } = difficultySettings[this.difficulty]
    const desired = Math.min(cap, Math.floor(this.elapsed / interval))
    while (this.extraSpawned < desired) {
      const id = this.sharks.length
      const living = this.victims.map((victim, index) => ({ victim, index })).filter(({ victim }) => !victim.saved && !victim.lost)
      const victimIndex = living.length ? living[this.extraSpawned % living.length].index : this.extraSpawned % this.victims.length
      const victim = this.victims[victimIndex]
      const angle = this.rand() * TAU
      const radius = 25 + this.rand() * 15
      const x = victim.x + Math.sin(angle) * radius
      const z = victim.z - Math.cos(angle) * radius
      this.sharks.push({
        kind: 'shark', id, victim: victimIndex, x, z,
        heading: Math.atan2(victim.x - x, -(victim.z - z)),
        speed: 4.8 + this.rand() * 1.4, state: 'circle', stateTime: 0,
        orbitAngle: angle, orbitRate: (0.19 + this.rand() * 0.08) * (this.rand() < 0.5 ? -1 : 1),
        orbitRadius: radius, attackDelay: 8 + this.rand() * 8, attackCount: 0,
        health: MAX_HEALTH, surface: 0.18, deadTime: 0, hitFlash: 0,
      })
      this.extraSpawned++
    }
  }

  /** Whether an identified shark can be engaged by the automatic torpedo. */
  isAlive(id: number) {
    const shark = this.sharks.find((candidate) => candidate.id === id)
    return !!shark && !['dead', 'gone', 'flee'].includes(shark.state)
  }

  /** Apply ballistic damage. Returns an event for HUD and audio feedback. */
  hit(id: number, damage = 1): SharkEvent | null {
    const shark = this.sharks.find((candidate) => candidate.id === id)
    if (!shark || shark.state === 'dead' || shark.state === 'gone' || shark.state === 'flee') {
      return null
    }
    shark.health = Math.max(0, shark.health - damage)
    shark.hitFlash = 0.42
    if (shark.health <= 0) {
      shark.state = 'dead'
      shark.deadTime = 0
      shark.surface = 0.78
      // Remove every body part immediately so rounds already in flight cannot
      // report a second hit on the same dead shark during this simulation pass.
      for (let i = this.targetList.length - 1; i >= 0; i--) {
        if (this.targetList[i].id === id) this.targetList.splice(i, 1)
      }
      return { type: 'killed', shark: shark.id, victim: shark.victim }
    }
    return { type: 'wounded', shark: shark.id, victim: shark.victim, health: shark.health }
  }
}
