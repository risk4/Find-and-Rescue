import type { Sea } from '../ocean/spectrum.ts'
import type { TracerTarget } from '../simulation/guns.ts'
import { randomStream, TAU } from '../simulation/math.ts'
import type { Victim } from './rescue.ts'
import { pterosaurTargetParts } from './pterosaur-shape.ts'
import { difficultySettings, type Difficulty } from './difficulty.ts'

export {
  PTEROSAUR_WING_FLAP,
  PTEROSAUR_WING_PIVOT,
  pterosaurTargetParts,
  pterosaurVisibleSamples,
} from './pterosaur-shape.ts'

export type PterosaurState = 'roam' | 'dive' | 'strike' | 'retreat' | 'falling' | 'gone'
export type PterosaurTargetKind = 'victim' | 'boat' | 'helicopter'

export interface Pterosaur {
  readonly kind: 'pterosaur'
  readonly id: number
  x: number
  y: number
  z: number
  /** Complete world-space flight velocity, including vertical motion. */
  vx: number
  vy: number
  vz: number
  /** Navigation heading: zero points towards -Z, positive turns starboard. */
  heading: number
  speed: number
  state: PterosaurState
  stateTime: number
  targetKind: PterosaurTargetKind
  /** Victim index, or -1 while targeting a boat or helicopter. */
  targetIndex: number
  cruise: number
  /** Preferred level-flight airspeed. */
  cruiseSpeed: number
  health: number
  attackDelay: number
  attackCount: number
  wanderAngle: number
  wanderRadius: number
  homeX: number
  homeZ: number
  deadTime: number
  hitFlash: number
}

export type PterosaurEvent =
  | { type: 'threat'; pterosaur: number; target: PterosaurTargetKind; victim?: number }
  | { type: 'strike'; pterosaur: number; target: PterosaurTargetKind; victim?: number }
  | {
      type: 'attack'
      pterosaur: number
      target: PterosaurTargetKind
      victim?: number
      x: number
      z: number
    }
  | { type: 'wounded'; pterosaur: number; health: number }
  | { type: 'killed'; pterosaur: number; target: PterosaurTargetKind; victim?: number }

export interface PterosaurObserver {
  kind: 'boat' | 'helicopter'
  x: number
  z: number
  /** Absolute world height for the helicopter; ignored for boats. */
  y?: number
}

const ENGAGE_RANGE = 260
const DIVE_TIME = 2.3
const DIVE_MAX_TIME = 11
const STRIKE_TIME = 3.2
const RETREAT_TIME = 4.6
const DIVE_SPEED = 32
const STRIKE_SPEED = 42
const RETREAT_SPEED = 11
const AIR_ACCELERATION = 18
const AIR_DRAG = 7
const MIN_AIRSPEED = 7
/** Fraction of vertical speed traded for airspeed when climbing or diving. */
const SPEED_TRADE = 0.04
const MAX_HEALTH = 5

const angleLerp = (from: number, to: number, amount: number) => {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + delta * amount
}

type Point = { x: number; y: number; z: number }

/**
 * A small flock of pterosaurs that wheel over the rescue area. They alternate
 * between harassing swimmers and diving at the rescue boat or helicopter. A
 * telegraphing dive and the following strike are the states armed craft track.
 */
export class Pterosaurs {
  readonly pterosaurs: Pterosaur[] = []
  private readonly victims: Victim[]
  private readonly rand: () => number
  private readonly targetList: TracerTarget[] = []
  private clock = 0
  private elapsed = 0
  private extraSpawned = 0
  private readonly difficulty: Difficulty

