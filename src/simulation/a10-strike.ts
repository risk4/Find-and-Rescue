import { clamp } from './math.ts'
import { groundHeight } from './terrain.ts'

/** Seconds before the end of the forest mission when the A-10 strike begins. */
export const a10StrikeLeadSeconds = 5

/**
 * Real gravity for bomb and cannon ballistics, in m/sÂ². Bombs inherit the
 * aircraft's velocity at release and then follow a pure ballistic arc.
 */
export const a10BombGravity = 9.81

/** A-10 attack speed in level flight, in m/s (~468 km/h, 253 kt). */
export const a10CruiseSpeed = 130

/** Steepest bank the Warthog uses to reverse for another pass (~4.7 g). */
export const a10MaxBank = (78 * Math.PI) / 180

/** Coordinated-turn radius at `a10MaxBank` and `a10CruiseSpeed`. */
export const a10TurnRadius =
  (a10CruiseSpeed * a10CruiseSpeed) / (a10BombGravity * Math.tan(a10MaxBank))

/** GAU-8/A Avenger muzzle velocity in m/s. */
export const a10GunMuzzleSpeed = 1070
/** GAU-8/A rate of fire: 3,900 rounds per minute. */
export const a10GunRate = 65
/** Trigger time of one aimed burst against a single aimpoint. */
export const a10GunBurstSeconds = 0.18
/** Rounds sent in one burst (rounded from rate Ã— trigger time). */
export const a10GunRoundsPerBurst = Math.round(a10GunRate * a10GunBurstSeconds)
/** Damage of one 30 mm round before vehicle armour scaling. */
export const a10GunDamage = 35
/** Horizontal distance from the aircraft at mid-burst to the aimpoint. */
export const a10GunStandoff = 550
/** Ammunition carried for the GAU-8/A. */
export const a10AmmoCapacity = 1174
/** Largest lateral offset a strafing run can engage with the fixed gun. */
export const a10GunCorridor = 80

/** 500 lb guided bomb damage at the blast centre before falloff. */
export const a10BombDamage = 1800
/** Blast radius of a 500 lb bomb against ground threats, in metres. */
export const a10BombBlastRadius = 16
/** Maximum 500 lb bombs on the Warthog's hardpoints. */
export const a10MaxBombs = 16
/** Maximum bombs released in a single pass. */
const a10MaxBombsPerPass = a10MaxBombs
/** Maximum aimed cannon bursts in one pass. */
const a10MaxGunBurstsPerPass = 16
/** Largest lateral offset a guided bomb can correct with its fins (metres). */
const a10BombGuideRange = 175
/**
 * Maximum horizontal steering acceleration of a guided 500 lb bomb, in m/sÂ²
 * (~3 g). Gravity still supplies the entire vertical acceleration.
 */
export const a10BombGuideAccel = 30
/** Minimum spacing between bomb releases in one pass, in seconds. */
const a10BombReleaseGap = 0.04
/** Minimum pause between aimed cannon bursts in one pass, in seconds. */
const a10GunBurstGap = 0.04
/** Height above the canopy/targets for the level attack run. */
const a10AttackClearance = 30
/** Extra altitude used for banked turns between passes. */
const a10TurnClearance = 36
/** Climb and descent angle of the approach and pull-out legs (~10Â°). */
const a10ClimbTangent = Math.tan((10 * Math.PI) / 180)
/** Straight egress after the final pass so the Warthog leaves the area. */
const a10EgressLead = 220

export type A10StrikeMethod = 'bomb' | 'gun'

export interface A10StrikeTarget {
  id: number
  kind?: string
  x: number
  y: number
  z: number
  radius?: number
  height?: number
  /** Current ground velocity, used to lead moving aimpoints when available. */
  vx?: number
  vz?: number
}

export interface A10StrikeAssignment {
  id: number
  kind: string
  /** False for decorative ground bursts that do not belong to a live threat. */
  threat: boolean
  /** Impact point. For bombs this is where the ballistic arc meets the aim height. */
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
  /** Seconds the cannon burst fires (guns only). */
  burst: number
  /** Rounds fired in the burst (guns only). */
  rounds: number
  /** Damage dealt at the aimpoint before vehicle armour scaling. */
  damage: number
  /** Armour family used to resolve the hit. */
  weapon: 'bomb' | 'autocannon'
  /** Blast radius of a bomb; zero for cannon bursts. */
  blastRadius: number
}

export interface A10LineLeg {
  kind: 'line'
  startTime: number
  duration: number
  from: [number, number, number]
  to: [number, number, number]
}

export interface A10ArcLeg {
  kind: 'arc'
  startTime: number
  duration: number
  centerX: number
  centerZ: number
  radius: number
  startHeading: number
  /** Game heading turn rate in rad/s; positive turns right. */
  turnRate: number
  altitude: number
  bank: number
}

export type A10FlightLeg = A10LineLeg | A10ArcLeg

export interface A10StrikePlan {
  duration: number
  focus: { x: number; y: number; z: number }
  /** First and last points of the flight path (kept for HUD/tests). */
  start: [number, number, number]
  /** Low-level attack run reference point. */
  control: [number, number, number]
  end: [number, number, number]
  assignments: A10StrikeAssignment[]
  /** Number of live threats covered by the plan. */
  targets: number
  /** Attack passes flown (turns between passes included in `duration`). */
  passes: number
  legs: A10FlightLeg[]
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

export interface A10BombVelocity {
  x: number
  y: number
  z: number
}

export interface A10GunSolution {
  vx: number
  vy: number
  vz: number
  timeOfFlight: number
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
      rounds: number
      damage: number
      weapon: 'bomb' | 'autocannon'
      blastRadius: number
    }
  | { type: 'end'; plan: A10StrikePlan }

const mod2pi = (angle: number) => {
  const value = angle % (Math.PI * 2)
  return value < 0 ? value + Math.PI * 2 : value
}

const forwardX = (heading: number) => Math.sin(heading)
const forwardZ = (heading: number) => -Math.cos(heading)
const rightX = (heading: number) => Math.cos(heading)
const rightZ = (heading: number) => Math.sin(heading)

function addLineLeg(
  legs: A10FlightLeg[],
  time: number,
  from: [number, number, number],
  to: [number, number, number],
) {
  const distance = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2])
  const duration = distance / a10CruiseSpeed
  legs.push({ kind: 'line', startTime: time, duration, from, to })
  return time + duration
}

