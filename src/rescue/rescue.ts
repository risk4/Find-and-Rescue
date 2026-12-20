import { randomStream, TAU } from '../simulation/math.ts'
import type { CraftKind } from '../simulation/craft.ts'
import type { Difficulty } from './difficulty.ts'

export const KNOTS = 1.94384
export const total = 5

export interface Victim {
  x: number
  z: number
  vx: number
  vz: number
  saved: boolean
  lost: boolean
}

// What the mission needs to know about the player's craft this frame.
export interface Pose {
  kind: 'boat' | 'helicopter'
  x: number
  z: number
  heading: number
  speed: number // m/s along the heading
  basketInWater?: boolean
}

export type Hint = 'offRoute' | 'far' | 'idle' | 'slow' | 'winch'
export type Event =
  | { type: 'saved'; count: number }
  | { type: 'lost'; count: number }
  | { type: 'done' }
  | { type: 'over'; saved: number; lost: number }
  | { type: 'home' }
  | { type: 'hint'; hint: Hint }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

// How close, in metres, the craft must be to count as back at the base.
export const homeRadius = { boat: 28, helicopter: 22 } as const

export const pace = (knots: number) => (knots < 12 ? 'PELAN' : knots < 30 ? 'SEDANG' : 'CEPAT')

// Survivors drift slowly with the gale. Rescue them in any order; the compass
// always points at the nearest one.
export class Rescue {
  readonly victims: Victim[] = []
  saved = 0
  lost = 0
  distance = Infinity
  bearing = 0 // relative to the heading, radians, positive to starboard
  nearest = -1
  /** Once every survivor is rescued or lost, the compass points at the base. */
  home = false
  readonly base: { x: number; z: number }
  private arrived = 0
  private wrong = 0
  private idle = 0
  private hold = 0
  private cooldown = 6
  private readonly lastHint = new Map<Hint, number>()
  private clock = 0

  constructor(
    seed: number,
    originX: number,
    originZ: number,
    craft: CraftKind = 'boat',
    difficulty: Difficulty = 'standard',
  ) {
    this.base = { x: originX, z: originZ }
    const rand = randomStream(seed)
    const spread = craft === 'helicopter'
      ? difficulty === 'relaxed' ? 1.25 : difficulty === 'extreme' ? 1.8 : 1.5
      : difficulty === 'relaxed' ? 0.9 : difficulty === 'extreme' ? 1.2 : 1
    const base = rand() * TAU
    for (let i = 0; i < total; i++) {
      const a = base + (i * TAU) / total + (rand() - 0.5) * 0.7
      // The first survivor is close so the player learns the compass quickly.
      const r = i === 0 ? 110 + rand() * 40 : (220 + rand() * 480) * spread
      const drift = 0.25 + rand() * 0.35
      const d = a + 2.2 + (rand() - 0.5)
      this.victims.push({
        x: originX + Math.sin(a) * r,
        z: originZ - Math.cos(a) * r,
        vx: Math.sin(d) * drift,
        vz: -Math.cos(d) * drift,
        saved: false,
        lost: false,
      })
    }
  }

  get done() {
    return this.saved >= total
  }

  /** True once every survivor has either been rescued or claimed by a shark. */
  get complete() {
    return this.saved + this.lost >= total
  }

  /** Mark a survivor as claimed by a shark. Returns mission events. */
  lose(index: number): Event[] {
    const victim = this.victims[index]
    if (!victim || victim.saved || victim.lost) return []
    victim.lost = true
    this.lost++
    this.hold = 0
    const events: Event[] = [{ type: 'lost', count: this.lost }]
    if (this.complete) {
      events.push(
        this.done
          ? { type: 'done' }
          : { type: 'over', saved: this.saved, lost: this.lost },
      )
    }
    return events
  }

  // Mission over: guide the player home and report arrival once.
  private returnToBase(dt: number, craft: Pose, events: Event[]): Event[] {
    const dx = this.base.x - craft.x
    const dz = this.base.z - craft.z
    this.distance = Math.hypot(dx, dz)
    this.bearing = wrap(Math.atan2(dx, -dz) - craft.heading)
    if (this.home) return events
    const near = this.distance < homeRadius[craft.kind] && Math.abs(craft.speed) < 3
    this.arrived = near ? this.arrived + dt : 0
    if (this.arrived >= 1.5) {
      this.home = true
      events.push({ type: 'home' })
    }
    return events
  }

  private emit(hint: Hint, gap: number, events: Event[]) {
    if (this.cooldown > 0) return
    const last = this.lastHint.get(hint) ?? -Infinity
    if (this.clock - last < gap) return
    this.lastHint.set(hint, this.clock)
    this.cooldown = 8
    events.push({ type: 'hint', hint })
  }

  update(dt: number, craft: Pose): Event[] {
    const events: Event[] = []
    this.clock += dt
    this.cooldown = Math.max(0, this.cooldown - dt)
    for (const v of this.victims) {
      if (v.saved || v.lost) continue
      v.x += v.vx * dt
      v.z += v.vz * dt
    }
    let best = -1
    let bestD = Infinity
    this.victims.forEach((v, i) => {
      if (v.saved || v.lost) return
      const d = Math.hypot(v.x - craft.x, v.z - craft.z)
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    this.nearest = best
    if (best < 0) return this.returnToBase(dt, craft, events)
    const v = this.victims[best]
    this.distance = bestD
    this.bearing = wrap(Math.atan2(v.x - craft.x, -(v.z - craft.z)) - craft.heading)

    // Pick-up: slow boat alongside, or the basket in the water right beside them.
    const speed = Math.abs(craft.speed)
    const ready =
      craft.kind === 'boat'
        ? bestD < 16 && speed < 9
        : bestD < 10 && speed < 6 && craft.basketInWater === true
    this.hold = ready ? this.hold + dt : 0
    if (this.hold >= (craft.kind === 'boat' ? 0.8 : 1.6)) {
      v.saved = true
      this.saved++
      this.hold = 0
      events.push({ type: 'saved', count: this.saved })
      if (this.complete) {
        events.push(
          this.done
            ? { type: 'done' }
            : { type: 'over', saved: this.saved, lost: this.lost },
        )
      }
      return events
    }

    // Guidance: turned away, drifted far off, parked, or not set up to pick up.
    const turnedAway = Math.abs(this.bearing) > 1.75 && speed > 3
    this.wrong = turnedAway ? this.wrong + dt : Math.max(0, this.wrong - 2 * dt)
    if (this.wrong > 7) {
      this.wrong = 0
      this.emit('offRoute', 25, events)
    }
    if (bestD > 900) this.emit('far', 40, events)
    this.idle = speed < 1 && bestD > 60 ? this.idle + dt : 0
    if (this.idle > 20) {
      this.idle = 0
      this.emit('idle', 40, events)
    }
    if (craft.kind === 'boat' && bestD < 45 && speed >= 9) this.emit('slow', 20, events)
    if (craft.kind === 'helicopter' && bestD < 30 && !craft.basketInWater) this.emit('winch', 20, events)
    return events
  }
}