  constructor(seed: number, victims: Victim[], count = 3, difficulty: Difficulty = 'standard') {
    this.difficulty = difficulty
    this.victims = victims
    this.rand = randomStream(seed)
    let centreX = 0
    let centreZ = 0
    for (const victim of victims) {
      centreX += victim.x
      centreZ += victim.z
    }
    if (victims.length) {
      centreX /= victims.length
      centreZ /= victims.length
    }
    for (let i = 0; i < count; i++) {
      const angle = this.rand() * TAU
      const radius = 70 + this.rand() * 110
      const x = centreX + Math.sin(angle) * radius
      const z = centreZ - Math.cos(angle) * radius
      const cruise = 16 + this.rand() * 13
      this.pterosaurs.push({
        kind: 'pterosaur',
        id: i,
        x,
        y: cruise + (this.rand() - 0.5) * 8,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        heading: Math.atan2(centreX - x, -(centreZ - z)) + (this.rand() - 0.5) * 0.8,
        speed: 8 + this.rand() * 2.6,
        state: 'roam',
        stateTime: 0,
        targetKind: 'victim',
        targetIndex: -1,
        cruise,
        cruiseSpeed: 11 + (cruise - 16) * 0.42,
        health: MAX_HEALTH,
        attackDelay: 8 + this.rand() * 8 + i * 2.5,
        attackCount: 0,
        wanderAngle: angle + Math.PI,
        wanderRadius: 55 + this.rand() * 65,
        homeX: centreX,
        homeZ: centreZ,
        deadTime: 0,
        hitFlash: 0,
      })
    }
  }

  /** Number of pterosaurs still flying or diving on the map. */
  get activeCount() {
    let count = 0
    for (const pterosaur of this.pterosaurs) {
      if (
        pterosaur.state === 'roam' ||
        pterosaur.state === 'dive' ||
        pterosaur.state === 'strike' ||
        pterosaur.state === 'retreat'
      )
        count++
    }
    return count
  }

  /** Diving or striking pterosaurs are an immediate threat to their target. */
  get threatCount() {
    let count = 0
    for (const pterosaur of this.pterosaurs) {
      if (pterosaur.state === 'dive' || pterosaur.state === 'strike') count++
    }
    return count
  }

  get targets(): readonly TracerTarget[] {
    return this.targetList
  }

  update(
    dt: number,
    observer: PterosaurObserver,
    sea: Pick<Sea, 'height'>,
  ): PterosaurEvent[] {
    const events: PterosaurEvent[] = []
    if (!(dt > 0)) {
      this.refreshTargets()
      return events
    }
    this.clock += dt
    this.elapsed += dt
    this.spawnEscalation(observer)
    for (const pterosaur of this.pterosaurs) {
      if (pterosaur.state !== 'falling' && pterosaur.state !== 'gone' && pterosaur.state !== 'retreat' && this.invalidTarget(pterosaur, observer)) {
        pterosaur.state = 'roam'
        pterosaur.stateTime = 0
        pterosaur.targetIndex = -1
        pterosaur.attackDelay = Math.min(pterosaur.attackDelay, 3)
      }
      pterosaur.hitFlash = Math.max(0, pterosaur.hitFlash - dt)
      if (pterosaur.state === 'gone') continue
      if (pterosaur.state === 'falling') {
        this.fall(pterosaur, dt, sea)
        continue
      }
      if (this.targetLost(pterosaur, observer)) {
        const target = this.targetPoint(pterosaur, observer, sea)
        if (pterosaur.state === 'dive' || pterosaur.state === 'strike') {
          this.startRetreat(pterosaur, target?.x ?? pterosaur.x, target?.z ?? pterosaur.z)
        }
      }
      if (pterosaur.state === 'roam') {
        this.roam(pterosaur, observer, dt, events)
      } else if (pterosaur.state === 'dive') {
        this.dive(pterosaur, observer, dt, sea, events)
      } else if (pterosaur.state === 'strike') {
        this.strike(pterosaur, observer, dt, sea, events)
      } else if (pterosaur.state === 'retreat') {
        this.retreat(pterosaur, observer, dt)
      }
      const floor = sea.height(pterosaur.x, pterosaur.z) + 1.4
      if (pterosaur.y < floor) {
        pterosaur.y = floor
        if (pterosaur.vy < 0) pterosaur.vy = 0
      }
    }
    this.refreshTargets()
    return events
  }