function addArcLeg(
  legs: A10FlightLeg[],
  time: number,
  centerX: number,
  centerZ: number,
  radius: number,
  startHeading: number,
  sweep: number,
  altitude: number,
  bank: number,
) {
  const duration = (Math.abs(sweep) * radius) / a10CruiseSpeed
  const turnRate = duration > 0 ? sweep / duration : 0
  legs.push({
    kind: 'arc',
    startTime: time,
    duration,
    centerX,
    centerZ,
    radius,
    startHeading,
    turnRate,
    altitude,
    bank,
  })
  return time + duration
}

type DubinsSegment = { kind: 'L' | 'R' | 'S'; length: number }

/**
 * Shortest Dubins path (constant-curvature arcs and straight tangents) between
 * two level-flight poses. Returns segments in metres.
 */
function dubinsPath(
  start: { x: number; z: number; heading: number },
  goal: { x: number; z: number; heading: number },
  radius: number,
): DubinsSegment[] {
  const x0 = start.x
  const y0 = -start.z
  const phi0 = Math.PI / 2 - start.heading
  const x1 = goal.x
  const y1 = -goal.z
  const phi1 = Math.PI / 2 - goal.heading
  const c = Math.cos(phi0)
  const s = Math.sin(phi0)
  const dx = x1 - x0
  const dy = y1 - y0
  const gx = (dx * c + dy * s) / radius
  const gy = (-dx * s + dy * c) / radius
  const gphi = phi1 - phi0

  const cl0x = 0
  const cl0y = 1
  const cr0x = 0
  const cr0y = -1
  const cl1x = gx - Math.sin(gphi)
  const cl1y = gy + Math.cos(gphi)
  const cr1x = gx + Math.sin(gphi)
  const cr1y = gy - Math.cos(gphi)

  type Candidate = { total: number; segments: DubinsSegment[] }
  const candidates: Candidate[] = []

  // LSL: both turns left, connected by an external tangent.
  {
    const tx = cl1x - cl0x
    const ty = cl1y - cl0y
    const p = Math.hypot(tx, ty)
    const angle = Math.atan2(ty, tx)
    const t = mod2pi(angle)
    const q = mod2pi(gphi - angle)
    candidates.push({
      total: t + p + q,
      segments: [
        { kind: 'L', length: t * radius },
        { kind: 'S', length: p * radius },
        { kind: 'L', length: q * radius },
      ],
    })
  }
  // RSR: both turns right.
  {
    const tx = cr1x - cr0x
    const ty = cr1y - cr0y
    const p = Math.hypot(tx, ty)
    const angle = Math.atan2(ty, tx)
    const t = mod2pi(-angle)
    const q = mod2pi(angle - gphi)
    candidates.push({
      total: t + p + q,
      segments: [
        { kind: 'R', length: t * radius },
        { kind: 'S', length: p * radius },
        { kind: 'R', length: q * radius },
      ],
    })
  }
  // LSR: left arc into a right arc across an internal tangent.
  {
    const tx = cr1x - cl0x
    const ty = cr1y - cl0y
    const dc = Math.hypot(tx, ty)
    if (dc >= 2) {
      const angle = Math.atan2(ty, tx) + Math.asin(2 / dc)
      const p = Math.sqrt(Math.max(0, dc * dc - 4))
      const t = mod2pi(angle)
      const q = mod2pi(angle - gphi)
      candidates.push({
        total: t + p + q,
        segments: [
          { kind: 'L', length: t * radius },
          { kind: 'S', length: p * radius },
          { kind: 'R', length: q * radius },
        ],
      })
    }
  }
  // RSL: right arc into a left arc across an internal tangent.
  {
    const tx = cl1x - cr0x
    const ty = cl1y - cr0y
    const dc = Math.hypot(tx, ty)
    if (dc >= 2) {
      const angle = Math.atan2(ty, tx) - Math.asin(2 / dc)
      const p = Math.sqrt(Math.max(0, dc * dc - 4))
      const t = mod2pi(-angle)
      const q = mod2pi(gphi - angle)
      candidates.push({
        total: t + p + q,
        segments: [
          { kind: 'R', length: t * radius },
          { kind: 'S', length: p * radius },
          { kind: 'L', length: q * radius },
        ],
      })
    }
  }
  candidates.sort((a, b) => a.total - b.total)
  return candidates[0]?.segments ?? []
}

function appendDubinsLegs(
  legs: A10FlightLeg[],
  time: number,
  start: { x: number; z: number; heading: number },
  goal: { x: number; z: number; heading: number },
  altitude: number,
) {
  const radius = a10TurnRadius
  const segments = dubinsPath(start, goal, radius)
  // Integrate in standard plane coordinates (x, y=-z, phi=pi/2-heading).
  let sx = start.x
  let sy = -start.z
  let phi = Math.PI / 2 - start.heading
  for (const segment of segments) {
    if (segment.length < 1e-6) continue
    if (segment.kind === 'S') {
      const nx = sx + Math.cos(phi) * segment.length
      const ny = sy + Math.sin(phi) * segment.length
      time = addLineLeg(
        legs,
        time,
        [sx, altitude, -sy],
        [nx, altitude, -ny],
      )
      sx = nx
      sy = ny
      continue
    }
    const sign = segment.kind === 'L' ? 1 : -1
    const centerX = sx - sign * Math.sin(phi) * radius
    const centerY = sy + sign * Math.cos(phi) * radius
    const sweep = segment.length / radius
    const endPhi = phi + sign * sweep
    const heading = Math.PI / 2 - phi
    // Standard left turn (positive sweep) is a left turn in the game's
    // clockwise-positive heading convention: heading decreases, bank rolls left.
    // Standard left turn (positive sweep) is a left turn in the game's
    // clockwise-positive heading convention: heading decreases, bank rolls left.
    const gameSweep = -sign * sweep
    time = addArcLeg(
      legs,
      time,
      centerX,
      -centerY,
      radius,
      heading,
      gameSweep,
      altitude,
      sign === -1 ? -a10MaxBank : a10MaxBank,
    )
    phi = endPhi
    sx = centerX + sign * Math.sin(phi) * radius
    sy = centerY - sign * Math.cos(phi) * radius
  }
  return time
}

