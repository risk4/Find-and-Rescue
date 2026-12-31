import { clamp } from './math.ts'
import { groundHeight } from './terrain.ts'

/** Seconds before the end of the forest mission when the A-10 strike begins. */
export const a10StrikeLeadSeconds = 5

/** Stylised gravity for the short visual bomb drop, in m/s². */
export const a10BombGravity = 26

export type A10StrikeMethod = 'bomb' | 'gun'

export interface A10StrikeTarget {
  id: number
  kind?: string
  x: number
  y: number
  z: number
  radius?: number
  height?: number
}

export interface A10StrikeAssignment {
  id: number
  kind: string
  /** False for decorative ground bursts that do not belong to a live threat. */
  threat: boolean
  x: number
  y: number
  z: number
  radius: number
  height: number
  method: A10StrikeMethod
  /** Seconds after the strike begins when the target or ground point is hit. */
  at: number
  /** Seconds after the strike begins when the bomb is released or the burst opens fire. */
  startAt: number
  /** Seconds the bomb falls from release to impact (bombs only). */
  fall: number
  /** Seconds the cannon burst fires before impact (guns only). */
  burst: number
}

export interface A10StrikePlan {
  duration: number
  focus: { x: number; y: number; z: number }
  start: [number, number, number]
  control: [number, number, number]
  end: [number, number, number]
  assignments: A10StrikeAssignment[]
  /** Number of live threats covered by the plan. */
  targets: number
}

export interface A10PlanePose {
  x: number
  y: number
  z: number
  heading: number
  pitch: number
  bank: number
}

export interface A10BombState {
  x: number
  y: number
  z: number
}

export type A10StrikeEvent =
  | {
      type: 'strike'
      index: number
      id: number
      kind: string
      threat: boolean
      method: A10StrikeMethod
      x: number
      y: number
      z: number
      radius: number
      height: number
    }
  | { type: 'end'; plan: A10StrikePlan }

const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

function bezier(
  p0: readonly number[],
  p1: readonly number[],
  p2: readonly number[],
  u: number,
  out: [number, number, number],
) {
  const a = (1 - u) * (1 - u)
  const b = 2 * (1 - u) * u
  const c = u * u
  out[0] = a * p0[0] + b * p1[0] + c * p2[0]
  out[1] = a * p0[1] + b * p1[1] + c * p2[1]
  out[2] = a * p0[2] + b * p1[2] + c * p2[2]
  return out
}

function bezierTangent(
  p0: readonly number[],
  p1: readonly number[],
  p2: readonly number[],
  u: number,
  out: [number, number, number],
) {
  const a = 2 * (1 - u)
  const b = 2 * u
  out[0] = a * (p1[0] - p0[0]) + b * (p2[0] - p1[0])
  out[1] = a * (p1[1] - p0[1]) + b * (p2[1] - p1[1])
  out[2] = a * (p1[2] - p0[2]) + b * (p2[2] - p1[2])
  return out
}

const point: [number, number, number] = [0, 0, 0]
const tangent: [number, number, number] = [0, 0, 0]
const tangentNext: [number, number, number] = [0, 0, 0]

/** Position of the aircraft along its Bezier pass at `elapsed` seconds. */
export function a10PlanePosition(plan: A10StrikePlan, elapsed: number): A10BombState {
  const u = clamp(elapsed / plan.duration, 0, 1)
  bezier(plan.start, plan.control, plan.end, u, point)
  return { x: point[0], y: point[1], z: point[2] }
}

/** Full aircraft attitude at `elapsed` seconds, in simulation heading conventions. */
export function a10PlanePose(plan: A10StrikePlan, elapsed: number): A10PlanePose {
  const u = clamp(elapsed / plan.duration, 0, 1)
  bezier(plan.start, plan.control, plan.end, u, point)
  bezierTangent(plan.start, plan.control, plan.end, u, tangent)
  const horizontal = Math.hypot(tangent[0], tangent[2])
  const heading = Math.atan2(tangent[0], -tangent[2])
  const pitch = Math.atan2(tangent[1], Math.max(0.0001, horizontal))
  // Compare the tangent a moment later to roll into the turn. Heading grows
  // clockwise, so a right-hand turn banks with a negative Z roll.
  const uNext = Math.min(1, u + 0.04)
  bezierTangent(plan.start, plan.control, plan.end, uNext, tangentNext)
  const nextHeading = Math.atan2(tangentNext[0], -tangentNext[2])
  const turn = wrapAngle(nextHeading - heading)
  const bank = clamp(-turn * 22, -0.95, 0.95)
  return { x: point[0], y: point[1], z: point[2], heading, pitch, bank }
}

