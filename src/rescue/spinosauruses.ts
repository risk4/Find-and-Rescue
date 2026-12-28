import type { Sea } from '../ocean/spectrum.ts'
import type { TracerTarget } from '../simulation/guns.ts'
import { randomStream, TAU } from '../simulation/math.ts'
import type { Victim } from './rescue.ts'
import { spinosaurusTargetParts } from './spinosaurus-shape.ts'
import { difficultySettings, type Difficulty } from './difficulty.ts'

export {
  SPINOSAURUS_SAIL_PEAK,
  spinosaurusTargetParts,
  spinosaurusVisibleSamples,
} from './spinosaurus-shape.ts'

export type SpinosaurusState = 'swim' | 'charge' | 'retreat' | 'dead' | 'gone'
export type SpinosaurusTargetKind = 'victim' | 'boat'

export interface Spinosaurus {
  readonly kind: 'spinosaurus'
  readonly id: number
  x: number
  z: number
  vx: number
  vz: number
  /** Navigation heading: zero points towards -Z, positive turns starboard. */
  heading: number
  /** Current swimming speed in metres per second. */
  speed: number
  baseSpeed: number
  /** Smoothed world waterline height; the body heaves with the waves. */
  heave: number
  /** Vertical heave velocity for the buoyancy spring. */
  heaveVelocity: number
  state: SpinosaurusState
  stateTime: number
  targetKind: SpinosaurusTargetKind
  /** Victim index, or -1 while targeting the boat or patrolling. */
  targetIndex: number
  health: number
  attackCount: number
  deadTime: number
  hitFlash: number
}

export type SpinosaurusEvent =
  | { type: 'threat'; spinosaurus: number; target: SpinosaurusTargetKind; victim?: number }
  | {
      type: 'attack'
      spinosaurus: number
      target: SpinosaurusTargetKind
      victim?: number
      x: number
      z: number
    }
  | { type: 'wounded'; spinosaurus: number; health: number }
  | { type: 'killed'; spinosaurus: number; target: SpinosaurusTargetKind; victim?: number }

export interface SpinosaurusObserver {
  /** Spinosaurus only targets boats; a helicopter observer is ignored. */
  kind: 'boat' | 'helicopter'
  x: number
  z: number
}

const CHARGE_TRIGGER_VICTIM = 55
const CHARGE_TRIGGER_BOAT = 85
const CONTACT_VICTIM = 2.8
const CONTACT_BOAT = 5.5
const CHARGE_TIME = 8.5
const RETREAT_TIME = 4.8
const CHARGE_SPEED = 11.5
const RETREAT_SPEED = 5
const MAX_HEALTH = 10
// Water drag dominates a low-power swimmer, so speed changes are gradual.
const ACCELERATION = 4.6
const DRAG = 6.2
const HEAVE_STIFFNESS = 30
const HEAVE_DAMPING = 10.5

const angleLerp = (from: number, to: number, amount: number) => {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + delta * amount
}

/** Shared body lift for the simulation and procedural renderer. */
export function spinosaurusLift(
  spinosaurus: Pick<Spinosaurus, 'state' | 'stateTime' | 'deadTime'>,
) {
  let lift = 0
  if (spinosaurus.state === 'charge') {
    lift += 0.14 + Math.sin(Math.min(1, spinosaurus.stateTime / 0.7) * Math.PI) * 0.12
  } else if (spinosaurus.state === 'dead') {
    lift -= Math.min(2.2, Math.max(0, spinosaurus.deadTime) * 0.5)
  }
  return lift
}

/**
 * Two large sail-backed swimmers hunt the rescue area. They cruise toward an
 * unsaved survivor or the active boat, telegraph a faster charge, and then
 * either strike or retreat to choose another target. Helicopters are not
 * targeted by Spinosaurus, but can still shoot them from the air.
 */
export class Spinosauruses {
  readonly spinosauruses: Spinosaurus[] = []
  private readonly victims: Victim[]
  private readonly rand: () => number
  private readonly targetList: TracerTarget[] = []
  private clock = 0
  private elapsed = 0
  private extraSpawned = 0
  private readonly difficulty: Difficulty