function legAt(plan: A10StrikePlan, elapsed: number): A10FlightLeg | null {
  const legs = plan.legs
  if (legs.length === 0) return null
  const t = clamp(elapsed, 0, plan.duration)
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]
    if (t <= leg.startTime + leg.duration + 1e-9) return leg
  }
  return legs[legs.length - 1]
}

function legPosition(leg: A10FlightLeg, elapsed: number): A10BombState {
  const local = clamp(elapsed - leg.startTime, 0, leg.duration)
  if (leg.kind === 'line') {
    const u = leg.duration > 0 ? local / leg.duration : 1
    return {
      x: leg.from[0] + (leg.to[0] - leg.from[0]) * u,
      y: leg.from[1] + (leg.to[1] - leg.from[1]) * u,
      z: leg.from[2] + (leg.to[2] - leg.from[2]) * u,
    }
  }
  const heading = leg.startHeading + leg.turnRate * local
  const sign = leg.turnRate >= 0 ? 1 : -1
  return {
    x: leg.centerX - sign * leg.radius * Math.cos(heading),
    y: leg.altitude,
    z: leg.centerZ - sign * leg.radius * Math.sin(heading),
  }
}

function legVelocity(leg: A10FlightLeg, elapsed: number): A10BombVelocity {
  if (leg.kind === 'line') {
    const duration = Math.max(1e-9, leg.duration)
    return {
      x: (leg.to[0] - leg.from[0]) / duration,
      y: (leg.to[1] - leg.from[1]) / duration,
      z: (leg.to[2] - leg.from[2]) / duration,
    }
  }
  const local = clamp(elapsed - leg.startTime, 0, leg.duration)
  const heading = leg.startHeading + leg.turnRate * local
  return {
    x: forwardX(heading) * a10CruiseSpeed,
    y: 0,
    z: forwardZ(heading) * a10CruiseSpeed,
  }
}

/** Position of the aircraft along its flight path at `elapsed` seconds. */
export function a10PlanePosition(plan: A10StrikePlan, elapsed: number): A10BombState {
  const leg = legAt(plan, elapsed)
  if (!leg) return { x: plan.start[0], y: plan.start[1], z: plan.start[2] }
  return legPosition(leg, elapsed)
}

/** Velocity of the aircraft at `elapsed` seconds. */
export function a10PlaneVelocity(plan: A10StrikePlan, elapsed: number): A10BombVelocity {
  const leg = legAt(plan, elapsed)
  if (!leg) return { x: 0, y: 0, z: 0 }
  return legVelocity(leg, elapsed)
}

/** Full aircraft attitude at `elapsed` seconds, in simulation heading conventions. */
export function a10PlanePose(plan: A10StrikePlan, elapsed: number): A10PlanePose {
  const leg = legAt(plan, elapsed)
  if (!leg) {
    const [x, y, z] = plan.start
    return { x, y, z, heading: 0, pitch: 0, bank: 0 }
  }
  const position = legPosition(leg, elapsed)
  if (leg.kind === 'line') {
    const vx = leg.to[0] - leg.from[0]
    const vy = leg.to[1] - leg.from[1]
    const vz = leg.to[2] - leg.from[2]
    const horizontal = Math.hypot(vx, vz)
    const heading = horizontal > 1e-9 ? Math.atan2(vx, -vz) : 0
    const pitch = Math.atan2(vy, Math.max(1e-9, horizontal))
    return { ...position, heading, pitch, bank: 0 }
  }
  const local = clamp(elapsed - leg.startTime, 0, leg.duration)
  return {
    ...position,
    heading: leg.startHeading + leg.turnRate * local,
    pitch: 0,
    bank: leg.bank,
  }
}

/**
 * Fly-out acceleration of a guided bomb: gravity pulls straight down while the
 * fins supply a bounded horizontal correction from the release velocity toward
 * the aimpoint. With zero correction this is an ordinary ballistic arc.
 */
function bombGuidance(
  plan: A10StrikePlan,
  assignment: A10StrikeAssignment,
): { release: A10BombState; velocity: A10BombVelocity; ax: number; az: number; fall: number } {
  const fall = Math.max(1e-6, assignment.fall)
  const releaseAt = clamp(assignment.startAt, 0, plan.duration)
  const release = a10PlanePosition(plan, releaseAt)
  const velocity = a10PlaneVelocity(plan, releaseAt)
  const ax = (2 * (assignment.x - release.x - velocity.x * fall)) / (fall * fall)
  const az = (2 * (assignment.z - release.z - velocity.z * fall)) / (fall * fall)
  return { release, velocity, ax, az, fall }
}

/**
 * Position of a dropped bomb at `elapsed` seconds after the strike began. The
 * bomb leaves the aircraft with the aircraft's velocity; gravity accelerates it
 * downward at 9.81 m/sÂ² and its fins add a limited horizontal correction toward
 * the aimpoint.
 */
export function a10BombPosition(
  plan: A10StrikePlan,
  assignment: A10StrikeAssignment,
  elapsed: number,
): A10BombState {
  const { release, velocity, ax, az, fall } = bombGuidance(plan, assignment)
  const t = clamp(elapsed - assignment.startAt, 0, fall)
  return {
    x: release.x + velocity.x * t + 0.5 * ax * t * t,
    y: release.y + velocity.y * t - 0.5 * a10BombGravity * t * t,
    z: release.z + velocity.z * t + 0.5 * az * t * t,
  }
}