  private targetLost(pterosaur: Pterosaur, observer: PterosaurObserver) {
    if (pterosaur.targetKind === 'victim') {
      const victim = this.victims[pterosaur.targetIndex]
      return !victim || victim.saved || victim.lost
    }
    return pterosaur.targetKind !== observer.kind
  }

  private invalidTarget(pterosaur: Pterosaur, observer: PterosaurObserver) {
    if (pterosaur.targetKind === 'victim') {
      const victim = this.victims[pterosaur.targetIndex]
      return !victim || victim.saved || victim.lost
    }
    return pterosaur.targetKind !== observer.kind
  }

  private targetPoint(
    pterosaur: Pterosaur,
    observer: PterosaurObserver,
    sea: Pick<Sea, 'height'>,
  ): Point | null {
    if (pterosaur.targetKind === 'victim') {
      const victim = this.victims[pterosaur.targetIndex]
      if (!victim || victim.saved || victim.lost) return null
      return { x: victim.x, y: sea.height(victim.x, victim.z) + 1.5, z: victim.z }
    }
    if (pterosaur.targetKind !== observer.kind) return null
    const boat = observer.kind === 'boat'
    return {
      x: observer.x,
      y: boat
        ? sea.height(observer.x, observer.z) + 1.5
        : (observer.y ?? sea.height(observer.x, observer.z) + 16),
      z: observer.z,
    }
  }

  private roam(
    pterosaur: Pterosaur,
    observer: PterosaurObserver,
    dt: number,
    events: PterosaurEvent[],
  ) {
    pterosaur.stateTime += dt
    pterosaur.wanderAngle += dt * (0.16 + (pterosaur.id % 3) * 0.025)
    const targetX = pterosaur.homeX + Math.sin(pterosaur.wanderAngle) * pterosaur.wanderRadius
    const targetZ = pterosaur.homeZ - Math.cos(pterosaur.wanderAngle) * pterosaur.wanderRadius
    this.accelerate(pterosaur, this.trimSpeed(pterosaur.cruiseSpeed, pterosaur), dt)
    this.advance(
      pterosaur,
      targetX,
      pterosaur.cruise + Math.sin(this.clock * 0.9 + pterosaur.id * 1.7) * 2.2,
      targetZ,
      pterosaur.speed,
      dt,
      1.9,
    )

    const victimCandidates: number[] = []
    this.victims.forEach((victim, index) => {
      if (victim.saved || victim.lost) return
      if (Math.hypot(victim.x - pterosaur.x, victim.z - pterosaur.z) <= ENGAGE_RANGE)
        victimCandidates.push(index)
    })
    const craftDistance = Math.hypot(observer.x - pterosaur.x, observer.z - pterosaur.z)
    const craftInRange = craftDistance <= ENGAGE_RANGE
    if (victimCandidates.length === 0 && !craftInRange) return

    pterosaur.attackDelay -= dt * (this.difficulty === 'extreme' ? 1.35 : this.difficulty === 'relaxed' ? 0.78 : 1)
    if (pterosaur.attackDelay > 0) return

    // Alternate between swimmers and craft so both kinds of threat occur, then
    // fall back to whichever target class is still available.
    const preferCraft = pterosaur.id % 2 === 1
    let targetKind: PterosaurTargetKind
    let targetIndex = -1
    if (preferCraft && craftInRange) {
      targetKind = observer.kind
    } else if (victimCandidates.length) {
      targetKind = 'victim'
      targetIndex = victimCandidates[0]
      let nearest = Math.hypot(
        this.victims[targetIndex].x - pterosaur.x,
        this.victims[targetIndex].z - pterosaur.z,
      )
      for (const index of victimCandidates.slice(1)) {
        const d = Math.hypot(
          this.victims[index].x - pterosaur.x,
          this.victims[index].z - pterosaur.z,
        )
        if (d < nearest) {
          nearest = d
          targetIndex = index
        }
      }
    } else if (craftInRange) {
      targetKind = observer.kind
    } else {
      return
    }
    pterosaur.targetKind = targetKind
    pterosaur.targetIndex = targetIndex
    pterosaur.state = 'dive'
    pterosaur.stateTime = 0
    pterosaur.wanderAngle = this.rand() * TAU
    events.push({
      type: 'threat',
      pterosaur: pterosaur.id,
      target: targetKind,
      ...(targetKind === 'victim' ? { victim: targetIndex } : {}),
    })
  }