  constructor(seed: number, victims: Victim[], count = 2, difficulty: Difficulty = 'standard') {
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
      const radius = 150 + this.rand() * 120
      const x = centreX + Math.sin(angle) * radius
      const z = centreZ - Math.cos(angle) * radius
      const baseSpeed = 5.2 + this.rand() * 1.3
      const targetKind: SpinosaurusTargetKind =
        i % 2 === 1 && victims.length > 0 ? 'boat' : 'victim'
      this.spinosauruses.push({
        kind: 'spinosaurus',
        id: i,
        x,
        z,
        vx: 0,
        vz: 0,
        heading: Math.atan2(centreX - x, -(centreZ - z)) + (this.rand() - 0.5) * 0.7,
        speed: baseSpeed,
        baseSpeed,
        heave: 0,
        heaveVelocity: 0,
        state: 'swim',
        stateTime: 0,
        targetKind,
        targetIndex: victims.length ? i % victims.length : -1,
        health: MAX_HEALTH,
        attackCount: 0,
        deadTime: 0,
        hitFlash: 0,
      })
    }
  }

  /** Living Spinosauruses, including those still cruising or retreating. */
  get activeCount() {
    let count = 0
    for (const spinosaurus of this.spinosauruses) {
      if (
        spinosaurus.state === 'swim' ||
        spinosaurus.state === 'charge' ||
        spinosaurus.state === 'retreat'
      )
        count++
    }
    return count
  }

  /** Charging Spinosauruses currently closing on a victim or boat. */
  get threatCount() {
    let count = 0
    for (const spinosaurus of this.spinosauruses) {
      if (spinosaurus.state === 'charge') count++
    }
    return count
  }

  get targets(): readonly TracerTarget[] {
    return this.targetList
  }

  update(
    dt: number,
    observer: SpinosaurusObserver,
    sea: Pick<Sea, 'height'>,
  ): SpinosaurusEvent[] {
    const events: SpinosaurusEvent[] = []
    if (!(dt > 0)) {
      this.refreshTargets(sea)
      return events
    }
    this.clock += dt
    this.elapsed += dt
    this.spawnEscalation(observer)
    for (const spinosaurus of this.spinosauruses) {
      spinosaurus.hitFlash = Math.max(0, spinosaurus.hitFlash - dt)
      if (spinosaurus.state === 'gone') continue
      if (spinosaurus.state === 'dead') {
        spinosaurus.deadTime += dt
        spinosaurus.speed = 0
        spinosaurus.vx = 0
        spinosaurus.vz = 0
        if (spinosaurus.deadTime >= 5) spinosaurus.state = 'gone'
        continue
      }
      if (spinosaurus.state === 'retreat') {
        this.retreat(spinosaurus, observer, dt)
        continue
      }
      if (!this.targetValid(spinosaurus, observer)) {
        if (!this.chooseTarget(spinosaurus, observer)) {
          spinosaurus.state = 'swim'
          spinosaurus.stateTime = 0
          this.patrol(spinosaurus, dt)
          continue
        }
        if (spinosaurus.state === 'charge') {
          spinosaurus.state = 'swim'
          spinosaurus.stateTime = 0
        }
      }
      const target = this.targetPoint(spinosaurus, observer)
      const distance = Math.hypot(target.x - spinosaurus.x, target.z - spinosaurus.z)
      if (spinosaurus.state === 'swim') {
        const aggression = this.difficulty === 'extreme' ? 1.22 : this.difficulty === 'relaxed' ? 0.82 : 1
        const trigger =
          (spinosaurus.targetKind === 'victim' ? CHARGE_TRIGGER_VICTIM : CHARGE_TRIGGER_BOAT) * aggression
        if (distance <= trigger) {
          spinosaurus.state = 'charge'
          spinosaurus.stateTime = 0
          events.push({
            type: 'threat',
            spinosaurus: spinosaurus.id,
            target: spinosaurus.targetKind,
            ...(spinosaurus.targetKind === 'victim'
              ? { victim: spinosaurus.targetIndex }
              : {}),
          })
        }
      }
      if (spinosaurus.state === 'charge') {
        spinosaurus.stateTime += dt
        this.accelerate(spinosaurus, CHARGE_SPEED, dt)
        this.steer(spinosaurus, target.x, target.z, spinosaurus.speed, dt, 3.2)
        const contact =
          spinosaurus.targetKind === 'victim' ? CONTACT_VICTIM : CONTACT_BOAT
        if (distance <= contact) {
          events.push({
            type: 'attack',
            spinosaurus: spinosaurus.id,
            target: spinosaurus.targetKind,
            ...(spinosaurus.targetKind === 'victim'
              ? { victim: spinosaurus.targetIndex }
              : {}),
            x: spinosaurus.x,
            z: spinosaurus.z,
          })
          spinosaurus.attackCount++
          spinosaurus.state = 'retreat'
          spinosaurus.stateTime = 0
        } else if (spinosaurus.stateTime >= CHARGE_TIME) {
          spinosaurus.attackCount++
          spinosaurus.state = 'retreat'
          spinosaurus.stateTime = 0
        }
      } else {
        this.accelerate(spinosaurus, spinosaurus.baseSpeed, dt)
        this.steer(spinosaurus, target.x, target.z, spinosaurus.speed, dt, 1.9)
      }
    }
    this.refreshTargets(sea, dt)
    return events
  }

  private targetValid(spinosaurus: Spinosaurus, observer: SpinosaurusObserver) {
    if (spinosaurus.targetKind === 'boat') return observer.kind === 'boat'
    const victim = this.victims[spinosaurus.targetIndex]
    return Boolean(victim && !victim.saved && !victim.lost)
  }

  private targetPoint(spinosaurus: Spinosaurus, observer: SpinosaurusObserver) {
    if (spinosaurus.targetKind === 'boat') return { x: observer.x, z: observer.z }
    const victim = this.victims[spinosaurus.targetIndex]
    return { x: victim?.x ?? spinosaurus.x, z: victim?.z ?? spinosaurus.z }
  }

  private chooseTarget(spinosaurus: Spinosaurus, observer: SpinosaurusObserver) {
    let nearest = -1
    let nearestDistance = Infinity
    this.victims.forEach((victim, index) => {
      if (victim.saved || victim.lost) return
      const d = Math.hypot(victim.x - spinosaurus.x, victim.z - spinosaurus.z)
      if (d < nearestDistance) {
        nearestDistance = d
        nearest = index
      }
    })
    const boat = observer.kind === 'boat'
    if (nearest < 0 && !boat) {
      spinosaurus.targetIndex = -1
      return false
    }
    if (nearest < 0) {
      spinosaurus.targetKind = 'boat'
      spinosaurus.targetIndex = -1
      return true
    }
    if (boat && this.rand() < 0.35) {
      spinosaurus.targetKind = 'boat'
      spinosaurus.targetIndex = -1
      return true
    }
    spinosaurus.targetKind = 'victim'
    spinosaurus.targetIndex = nearest
    return true
  }

  private patrol(spinosaurus: Spinosaurus, dt: number) {
    this.accelerate(spinosaurus, spinosaurus.baseSpeed * 0.55, dt)
    spinosaurus.heading += Math.sin(this.clock * 0.35 + spinosaurus.id * 1.9) * 0.22 * dt
    this.move(spinosaurus, spinosaurus.speed, dt)
  }

  private accelerate(spinosaurus: Spinosaurus, target: number, dt: number) {
    const delta = target - spinosaurus.speed
    const rate = delta > 0 ? ACCELERATION : DRAG
    spinosaurus.speed += Math.sign(delta) * Math.min(Math.abs(delta), rate * dt)
  }

  private retreat(spinosaurus: Spinosaurus, observer: SpinosaurusObserver, dt: number) {
    spinosaurus.stateTime += dt
    const target =
      spinosaurus.targetKind === 'victim'
        ? this.victims[spinosaurus.targetIndex]
        : observer.kind === 'boat'
          ? observer
          : null
    let awayX = Math.sin(spinosaurus.heading)
    let awayZ = -Math.cos(spinosaurus.heading)
    if (target) {
      awayX = spinosaurus.x - target.x
      awayZ = spinosaurus.z - target.z
    }
    const length = Math.hypot(awayX, awayZ)
    if (length > 0.001) {
      awayX /= length
      awayZ /= length
    }
    this.accelerate(spinosaurus, RETREAT_SPEED, dt)
    this.steer(
      spinosaurus,
      spinosaurus.x + awayX * 50,
      spinosaurus.z + awayZ * 50,
      spinosaurus.speed,
      dt,
      2.5,
    )
    if (spinosaurus.stateTime >= RETREAT_TIME) {
      spinosaurus.state = 'swim'
      spinosaurus.stateTime = 0
      this.chooseTarget(spinosaurus, observer)
    }
  }

  private steer(
    spinosaurus: Spinosaurus,
    targetX: number,
    targetZ: number,
    speed: number,
    dt: number,
    turnRate: number,
  ) {
    const oldX = spinosaurus.x
    const oldZ = spinosaurus.z
    const dx = targetX - spinosaurus.x
    const dz = targetZ - spinosaurus.z
    const length = Math.hypot(dx, dz)
    if (length > 0.001) {
      const step = Math.min(length, speed * dt)
      spinosaurus.x += (dx / length) * step
      spinosaurus.z += (dz / length) * step
      const heading = Math.atan2(dx, -dz)
      spinosaurus.heading = angleLerp(
        spinosaurus.heading,
        heading,
        1 - Math.exp(-turnRate * dt),
      )
    }
    spinosaurus.vx = (spinosaurus.x - oldX) / dt
    spinosaurus.vz = (spinosaurus.z - oldZ) / dt
  }

  private move(spinosaurus: Spinosaurus, speed: number, dt: number) {
    const vx = Math.sin(spinosaurus.heading) * speed
    const vz = -Math.cos(spinosaurus.heading) * speed
    spinosaurus.x += vx * dt
    spinosaurus.z += vz * dt
    spinosaurus.vx = vx
    spinosaurus.vz = vz
  }

  private refreshTargets(sea: Pick<Sea, 'height'>, dt = 0) {
    this.targetList.length = 0
    for (const spinosaurus of this.spinosauruses) {
      if (spinosaurus.state === 'gone') continue
      // Buoyancy heave: the body follows the local water surface through a
      // damped spring, so it rises and settles with the swell instead of
      // snapping to every wave sample.
      const water = sea.height(spinosaurus.x, spinosaurus.z)
      if (dt > 0) {
        spinosaurus.heaveVelocity +=
          ((water - spinosaurus.heave) * HEAVE_STIFFNESS -
            spinosaurus.heaveVelocity * HEAVE_DAMPING) *
          dt
        spinosaurus.heave += spinosaurus.heaveVelocity * dt
      }
      if (spinosaurus.state !== 'swim' && spinosaurus.state !== 'charge') continue
      const baseY = spinosaurus.heave + spinosaurusLift(spinosaurus)
      const sine = Math.sin(spinosaurus.heading)
      const cosine = Math.cos(spinosaurus.heading)
      for (const part of spinosaurusTargetParts) {
        this.targetList.push({
          kind: 'spinosaurus',
          id: spinosaurus.id,
          x: spinosaurus.x + part.localX * cosine - part.localZ * sine,
          y: baseY + part.localY,
          z: spinosaurus.z + part.localX * sine + part.localZ * cosine,
          radius: part.radius,
        })
      }
    }
  }

  private spawnEscalation(observer: SpinosaurusObserver) {
    const { spinosaurusInterval: interval, spinosaurusCap: cap } = difficultySettings[this.difficulty]
    const desired = Math.min(cap, Math.floor(this.elapsed / interval))
    while (this.extraSpawned < desired) {
      const id = this.spinosauruses.length
      const angle = this.rand() * TAU
      const radius = 125 + this.rand() * 65
      const x = observer.x + Math.sin(angle) * radius
      const z = observer.z - Math.cos(angle) * radius
      const availableVictim = this.victims.some((victim) => !victim.saved && !victim.lost)
      // When the player is piloting the boat, send Spinosaurus reinforcements
      // straight at the boat so craft pressure escalates over the mission.
      const targetKind: SpinosaurusTargetKind =
        observer.kind === 'boat' || !availableVictim ? 'boat' : 'victim'
      this.spinosauruses.push({
        kind: 'spinosaurus', id, x, z, vx: 0, vz: 0,
        heading: Math.atan2(observer.x - x, -(observer.z - z)),
        speed: 5.2, baseSpeed: 5.2, heave: 0, heaveVelocity: 0,
        state: 'swim', stateTime: 0, targetKind,
        targetIndex: targetKind === 'victim'
          ? this.victims.findIndex((victim) => !victim.saved && !victim.lost)
          : -1,
        health: MAX_HEALTH, attackCount: 0, deadTime: 0, hitFlash: 0,
      })
      this.extraSpawned++
    }
  }

  /** Whether an identified Spinosaurus can be engaged by the automatic torpedo. */
  isAlive(id: number) {
    const spinosaurus = this.spinosauruses.find((candidate) => candidate.id === id)
    return !!spinosaurus && !['dead', 'gone', 'retreat'].includes(spinosaurus.state)
  }

  /** Apply ballistic damage. Returns an event for HUD and audio feedback. */
  hit(id: number, damage = 1): SpinosaurusEvent | null {
    const spinosaurus = this.spinosauruses.find((candidate) => candidate.id === id)
    if (
      !spinosaurus ||
      spinosaurus.state === 'dead' ||
      spinosaurus.state === 'gone' ||
      spinosaurus.state === 'retreat'
    ) {
      return null
    }
    spinosaurus.health = Math.max(0, spinosaurus.health - damage)
    spinosaurus.hitFlash = 0.42
    if (spinosaurus.health <= 0) {
      spinosaurus.state = 'dead'
      spinosaurus.deadTime = 0
      spinosaurus.speed = 0
      spinosaurus.vx = 0
      spinosaurus.vz = 0
      for (let i = this.targetList.length - 1; i >= 0; i--) {
        if (
          this.targetList[i].kind === 'spinosaurus' &&
          this.targetList[i].id === id
        ) {
          this.targetList.splice(i, 1)
        }
      }
      return {
        type: 'killed',
        spinosaurus: spinosaurus.id,
        target: spinosaurus.targetKind,
        ...(spinosaurus.targetKind === 'victim'
          ? { victim: spinosaurus.targetIndex }
          : {}),
      }
    }
    return {
      type: 'wounded',
      spinosaurus: spinosaurus.id,
      health: spinosaurus.health,
    }
  }
}