/** Velocity of a dropped bomb at `elapsed` seconds after the strike began. */
export function a10BombVelocity(
  plan: A10StrikePlan,
  assignment: A10StrikeAssignment,
  elapsed: number,
): A10BombVelocity {
  const { velocity, ax, az, fall } = bombGuidance(plan, assignment)
  const t = clamp(elapsed - assignment.startAt, 0, fall)
  return {
    x: velocity.x + ax * t,
    y: velocity.y - a10BombGravity * t,
    z: velocity.z + az * t,
  }
}

/** Horizontal steering acceleration magnitude used by a bomb, in m/sÂ². */
export function a10BombGuidanceAccel(
  plan: A10StrikePlan,
  assignment: A10StrikeAssignment,
): number {
  const { ax, az } = bombGuidance(plan, assignment)
  return Math.hypot(ax, az)
}

/**
 * Solves the aimed cannon shot from an aircraft moving with `aircraftVelocity`
 * to a point target. The muzzle adds `a10GunMuzzleSpeed` to the aircraft
 * velocity and the round then falls under gravity, so the solution includes
 * both lead and drop compensation.
 */
export function a10GunSolution(
  from: { x: number; y: number; z: number },
  aircraftVelocity: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
  muzzleSpeed = a10GunMuzzleSpeed,
): A10GunSolution | null {
  const dx = target.x - from.x
  const dy = target.y - from.y
  const dz = target.z - from.z
  let t = Math.hypot(dx, dy, dz) / Math.max(1, muzzleSpeed)
  if (!(t > 0) || !Number.isFinite(t)) return null
  for (let i = 0; i < 12; i++) {
    const rx = dx - aircraftVelocity.x * t
    const ry = dy - aircraftVelocity.y * t + 0.5 * a10BombGravity * t * t
    const rz = dz - aircraftVelocity.z * t
    const distance = Math.hypot(rx, ry, rz)
    const next = distance / muzzleSpeed
    if (!(next > 0) || !Number.isFinite(next)) return null
    if (Math.abs(next - t) < 1e-9) {
      t = next
      break
    }
    t = next
  }
  const rx = dx - aircraftVelocity.x * t
  const ry = dy - aircraftVelocity.y * t + 0.5 * a10BombGravity * t * t
  const rz = dz - aircraftVelocity.z * t
  const distance = Math.hypot(rx, ry, rz)
  if (!(distance > 0)) return null
  const scale = muzzleSpeed / distance
  return {
    vx: aircraftVelocity.x + rx * scale,
    vy: aircraftVelocity.y + ry * scale,
    vz: aircraftVelocity.z + rz * scale,
    timeOfFlight: t,
  }
}

interface StrikeItem {
  target: A10StrikeTarget
  threat: boolean
  kind: string
  method: A10StrikeMethod
}

interface PassItem extends StrikeItem {
  along: number
  cross: number
}

interface PassDraft {
  heading: number
  anchorX: number
  anchorZ: number
  items: PassItem[]
}

interface PassRuntime extends PassDraft {
  runY: number
  s0: number
  s1: number
  sPre: number
  sClimb: number
}

const prefersBomb = (kind: string | undefined) =>
  kind === 'giant' ||
  kind === 'monster' ||
  kind === 'bear' ||
  kind === 'tiger' ||
  kind === 't90' ||
  kind === 'merkava'

const isArmouredThreat = (kind: string | undefined) => kind === 't90' || kind === 'merkava'

function project(target: A10StrikeTarget, anchorX: number, anchorZ: number, heading: number) {
  const dx = target.x - anchorX
  const dz = target.z - anchorZ
  return {
    along: dx * forwardX(heading) + dz * forwardZ(heading),
    cross: dx * rightX(heading) + dz * rightZ(heading),
  }
}

/**
 * Chooses a straight attack line and the largest compatible set of targets it
 * can engage in one pass.
 */
function evaluateCandidate(
  items: StrikeItem[],
  anchorX: number,
  anchorZ: number,
  heading: number,
): { selected: PassItem[]; bombs: number; score: number } {
  const bombs: PassItem[] = []
  const guns: PassItem[] = []
  for (const item of items) {
    const { along, cross } = project(item.target, anchorX, anchorZ, heading)
    if (item.method === 'bomb') {
      if (Math.abs(cross) <= a10BombGuideRange) bombs.push({ ...item, along, cross })
    } else if (Math.abs(cross) <= a10GunCorridor) {
      guns.push({ ...item, along, cross })
    }
  }
  bombs.sort((a, b) => a.along - b.along || a.target.id - b.target.id)
  guns.sort((a, b) => a.along - b.along || a.target.id - b.target.id)
  const selected: PassItem[] = []
  let bombCount = 0
  // Release spacing is enforced later by the scheduler, which can shift
  // releases slightly and let the bomb fins correct the small along-track error.
  for (const item of bombs) {
    if (bombCount >= a10MaxBombsPerPass) break
    selected.push(item)
    bombCount++
  }
  let gunCount = 0
  // Bursts may be fired sequentially while the Warthog is still on its long
  // stand-off approach; the scheduler spaces them so only one burst is in the
  // air at a time.
  for (const item of guns) {
    if (gunCount >= a10MaxGunBurstsPerPass) break
    selected.push(item)
    gunCount++
  }
  selected.sort((a, b) => a.along - b.along || a.target.id - b.target.id)
  return {
    selected,
    bombs: bombCount,
    score: selected.length + bombCount * 0.25,
  }
}