  private dive(
    pterosaur: Pterosaur,
    observer: PterosaurObserver,
    dt: number,
    sea: Pick<Sea, 'height'>,
    events: PterosaurEvent[],
  ) {
    const target = this.targetPoint(pterosaur, observer, sea)
    if (!target) {
      this.startRetreat(pterosaur, pterosaur.x, pterosaur.z - 1)
      return
    }
    pterosaur.stateTime += dt
    const progress = Math.min(1, pterosaur.stateTime / DIVE_TIME)
    pterosaur.wanderAngle += dt * (0.55 + pterosaur.id * 0.05)
    const radius = 16 - progress * 8
    this.accelerate(pterosaur, this.trimSpeed(DIVE_SPEED, pterosaur), dt, AIR_ACCELERATION * 1.2)
    this.advance(
      pterosaur,
      target.x + Math.sin(pterosaur.wanderAngle) * radius,
      target.y + 4.5 + (1 - progress) * 4.2,
      target.z - Math.cos(pterosaur.wanderAngle) * radius,
      pterosaur.speed,
      dt,
      3.4,
    )
    const horizontal = Math.hypot(pterosaur.x - target.x, pterosaur.z - target.z)
    const vertical = Math.abs(pterosaur.y - target.y)
    if (pterosaur.stateTime >= DIVE_TIME && horizontal <= 24 && vertical <= 16) {
      pterosaur.state = 'strike'
      pterosaur.stateTime = 0
      events.push({
        type: 'strike',
        pterosaur: pterosaur.id,
        target: pterosaur.targetKind,
        ...(pterosaur.targetKind === 'victim' ? { victim: pterosaur.targetIndex } : {}),
      })
    } else if (pterosaur.stateTime >= DIVE_MAX_TIME) {
      // A fast craft can keep running long enough to deny the strike.
      this.startRetreat(pterosaur, target.x, target.z)
    }
  }

  private strike(
    pterosaur: Pterosaur,
    observer: PterosaurObserver,
    dt: number,
    sea: Pick<Sea, 'height'>,
    events: PterosaurEvent[],
  ) {
    const target = this.targetPoint(pterosaur, observer, sea)
    if (!target) {
      this.startRetreat(pterosaur, pterosaur.x, pterosaur.z - 1)
      return
    }
    pterosaur.stateTime += dt
    this.accelerate(pterosaur, this.trimSpeed(STRIKE_SPEED, pterosaur), dt, AIR_ACCELERATION * 1.5)
    this.advance(pterosaur, target.x, target.y, target.z, pterosaur.speed, dt, 6)
    const horizontal = Math.hypot(pterosaur.x - target.x, pterosaur.z - target.z)
    const vertical = Math.abs(pterosaur.y - target.y)
    const contact =
      pterosaur.targetKind === 'victim'
        ? horizontal <= 2.5 && vertical <= 2.8
        : horizontal <= 3.8 && vertical <= 3.2
    if (contact) {
      events.push({
        type: 'attack',
        pterosaur: pterosaur.id,
        target: pterosaur.targetKind,
        ...(pterosaur.targetKind === 'victim' ? { victim: pterosaur.targetIndex } : {}),
        x: pterosaur.x,
        z: pterosaur.z,
      })
      pterosaur.attackCount++
      pterosaur.attackDelay = 15 + this.rand() * 9
      this.startRetreat(pterosaur, target.x, target.z)
    } else if (pterosaur.stateTime >= STRIKE_TIME) {
      pterosaur.attackCount++
      pterosaur.attackDelay = 14 + this.rand() * 8
      this.startRetreat(pterosaur, target.x, target.z)
    }
  }