/** Position of a dropped bomb at `elapsed` seconds after the strike began. */
export function a10BombPosition(
  plan: A10StrikePlan,
  assignment: A10StrikeAssignment,
  elapsed: number,
): A10BombState {
  const fall = Math.max(0.05, assignment.fall)
  const release = a10PlanePosition(plan, assignment.startAt)
  const tx = assignment.x
  const ty = assignment.y + assignment.height * 0.5
  const tz = assignment.z
  const t = clamp(elapsed - assignment.startAt, 0, fall)
  const vx = (tx - release.x) / fall
  const vy = (ty - release.y + 0.5 * a10BombGravity * fall * fall) / fall
  const vz = (tz - release.z) / fall
  return {
    x: release.x + vx * t,
    y: release.y + vy * t - 0.5 * a10BombGravity * t * t,
    z: release.z + vz * t,
  }
}

const bombFall = 0.78
const gunBurst = 0.52
const firstImpact = 1.3
const lastImpact = a10StrikeLeadSeconds - 0.6

function makeAssignment(
  base: Omit<A10StrikeAssignment, 'startAt' | 'fall' | 'burst'>,
): A10StrikeAssignment {
  return {
    ...base,
    startAt: base.method === 'bomb' ? base.at - bombFall : base.at - gunBurst,
    fall: base.method === 'bomb' ? bombFall : 0,
    burst: base.method === 'gun' ? gunBurst : 0,
  }
}

const prefersBomb = (kind: string | undefined) =>
  kind === 'giant' ||
  kind === 'monster' ||
  kind === 'bear' ||
  kind === 'tiger' ||
  kind === 't90' ||
  kind === 'merkava'

/**
 * Plans the last-five-seconds air strike: one low pass over the player and a
 * bomb or cannon burst for every remaining threat, plus decorative ground
 * bursts when there are fewer than two live targets.
 */
export function createA10StrikePlan(
  targets: readonly A10StrikeTarget[],
  player: { x: number; z: number },
  heading = 0,
): A10StrikePlan {
  const duration = a10StrikeLeadSeconds
  const live = targets.filter((target) => target.id > 0)

  let meanX = 0
  let meanZ = 0
  for (const target of live) {
    meanX += target.x
    meanZ += target.z
  }
  if (live.length) {
    meanX /= live.length
    meanZ /= live.length
  }
  let focusX = player.x
  let focusZ = player.z
  if (live.length) {
    const ox = meanX - player.x
    const oz = meanZ - player.z
    const distance = Math.hypot(ox, oz)
    if (distance > 0.01) {
      const pull = Math.min(distance * 0.35, 20) / distance
      focusX += ox * pull
      focusZ += oz * pull
    }
  }
  const focusY = groundHeight(focusX, focusZ)

  const forwardX = Math.sin(heading)
  const forwardZ = -Math.cos(heading)
  const rightX = Math.cos(heading)
  const rightZ = Math.sin(heading)
  // The chase camera sits behind and to the right of the vehicle, so its usual
  // view aims about 0.62 rad left of the hull. Line the attack run up with that
  // view: the Warthog approaches low in the visible sky band, roars overhead
  // and climbs away behind the camera.
  const viewHeading = heading - 0.62
  const flightX = Math.sin(viewHeading)
  const flightZ = -Math.cos(viewHeading)
  const flightRightX = Math.cos(viewHeading)
  const flightRightZ = Math.sin(viewHeading)
  const start: [number, number, number] = [
    focusX + flightX * 330 + flightRightX * 24,
    focusY + 26,
    focusZ + flightZ * 330 + flightRightZ * 24,
  ]
  const control: [number, number, number] = [
    focusX + flightX * 55 + flightRightX * 6,
    focusY + 6,
    focusZ + flightZ * 55 + flightRightZ * 6,
  ]
  const end: [number, number, number] = [
    focusX - flightX * 280 - flightRightX * 12,
    focusY + 46,
    focusZ - flightZ * 280 - flightRightZ * 12,
  ]

  const sample: A10StrikePlan = {
    duration,
    focus: { x: focusX, y: focusY, z: focusZ },
    start,
    control,
    end,
    assignments: [],
    targets: live.length,
  }

  // Spread the real targets across the pass, nearest first so explosions ripple
  // outward from the vehicle.
  const ordered = [...live].sort((a, b) => {
    const da = (a.x - focusX) ** 2 + (a.z - focusZ) ** 2
    const db = (b.x - focusX) ** 2 + (b.z - focusZ) ** 2
    return da - db || a.id - b.id
  })
  const assignments: A10StrikeAssignment[] = []
  let bombs = 0
  let guns = 0
  for (let i = 0; i < ordered.length; i++) {
    const target = ordered[i]
    const t = ordered.length === 1 ? 2.5 : i / (ordered.length - 1)
    const at = firstImpact + (lastImpact - firstImpact) * t
    const method: A10StrikeMethod =
      prefersBomb(target.kind) || (ordered.length > 1 && i % 4 === 0 && i > 0) ? 'bomb' : 'gun'
    if (method === 'bomb') bombs++
    else guns++
    assignments.push(
      makeAssignment({
        id: target.id,
        kind: target.kind ?? 'ancaman',
        threat: true,
        x: target.x,
        y: target.y,
        z: target.z,
        radius: target.radius ?? 1,
        height: target.height ?? 1.8,
        method,
        at,
      }),
    )
  }
  // Always show both bombs and cannon fire when at least two threats remain.
  if (ordered.length >= 2) {
    if (bombs === 0) {
      const pick = assignments[assignments.length - 1]
      assignments[assignments.length - 1] = makeAssignment({ ...pick, method: 'bomb' })
      bombs++
      guns--
    } else if (guns === 0) {
      const pick = assignments[0]
      assignments[0] = makeAssignment({ ...pick, method: 'gun' })
      guns++
      bombs--
    }
  }

  // A few extra ground bursts keep the finale lively when little is left alive.
  const bonusCount = live.length === 0 ? 3 : live.length === 1 ? 2 : 0
  const bonusDefs: Array<{ x: number; z: number; method: A10StrikeMethod; at: number }> = [
    { x: focusX + forwardX * 26 + rightX * 9, z: focusZ + forwardZ * 26 + rightZ * 9, method: 'bomb', at: 1.45 },
    { x: focusX - forwardX * 20 - rightX * 17, z: focusZ - forwardZ * 20 - rightZ * 17, method: 'gun', at: 2.45 },
    { x: focusX + forwardX * 5 + rightX * 30, z: focusZ + forwardZ * 5 + rightZ * 30, method: 'bomb', at: 3.7 },
  ]
  for (let i = 0; i < bonusCount; i++) {
    const bonus = bonusDefs[i]
    assignments.push(
      makeAssignment({
        id: 0,
        kind: 'bonus',
        threat: false,
        x: bonus.x,
        y: groundHeight(bonus.x, bonus.z),
        z: bonus.z,
        radius: 1.5,
        height: 1.2,
        method: bonus.method,
        at: bonus.at,
      }),
    )
  }
  assignments.sort((a, b) => a.at - b.at || a.id - b.id)
  sample.assignments = assignments
  return sample
}