function planPasses(
  items: StrikeItem[],
  focusX: number,
  focusZ: number,
  viewHeading: number,
): PassDraft[] {
  const remaining = [...items]
  const passes: PassDraft[] = []
  let passIndex = 0
  const headings = Array.from({ length: 24 }, (_, i) => viewHeading + (i * Math.PI) / 12)

  while (remaining.length > 0) {
    type Candidate = {
      anchorX: number
      anchorZ: number
      heading: number
      selected: PassItem[]
      bombs: number
      score: number
      focusDistance: number
    }
    let best: Candidate | null = null
    const consider = (anchorX: number, anchorZ: number, heading: number) => {
      const evaluated = evaluateCandidate(remaining, anchorX, anchorZ, heading)
      if (evaluated.selected.length === 0) return
      const rx = focusX - anchorX
      const rz = focusZ - anchorZ
      const focusDistance = Math.abs(rx * rightX(heading) + rz * rightZ(heading))
      const candidate: Candidate = { anchorX, anchorZ, heading, ...evaluated, focusDistance }
      if (
        !best ||
        candidate.score > best.score + 1e-9 ||
        (Math.abs(candidate.score - best.score) <= 1e-9 &&
          (candidate.bombs > best.bombs ||
            (candidate.bombs === best.bombs && candidate.focusDistance < best.focusDistance)))
      ) {
        best = candidate
      }
    }
    if (passIndex === 0) {
      // The opening pass lines up with the chase camera's forward view.
      consider(focusX, focusZ, viewHeading)
      for (const item of remaining) consider(item.target.x, item.target.z, viewHeading)
    } else {
      for (const item of remaining) {
        for (const heading of headings) consider(item.target.x, item.target.z, heading)
      }
      for (let i = 0; i < remaining.length; i++) {
        for (let j = i + 1; j < remaining.length; j++) {
          const a = remaining[i].target
          const b = remaining[j].target
          const dx = b.x - a.x
          const dz = b.z - a.z
          if (Math.hypot(dx, dz) < 1e-6) continue
          consider(a.x, a.z, Math.atan2(dx, -dz))
        }
      }
    }
    if (!best) {
      // Fall back to a single-target line; evaluateCandidate always keeps the
      // anchor target itself, so this is only a safety net.
      const item = remaining[0]
      const evaluated = evaluateCandidate(remaining, item.target.x, item.target.z, viewHeading)
      best = {
        anchorX: item.target.x,
        anchorZ: item.target.z,
        heading: viewHeading,
        ...evaluated,
        focusDistance: 0,
      }
    }
    const chosen = best
    const ids = new Set(chosen.selected.map((item) => item.target))
    passes.push({
      heading: chosen.heading,
      anchorX: chosen.anchorX,
      anchorZ: chosen.anchorZ,
      items: chosen.selected.map((item) => ({
        ...item,
        ...project(item.target, chosen.anchorX, chosen.anchorZ, chosen.heading),
      })),
    })
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (ids.has(remaining[i].target)) remaining.splice(i, 1)
    }
    passIndex++
  }
  return passes
}

function makeBonusItem(
  pass: PassDraft,
  along: number,
  method: A10StrikeMethod,
): PassItem {
  const fx = forwardX(pass.heading)
  const fz = forwardZ(pass.heading)
  const x = pass.anchorX + fx * along
  const z = pass.anchorZ + fz * along
  const y = groundHeight(x, z)
  const target: A10StrikeTarget = {
    id: 0,
    kind: 'bonus',
    x,
    y,
    z,
    radius: 1.5,
    height: 1.2,
  }
  return {
    target,
    threat: false,
    kind: 'bonus',
    method,
    along,
    cross: 0,
  }
}

function addBonusEvents(passes: PassDraft[], liveCount: number, focusX: number, focusZ: number, viewHeading: number) {
  if (liveCount === 0) {
    const pass: PassDraft = {
      heading: viewHeading,
      anchorX: focusX,
      anchorZ: focusZ,
      items: [],
    }
    pass.items.push(makeBonusItem(pass, -8, 'bomb'))
    pass.items.push(makeBonusItem(pass, 26, 'gun'))
    pass.items.push(makeBonusItem(pass, 58, 'bomb'))
    passes.push(pass)
    return
  }
  if (liveCount === 1 && passes.length > 0) {
    const pass = passes[0]
    const real = pass.items[0]
    const gunAlong = real.method === 'gun' ? real.along + 38 : real.along - 42
    const bombAlong = real.method === 'bomb' ? real.along - 36 : real.along + 42
    pass.items.push(makeBonusItem(pass, bombAlong, 'bomb'))
    pass.items.push(makeBonusItem(pass, gunAlong, 'gun'))
    pass.items.sort((a, b) => a.along - b.along || a.target.id - b.target.id)
    return
  }
  if (passes.length > 0) {
    const all = passes.flatMap((pass) => pass.items)
    const hasBomb = all.some((item) => item.method === 'bomb')
    const hasGun = all.some((item) => item.method === 'gun')
    if (!hasGun) {
      const pass = passes[0]
      const maxAlong = Math.max(...pass.items.map((item) => item.along))
      pass.items.push(makeBonusItem(pass, maxAlong + 42, 'gun'))
    } else if (!hasBomb) {
      const pass = passes[0]
      const maxAlong = Math.max(...pass.items.map((item) => item.along))
      pass.items.push(makeBonusItem(pass, maxAlong + 42, 'bomb'))
    }
  }
}