  private retreat(
    pterosaur: Pterosaur,
    observer: PterosaurObserver,
    dt: number,
  ) {
    pterosaur.stateTime += dt
    const target =
      pterosaur.targetKind === 'victim'
        ? this.victims[pterosaur.targetIndex]
        : pterosaur.targetKind === observer.kind
          ? observer
          : null
    const awayX = pterosaur.x - (target?.x ?? pterosaur.x - Math.sin(pterosaur.heading))
    const awayZ = pterosaur.z - (target?.z ?? pterosaur.z + Math.cos(pterosaur.heading))
    const length = Math.hypot(awayX, awayZ) || 1
    this.accelerate(pterosaur, this.trimSpeed(RETREAT_SPEED, pterosaur), dt)
    this.advance(
      pterosaur,
      pterosaur.x + (awayX / length) * 60,
      pterosaur.cruise,
      pterosaur.z + (awayZ / length) * 60,
      pterosaur.speed,
      dt,
      2.2,
    )
    if (pterosaur.stateTime >= RETREAT_TIME) {
      pterosaur.state = 'roam'
      pterosaur.stateTime = 0
      pterosaur.targetIndex = -1
      pterosaur.attackDelay = 10 + this.rand() * 9
      pterosaur.wanderAngle = this.rand() * TAU
    }
  }

  // Climbing trades airspeed for height and a dive adds it back; this keeps a
  // wheeling flyer from teleporting between cruise, dive and strike speeds.
  private trimSpeed(base: number, pterosaur: Pterosaur) {
    const trade = Math.max(-0.45, Math.min(0.45, -pterosaur.vy * SPEED_TRADE))
    return Math.max(MIN_AIRSPEED, base * (1 + trade))
  }

  private accelerate(
    pterosaur: Pterosaur,
    target: number,
    dt: number,
    thrust = AIR_ACCELERATION,
  ) {
    const delta = target - pterosaur.speed
    const rate = delta > 0 ? thrust : AIR_DRAG
    pterosaur.speed += Math.sign(delta) * Math.min(Math.abs(delta), rate * dt)
  }

  private startRetreat(pterosaur: Pterosaur, fromX: number, fromZ: number) {
    const dx = pterosaur.x - fromX
    const dz = pterosaur.z - fromZ
    if (Math.hypot(dx, dz) > 0.01) pterosaur.heading = Math.atan2(dx, -dz)
    pterosaur.state = 'retreat'
    pterosaur.stateTime = 0
  }

  private advance(
    pterosaur: Pterosaur,
    targetX: number,
    targetY: number,
    targetZ: number,
    speed: number,
    dt: number,
    turnRate: number,
  ) {
    const oldX = pterosaur.x
    const oldY = pterosaur.y
    const oldZ = pterosaur.z
    const dx = targetX - pterosaur.x
    const dy = targetY - pterosaur.y
    const dz = targetZ - pterosaur.z
    const length = Math.hypot(dx, dy, dz)
    if (length > 0.001) {
      const step = Math.min(length, speed * dt)
      pterosaur.x += (dx / length) * step
      pterosaur.y += (dy / length) * step
      pterosaur.z += (dz / length) * step
      if (Math.hypot(dx, dz) > 0.001) {
        const heading = Math.atan2(dx, -dz)
        pterosaur.heading = angleLerp(
          pterosaur.heading,
          heading,
          1 - Math.exp(-turnRate * dt),
        )
      }
    }
    pterosaur.speed = speed
    pterosaur.vx = (pterosaur.x - oldX) / dt
    pterosaur.vy = (pterosaur.y - oldY) / dt
    pterosaur.vz = (pterosaur.z - oldZ) / dt
  }