/** Runs the last-five-seconds strike clock and reports each impact exactly once. */
export class A10Strike {
  plan: A10StrikePlan | null = null
  elapsed = 0
  private next = 0
  private ended = false

  get active() {
    return this.plan !== null
  }

  start(
    targets: readonly A10StrikeTarget[],
    player: { x: number; z: number },
    heading = 0,
  ): A10StrikePlan {
    this.plan = createA10StrikePlan(targets, player, heading)
    this.elapsed = 0
    this.next = 0
    this.ended = false
    return this.plan
  }

  reset() {
    this.plan = null
    this.elapsed = 0
    this.next = 0
    this.ended = false
  }

  /**
   * Re-aim pending assignments at the live threat positions so a moving
   * creature is still hit where it actually stands when its turn comes.
   */
  syncTargets(targets: readonly A10StrikeTarget[]) {
    const plan = this.plan
    if (!plan) return
    const live = new Map<number, A10StrikeTarget>()
    for (const target of targets) {
      if (target.id > 0) live.set(target.id, target)
    }
    for (const assignment of plan.assignments) {
      if (!assignment.threat || assignment.id <= 0) continue
      const target = live.get(assignment.id)
      if (!target) continue
      assignment.x = target.x
      assignment.y = target.y
      assignment.z = target.z
      if (target.radius !== undefined) assignment.radius = target.radius
      if (target.height !== undefined) assignment.height = target.height
    }
  }

  update(dt: number): A10StrikeEvent[] {
    const events: A10StrikeEvent[] = []
    const plan = this.plan
    if (!plan || !(dt > 0) || this.elapsed >= plan.duration) return events
    this.elapsed = Math.min(plan.duration, this.elapsed + dt)
    while (this.next < plan.assignments.length && plan.assignments[this.next].at <= this.elapsed) {
      const assignment = plan.assignments[this.next]
      const index = this.next
      this.next++
      events.push({
        type: 'strike',
        index,
        id: assignment.id,
        kind: assignment.kind,
        threat: assignment.threat,
        method: assignment.method,
        x: assignment.x,
        y: assignment.y,
        z: assignment.z,
        radius: assignment.radius,
        height: assignment.height,
      })
    }
    if (!this.ended && this.elapsed >= plan.duration) {
      this.ended = true
      events.push({ type: 'end', plan })
      // Retire the finished pass so waves and the next call-in become available again.
      this.plan = null
    }
    return events
  }
}