function buildPassRuntime(pass: PassDraft, flip: boolean): PassRuntime {
  const heading = flip ? pass.heading + Math.PI : pass.heading
  const items = pass.items
    .map((item) => ({
      ...item,
      ...project(item.target, pass.anchorX, pass.anchorZ, heading),
    }))
    .sort((a, b) => a.along - b.along || a.target.id - b.target.id)
  let maxAim = -Infinity
  let maxAlong = -Infinity
  let minAlong = Infinity
  let maxAbsCross = 0
  let bombItemsInPass = 0
  const fx = forwardX(heading)
  const fz = forwardZ(heading)
  for (const item of items) {
    const height = item.target.height ?? 1.8
    const aimY = item.target.y + (item.method === 'bomb' ? height * 0.5 : height * 0.55)
    maxAim = Math.max(maxAim, aimY)
    maxAlong = Math.max(maxAlong, item.along)
    minAlong = Math.min(minAlong, item.along)
    if (item.method === 'bomb') {
      maxAbsCross = Math.max(maxAbsCross, Math.abs(item.cross))
      bombItemsInPass++
    }
  }
  if (!Number.isFinite(maxAim)) maxAim = groundHeight(pass.anchorX, pass.anchorZ)
  if (!Number.isFinite(minAlong)) {
    minAlong = 0
    maxAlong = 0
  }
  let groundMax = -Infinity
  const from = minAlong - 520
  const to = maxAlong + 160
  for (let s = from; s <= to; s += 40) {
    groundMax = Math.max(
      groundMax,
      groundHeight(pass.anchorX + fx * s, pass.anchorZ + fz * s),
    )
  }
  if (!Number.isFinite(groundMax)) groundMax = maxAim
  // Enough altitude for the guided bomb fins to correct their lateral offset
  // and any release-timing shift without exceeding their g limit.
  const releaseShift =
    bombItemsInPass > 1 ? (bombItemsInPass - 1) * a10CruiseSpeed * a10BombReleaseGap : 0
  const guideCorrection = maxAbsCross + releaseShift
  const guideDrop =
    bombItemsInPass > 0
      ? Math.max(16, (a10BombGravity * guideCorrection * 1.1) / a10BombGuideAccel)
      : 16
  const runY = Math.max(groundMax + a10AttackClearance, maxAim + guideDrop)
  let minEvent = Infinity
  let maxEvent = maxAlong
  for (const item of items) {
    const height = item.target.height ?? 1.8
    const aimY = item.target.y + (item.method === 'bomb' ? height * 0.5 : height * 0.55)
    if (item.method === 'bomb') {
      const fall = Math.sqrt(Math.max(0.05, (2 * (runY - aimY)) / a10BombGravity))
      minEvent = Math.min(minEvent, item.along - a10CruiseSpeed * fall)
    } else {
      minEvent = Math.min(
        minEvent,
        item.along - a10GunStandoff - 0.5 * a10GunBurstSeconds * a10CruiseSpeed,
      )
    }
    maxEvent = Math.max(maxEvent, item.along)
  }
  const s0 = minEvent - 8
  const s1 = maxEvent + (bombItemsInPass > 0 ? 55 : 35)
  return {
    heading,
    anchorX: pass.anchorX,
    anchorZ: pass.anchorZ,
    items,
    runY,
    s0,
    s1,
    sPre: s0,
    sClimb: s1,
  }
}

function passEntryPose(pass: PassRuntime) {
  return {
    x: pass.anchorX + forwardX(pass.heading) * pass.sPre,
    z: pass.anchorZ + forwardZ(pass.heading) * pass.sPre,
    heading: pass.heading,
  }
}

function passExitPose(pass: PassRuntime) {
  return {
    x: pass.anchorX + forwardX(pass.heading) * pass.sClimb,
    z: pass.anchorZ + forwardZ(pass.heading) * pass.sClimb,
    heading: pass.heading,
  }
}

function passFlightTime(pass: PassRuntime, turnAltitude: number) {
  const lead = (turnAltitude - pass.runY) / a10ClimbTangent
  const slope = Math.hypot(lead, turnAltitude - pass.runY)
  return (slope * 2 + (pass.s1 - pass.s0)) / a10CruiseSpeed
}

function transitTime(from: PassRuntime, to: PassRuntime) {
  const length = dubinsPath(
    passExitPose(from),
    passEntryPose(to),
    a10TurnRadius,
  ).reduce((sum, segment) => sum + segment.length, 0)
  return length / a10CruiseSpeed
}

/**
 * Reorders and (except for the opening pass) reverses attack passes so the
 * shortest series of banked turns connects them. This keeps a multi-pass
 * strike as short as the aircraft's turn radius physically allows.
 */
function orderPasses(variants: PassRuntime[][], turnAltitude: number): PassRuntime[] {
  const first = variants[0][0]
  const count = variants.length
  if (count <= 1) return [first]
  const rest = variants.slice(1)
  const m = rest.length
  const option = (j: number, dir: number) => rest[j][dir]
  const duration = (pass: PassRuntime) => passFlightTime(pass, turnAltitude)

  if (m > 10) {
    const ordered = [first]
    const used = new Array(m).fill(false)
    let current = first
    for (let step = 0; step < m; step++) {
      let bestCost = Infinity
      let bestJ = 0
      let bestDir = 0
      for (let j = 0; j < m; j++) {
        if (used[j]) continue
        for (let dir = 0; dir < 2; dir++) {
          const candidate = option(j, dir)
          const cost = transitTime(current, candidate) + duration(candidate)
          if (cost < bestCost) {
            bestCost = cost
            bestJ = j
            bestDir = dir
          }
        }
      }
      used[bestJ] = true
      current = option(bestJ, bestDir)
      ordered.push(current)
    }
    return ordered
  }

  const size = 1 << m
  const costs: number[][][] = Array.from({ length: size }, () =>
    Array.from({ length: m }, () => [Infinity, Infinity]),
  )
  const parents: number[][][] = Array.from({ length: size }, () =>
    Array.from({ length: m }, () => [-1, -1]),
  )
  for (let j = 0; j < m; j++) {
    for (let dir = 0; dir < 2; dir++) {
      const candidate = option(j, dir)
      costs[1 << j][j][dir] = transitTime(first, candidate) + duration(candidate)
    }
  }
  for (let mask = 1; mask < size; mask++) {
    for (let j = 0; j < m; j++) {
      if (!(mask & (1 << j))) continue
      for (let dir = 0; dir < 2; dir++) {
        const currentCost = costs[mask][j][dir]
        if (!Number.isFinite(currentCost)) continue
        const current = option(j, dir)
        for (let k = 0; k < m; k++) {
          if (mask & (1 << k)) continue
          for (let nextDir = 0; nextDir < 2; nextDir++) {
            const next = option(k, nextDir)
            const candidateCost =
              currentCost + transitTime(current, next) + duration(next)
            const nextMask = mask | (1 << k)
            if (candidateCost < costs[nextMask][k][nextDir] - 1e-9) {
              costs[nextMask][k][nextDir] = candidateCost
              parents[nextMask][k][nextDir] = j * 2 + dir
            }
          }
        }
      }
    }
  }
  const fullMask = size - 1
  let bestJ = 0
  let bestDir = 0
  let bestCost = Infinity
  for (let j = 0; j < m; j++) {
    for (let dir = 0; dir < 2; dir++) {
      if (costs[fullMask][j][dir] < bestCost) {
        bestCost = costs[fullMask][j][dir]
        bestJ = j
        bestDir = dir
      }
    }
  }
  const reversed: PassRuntime[] = []
  let mask = fullMask
  let j = bestJ
  let dir = bestDir
  while (j >= 0) {
    reversed.push(option(j, dir))
    const parent = parents[mask][j][dir]
    mask ^= 1 << j
    if (parent < 0) break
    j = Math.floor(parent / 2)
    dir = parent % 2
  }
  reversed.reverse()
  return [first, ...reversed]
}