  private fall(pterosaur: Pterosaur, dt: number, sea: Pick<Sea, 'height'>) {
    pterosaur.deadTime += dt
    pterosaur.vy -= 13 * dt
    pterosaur.vx *= Math.exp(-0.45 * dt)
    pterosaur.vz *= Math.exp(-0.45 * dt)
    pterosaur.x += pterosaur.vx * dt
    pterosaur.y += pterosaur.vy * dt
    pterosaur.z += pterosaur.vz * dt
    pterosaur.heading += dt * 3.4
    if (
      pterosaur.deadTime >= 4 ||
      pterosaur.y <= sea.height(pterosaur.x, pterosaur.z) + 0.2
    ) {
      pterosaur.state = 'gone'
      pterosaur.vx = pterosaur.vy = pterosaur.vz = 0
    }
  }

  private refreshTargets() {
    this.targetList.length = 0
    for (const pterosaur of this.pterosaurs) {
      if (
        pterosaur.state !== 'roam' &&
        pterosaur.state !== 'dive' &&
        pterosaur.state !== 'strike'
      )
        continue
      const sine = Math.sin(pterosaur.heading)
      const cosine = Math.cos(pterosaur.heading)
      for (const part of pterosaurTargetParts) {
        this.targetList.push({
          kind: 'pterosaur',
          id: pterosaur.id,
          x: pterosaur.x + part.localX * cosine - part.localZ * sine,
          y: pterosaur.y + part.localY,
          z: pterosaur.z + part.localX * sine + part.localZ * cosine,
          radius: part.radius,
        })
      }
    }
  }

  private spawnEscalation(observer: PterosaurObserver) {
    const { pterosaurInterval: interval, pterosaurCap: cap } = difficultySettings[this.difficulty]
    const desired = Math.min(cap, Math.floor(this.elapsed / interval))
    while (this.extraSpawned < desired) {
      const id = this.pterosaurs.length
      const angle = this.rand() * TAU
      const radius = 90 + this.rand() * 65
      const x = observer.x + Math.sin(angle) * radius
      const z = observer.z - Math.cos(angle) * radius
      const cruise = 19 + this.rand() * 9
      this.pterosaurs.push({
        kind: 'pterosaur', id, x, y: cruise, z, vx: 0, vy: 0, vz: 0,
        heading: Math.atan2(observer.x - x, -(observer.z - z)),
        speed: 8.5 + this.rand() * 2, state: 'roam', stateTime: 0,
        // Reinforcements hunt the active rescue craft directly, so late-mission
        // pressure on both the boat and the helicopter keeps climbing.
        targetKind: observer.kind,
        targetIndex: -1,
        cruise, cruiseSpeed: 12, health: MAX_HEALTH,
        attackDelay: 4 + this.rand() * 5, attackCount: 0,
        wanderAngle: angle + Math.PI, wanderRadius: 55 + this.rand() * 40,
        homeX: observer.x, homeZ: observer.z, deadTime: 0, hitFlash: 0,
      })
      this.extraSpawned++
    }
  }

  /** Apply ballistic damage. Returns an event for HUD and audio feedback. */
  hit(id: number, damage = 1): PterosaurEvent | null {
    const pterosaur = this.pterosaurs.find((candidate) => candidate.id === id)
    if (
      !pterosaur ||
      pterosaur.state === 'falling' ||
      pterosaur.state === 'gone' ||
      pterosaur.state === 'retreat'
    ) {
      return null
    }
    pterosaur.health = Math.max(0, pterosaur.health - damage)
    pterosaur.hitFlash = 0.34
    if (pterosaur.health <= 0) {
      pterosaur.state = 'falling'
      pterosaur.deadTime = 0
      pterosaur.vy = Math.min(0, pterosaur.vy) - 3
      // Remove every body part immediately so rounds already in flight cannot
      // report a second hit on the same falling pterosaur.
      for (let i = this.targetList.length - 1; i >= 0; i--) {
        if (this.targetList[i].kind === 'pterosaur' && this.targetList[i].id === id) {
          this.targetList.splice(i, 1)
        }
      }
      return {
        type: 'killed',
        pterosaur: pterosaur.id,
        target: pterosaur.targetKind,
        ...(pterosaur.targetKind === 'victim' ? { victim: pterosaur.targetIndex } : {}),
      }
    }
    return { type: 'wounded', pterosaur: pterosaur.id, health: pterosaur.health }
  }
}