/**
 * Plans the air strike: one low-level attack pass for every cluster of threats,
 * joined by physically coordinated banked turns. Each bomb and cannon burst
 * has a real ballistic solution instead of moving magically to its target.
 */
export function createA10StrikePlan(
  targets: readonly A10StrikeTarget[],
  player: { x: number; z: number },
  heading = 0,
): A10StrikePlan {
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
  const viewHeading = heading - 0.62

  // Choose weapon per target: armoured vehicles always get a 500 lb bomb,
  // heavy creatures get bombs while hardpoints remain, the rest are strafed.
  const items: StrikeItem[] = []
  let bombCount = 0
  for (const target of live) {
    if (isArmouredThreat(target.kind)) {
      items.push({ target, threat: true, kind: target.kind ?? 'ancaman', method: 'bomb' })
      bombCount++
    }
  }
  for (const target of live) {
    if (isArmouredThreat(target.kind)) continue
    const wantsBomb = prefersBomb(target.kind) && bombCount < a10MaxBombs
    items.push({
      target,
      threat: true,
      kind: target.kind ?? 'ancaman',
      method: wantsBomb ? 'bomb' : 'gun',
    })
    if (wantsBomb) bombCount++
  }
  // Two or more soft targets should show both bombs and cannon fire.
  if (items.length >= 2) {
    const anyBomb = items.some((item) => item.method === 'bomb')
    const anyGun = items.some((item) => item.method === 'gun')
    if (!anyBomb) {
      const convertible = [...items].reverse().find((item) => !isArmouredThreat(item.kind))
      if (convertible) convertible.method = 'bomb'
    } else if (!anyGun) {
      // All targets are armoured or otherwise bombed; add a ground cannon
      // burst separately when building the passes.
    }
  }

  // Preserve awkward target positions so a zero-length pass cannot occur.
  const passes = planPasses(items, focusX, focusZ, viewHeading)
  addBonusEvents(passes, live.length, focusX, focusZ, viewHeading)

  const baseRuntime = passes.map((pass) => buildPassRuntime(pass, false))
  const turnAltitude =
    Math.max(...baseRuntime.map((pass) => pass.runY), focusY + a10AttackClearance) +
    a10TurnClearance
  const runtimeVariants = passes.map((pass) =>
    [false, true].map((flip) => {
      const variant = buildPassRuntime(pass, flip)
      const lead = (turnAltitude - variant.runY) / a10ClimbTangent
      variant.sPre = variant.s0 - lead
      variant.sClimb = variant.s1 + lead
      return variant
    }),
  )
  const runtime = orderPasses(runtimeVariants, turnAltitude)

  const legs: A10FlightLeg[] = []
  const assignments: A10StrikeAssignment[] = []
  let time = 0
  let currentPose: { x: number; z: number; heading: number } | null = null
  let control: [number, number, number] | null = null

  for (let passIndex = 0; passIndex < runtime.length; passIndex++) {
    const pass = runtime[passIndex]
    const fx = forwardX(pass.heading)
    const fz = forwardZ(pass.heading)
    const entry = {
      x: pass.anchorX + fx * pass.sPre,
      z: pass.anchorZ + fz * pass.sPre,
      heading: pass.heading,
    }
    if (currentPose) {
      time = appendDubinsLegs(legs, time, currentPose, entry, turnAltitude)
    }
    const runStartPos: [number, number, number] = [
      pass.anchorX + fx * pass.s0,
      pass.runY,
      pass.anchorZ + fz * pass.s0,
    ]
    const entryPos: [number, number, number] = [
      pass.anchorX + fx * pass.sPre,
      turnAltitude,
      pass.anchorZ + fz * pass.sPre,
    ]
    // Straight descent from transit altitude onto the low-level attack run.
    time = addLineLeg(legs, time, entryPos, runStartPos)
    const runStartTime = time
    const runEndPos: [number, number, number] = [
      pass.anchorX + fx * pass.s1,
      pass.runY,
      pass.anchorZ + fz * pass.s1,
    ]
    time = addLineLeg(legs, time, runStartPos, runEndPos)
    if (!control) {
      control = [
        pass.anchorX + fx * ((pass.s0 + pass.s1) * 0.5),
        pass.runY,
        pass.anchorZ + fz * ((pass.s0 + pass.s1) * 0.5),
      ]
    }

    const planeVelocity = { x: fx * a10CruiseSpeed, y: 0, z: fz * a10CruiseSpeed }
    const bombItems = pass.items
      .filter((item) => item.method === 'bomb')
      .map((item) => {
        const height = item.target.height ?? 1.8
        const aimY = item.target.y + height * 0.5
        const fall = Math.sqrt(Math.max(0.05, (2 * (pass.runY - aimY)) / a10BombGravity))
        const idealRelease = item.along - a10CruiseSpeed * fall
        return { item, aimY, fall, idealRelease, releaseAlong: idealRelease }
      })
      .sort((a, b) => a.idealRelease - b.idealRelease)
    const releaseGapDistance = a10CruiseSpeed * a10BombReleaseGap
    let previousRelease = -Infinity
    for (const bomb of bombItems) {
      bomb.releaseAlong = Math.max(bomb.idealRelease, previousRelease + releaseGapDistance)
      previousRelease = bomb.releaseAlong
    }
    const bombSchedule = new Map(bombItems.map((bomb) => [bomb.item, bomb]))
    const gunItems = pass.items
      .filter((item) => item.method === 'gun')
      .map((item) => {
        const idealStart =
          item.along - a10GunStandoff - 0.5 * a10GunBurstSeconds * a10CruiseSpeed
        return { item, idealStart, startAlong: idealStart }
      })
      .sort((a, b) => a.idealStart - b.idealStart || a.item.target.id - b.item.target.id)
    const burstSpan = a10GunBurstSeconds * a10CruiseSpeed
    const burstGap = a10GunBurstGap * a10CruiseSpeed
    let previousBurstEnd = -Infinity
    for (const gun of gunItems) {
      gun.startAlong = Math.max(gun.idealStart, previousBurstEnd + burstGap)
      previousBurstEnd = gun.startAlong + burstSpan
    }
    const gunSchedule = new Map(gunItems.map((gun) => [gun.item, gun]))
    for (const item of pass.items) {
      const height = item.target.height ?? 1.8
      const radius = item.target.radius ?? 1
      const aimHeight = item.method === 'bomb' ? 0.5 : 0.55
      const aimY = item.target.y + height * aimHeight
      if (item.method === 'bomb') {
        const scheduled = bombSchedule.get(item)
        if (!scheduled) continue
        const { fall, releaseAlong } = scheduled
        const startAt = runStartTime + (releaseAlong - pass.s0) / a10CruiseSpeed
        const at = startAt + fall
        assignments.push({
          id: item.threat ? item.target.id : 0,
          kind: item.kind,
          threat: item.threat,
          x: item.target.x,
          y: item.target.y,
          z: item.target.z,
          radius,
          height,
          method: 'bomb',
          at,
          startAt,
          fall,
          burst: 0,
          rounds: 0,
          damage: a10BombDamage,
          weapon: 'bomb',
          blastRadius: a10BombBlastRadius,
        })
      } else {
        const scheduled = gunSchedule.get(item)
        if (!scheduled) continue
        const burst = a10GunBurstSeconds
        const burstStartAlong = scheduled.startAlong
        const burstMidAlong = burstStartAlong + 0.5 * burst * a10CruiseSpeed
        const startAt = runStartTime + (burstStartAlong - pass.s0) / a10CruiseSpeed
        const midTime = startAt + burst * 0.5
        const midPos = {
          x: pass.anchorX + fx * burstMidAlong,
          y: pass.runY,
          z: pass.anchorZ + fz * burstMidAlong,
        }
        const shot = a10GunSolution(
          midPos,
          planeVelocity,
          { x: item.target.x, y: aimY, z: item.target.z },
        )
        if (!shot) continue
        const at = midTime + shot.timeOfFlight
        const rounds = a10GunRoundsPerBurst
        assignments.push({
          id: item.threat ? item.target.id : 0,
          kind: item.kind,
          threat: item.threat,
          x: item.target.x,
          y: item.target.y,
          z: item.target.z,
          radius,
          height,
          method: 'gun',
          at,
          startAt,
          fall: 0,
          burst,
          rounds,
          damage: rounds * a10GunDamage,
          weapon: 'autocannon',
          blastRadius: 0,
        })
      }
    }
    const climbPos: [number, number, number] = [
      pass.anchorX + fx * pass.sClimb,
      turnAltitude,
      pass.anchorZ + fz * pass.sClimb,
    ]
    time = addLineLeg(legs, time, runEndPos, climbPos)
    currentPose = {
      x: pass.anchorX + fx * pass.sClimb,
      z: pass.anchorZ + fz * pass.sClimb,
      heading: pass.heading,
    }
  }

  if (runtime.length > 0 && currentPose) {
    const last = runtime[runtime.length - 1]
    const fx = forwardX(last.heading)
    const fz = forwardZ(last.heading)
    const from: [number, number, number] = [
      currentPose.x,
      turnAltitude,
      currentPose.z,
    ]
    const to: [number, number, number] = [
      currentPose.x + fx * a10EgressLead,
      turnAltitude,
      currentPose.z + fz * a10EgressLead,
    ]
    time = addLineLeg(legs, time, from, to)
  }

  const first = legs[0]
  const lastLeg = legs[legs.length - 1]
  const start: [number, number, number] =
    first && first.kind === 'line' ? [first.from[0], first.from[1], first.from[2]] : [focusX, focusY, focusZ]
  const end: [number, number, number] =
    lastLeg && lastLeg.kind === 'line' ? [lastLeg.to[0], lastLeg.to[1], lastLeg.to[2]] : [focusX, focusY, focusZ]
  assignments.sort((a, b) => a.at - b.at || a.id - b.id)

  return {
    duration: time,
    focus: { x: focusX, y: focusY, z: focusZ },
    start,
    control: control ?? [focusX, focusY, focusZ],
    end,
    assignments,
    targets: live.length,
    passes: runtime.length,
    legs,
  }
}

/** Runs the strike clock and reports each impact exactly once. */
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
   * Weapons and their trajectories are fixed once the pass begins: a bomb
   * cannot steer after release, so re-aiming it mid-flight would break the
   * ballistics. Kept as a no-op compatibility hook for the frame loop.
   */
  syncTargets(_targets: readonly A10StrikeTarget[]) {}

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
        rounds: assignment.rounds,
        damage: assignment.damage,
        weapon: assignment.weapon,
        blastRadius: assignment.blastRadius,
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









