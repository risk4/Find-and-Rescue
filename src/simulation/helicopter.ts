import { Euler, Quaternion, Vector3 } from 'three'
import { clamp, damp, smooth, TAU } from './math.ts'
import type { Sea } from '../ocean/spectrum.ts'
import type { Helm } from './vessel.ts'
import {
  flight,
  helicopterSpecs,
  type HelicopterModelId,
  type HelicopterSpec,
} from './models.ts'

// Metres and seconds. The skids are the origin of the hull frame, bow towards -Z.
// `flight` is re-exported for the rescue helicopter's legacy constants.
export { flight }

const gust = (t: number, k: number) =>
  Math.sin(t * 1.31 + k) + 0.62 * Math.sin(t * 2.7 + k * 2.3) + 0.38 * Math.sin(t * 5.9 + k * 4.1)

export class Helicopter {
  readonly kind = 'helicopter' as const
  readonly model: HelicopterModelId
  readonly spec: HelicopterSpec
  readonly position = new Vector3()
  readonly attitude = new Quaternion()
  readonly course = new Vector3()
  /** Complete world-space velocity, including climb and descent. */
  readonly velocity = new Vector3()
  private waveCarrierVelocity = 0
  private readonly euler = new Euler(0, 0, 0, 'YXZ')
  speed = 0
  throttle = 0.5
  rudder = 0
  heading = 0
  yawRate = 0
  pitch = 0
  roll = 0
  heaveVelocity = 0
  // The hull-only effects stay at rest while airborne.
  impact = 0
  slam = 0
  bowContact = 0
  altitude = 0
  waterLevel = 0
  downwash = 0
  washSpeed = 0
  rotor = 1
  rotorAngle = 0
  tailAngle = 0
  hoist = 0
  hoistGoal = 0
  basketInWater = false
  private carrier = 0
  private floor = 0
  private clock = 0
  private damageRoll = 0
  private damagePitch = 0
  damage = 0
  private started = false

  constructor(model: HelicopterModelId = 'rescue') {
    this.model = model
    this.spec = helicopterSpecs[model]
  }

  /** Smoothed vertical velocity of the long-wave carrier. */
  get carrierVelocity() {
    return this.waveCarrierVelocity
  }

  // Join the flight already under way, over the point where the boat was.
  deploy(x: number, z: number, heading: number, speed: number, sea: Sea, altitude = 18) {
    const spec = this.spec
    const water = sea.height(x, z)
    this.position.set(x, water + altitude, z)
    this.heading = heading
    this.speed = clamp(speed, -spec.reverse, spec.cruise)
    this.yawRate = this.rudder = this.pitch = this.roll = this.heaveVelocity = 0
    this.damageRoll = this.damagePitch = 0
    this.waveCarrierVelocity = 0
    this.carrier = sea.rogue?.height(x, z) ?? 0
    this.floor = water
    this.waterLevel = water
    this.altitude = altitude
    this.rotor = 1
    this.hoist = this.hoistGoal = 0
    this.started = true
    this.pose()
  }

  hit(severity = 0.16) {
    this.damage = clamp(this.damage + severity, 0, 1)
    const direction = this.yawRate >= 0 ? -1 : 1
    this.damageRoll = clamp(this.damageRoll + severity * direction, -0.48, 0.48)
    this.damagePitch = clamp(this.damagePitch + severity * 0.42, -0.24, 0.34)
  }

  toggleWinch() {
    this.hoistGoal = this.hoistGoal ? 0 : 1
    return this.hoistGoal === 1
  }

  // Ride a long wave that is moving the whole sea up or down.
  followWave(sea: Sea, dt = 0) {
    const p = this.position
    const carrier = sea.rogue?.height(p.x, p.z) ?? 0
    const change = carrier - this.carrier
    this.carrier = carrier
    if (dt > 0) {
      // This direct world-space lift is separate from commanded climb and
      // descent, so casings must inherit both parts of the vertical motion.
      const carrierSpeed = clamp(change / dt, -40, 40)
      this.waveCarrierVelocity = damp(this.waveCarrierVelocity, carrierSpeed, 18, dt)
    }
    p.y += change
    this.floor += change
  }

  private pose() {
    this.attitude.setFromEuler(this.euler.set(this.pitch, -this.heading, this.roll))
  }

  step(dt: number, sea: Sea, control: Helm) {
    const spec = this.spec
    const p = this.position
    if (!this.started) this.deploy(p.x, p.z, this.heading, 0, sea)
    this.followWave(sea, dt)
    this.clock += dt
    const t = this.clock
    const storm = sea.surge ?? 0

    // Forward flight and yaw. Battle damage weakens lift and control.
    const health = 1 - 0.45 * this.damage
    const thrust = control.thrust
    const goal = (thrust >= 0 ? thrust * spec.cruise : thrust * spec.reverse) * health
    const before = this.speed
    const rate = thrust === 0 ? spec.coastRate : Math.abs(goal) > Math.abs(this.speed) ? spec.accelRate : spec.decelRate
    this.speed = damp(this.speed, goal, rate, dt)
    const accel = dt > 0 ? (this.speed - before) / dt : 0
    this.rudder = damp(this.rudder, control.turn, 4, dt)
    const fast = smooth(4, spec.fastPoint, Math.abs(this.speed))
    this.yawRate = damp(
      this.yawRate,
      this.rudder * (spec.yawSlow - spec.yawFastReduction * fast) * (0.55 + 0.45 * health),
      2.4,
      dt,
    )
    this.heading += this.yawRate * dt
    const sn = Math.sin(this.heading),
      cs = Math.cos(this.heading)
    // Only a fraction of the gale reaches the pilot as drift; the rest is buffeting.
    const drift = (0.16 + 0.1 * storm) * (1 + 0.4 * gust(t, 11)) * spec.driftFactor
    this.course.set(this.speed * sn - 0.455 * drift * 4, 0, -this.speed * cs + 0.89 * drift * 4)
    p.x += this.course.x * dt
    p.z += this.course.z * dt

    // Climb, with a floor that follows the crests around the rotor disc.
    const climb = control.climb ?? 0
    const climbGoal = (climb >= 0 ? climb * spec.climb : climb * spec.sink) * health
    const settle = Math.abs(climbGoal) < Math.abs(this.heaveVelocity) ? spec.climbSettleRate : spec.climbRiseRate
    this.heaveVelocity = damp(this.heaveVelocity, climbGoal, settle, dt)
    p.y += (this.heaveVelocity + 0.35 * gust(t, 7)) * dt
    const centre = sea.height(p.x, p.z)
    let crest = centre
    const reach = 7 * (spec.rotorRadius / 5.8)
    const crestTrim = 0.4 * (spec.clearance / 2.6)
    for (const [dx, dz] of [
      [reach, 0],
      [-reach, 0],
      [0, reach],
      [0, -reach],
    ])
      crest = Math.max(crest, sea.height(p.x + dx, p.z + dz) - crestTrim)
    this.floor = damp(this.floor, crest, crest > this.floor ? 5 : 1.4, dt)
    const lowest = this.floor + spec.clearance
    if (p.y < lowest) {
      p.y += (lowest - p.y) * (1 - Math.exp(-14 * dt))
      if (this.heaveVelocity < 0) this.heaveVelocity = damp(this.heaveVelocity, 0, 10, dt)
    }
    const top = this.carrier + spec.ceiling
    if (p.y > top) {
      p.y = top
      this.heaveVelocity = Math.min(this.heaveVelocity, 0)
    }
    this.waterLevel = centre
    this.altitude = p.y - centre

    // Attitude: nose down to go forward, bank into turns, shake in the squalls.
    const shake = 0.5 + storm
    const targetPitch =
      clamp(
        -spec.pitchGain * (this.speed / spec.cruise) - accel * spec.pitchAccel,
        spec.pitchMin,
        spec.pitchMax,
      ) +
      0.012 * gust(t, 0) * shake
    const targetRoll =
      clamp(-this.yawRate * Math.max(this.speed, 0) * spec.rollGain, -spec.rollLimit, spec.rollLimit) +
      0.015 * gust(t, 3) * shake
    this.damageRoll = damp(this.damageRoll, 0, 0.055, dt)
    this.damagePitch = damp(this.damagePitch, 0, 0.035, dt)
    this.pitch = damp(this.pitch, targetPitch + this.damagePitch, 2.8, dt)
    this.roll = damp(this.roll, targetRoll + this.damageRoll, 3.1, dt)
    this.pose()

    // Rotor wash and engine load.
    this.downwash = 1 - smooth(spec.washNear, spec.washFar, this.altitude)
    this.washSpeed = this.downwash < 0.03 ? 0 : spec.washSpeed * this.downwash ** 1.25
    this.throttle = clamp(
      0.5 + 0.35 * (Math.abs(climbGoal) / spec.climb) + 0.25 * (Math.abs(this.speed) / spec.cruise),
      0,
      1,
    )
    this.rotor = damp(this.rotor, 1, spec.rotorInertia, dt)
    this.rotorAngle = (this.rotorAngle + this.rotor * spec.rotorOmega * dt) % TAU
    this.tailAngle = (this.tailAngle + this.rotor * spec.tailOmega * dt) % TAU

    // Winch: pay out until the basket reaches the water, then hold there.
    const reachLine = Math.min(spec.hoistReach, this.altitude + spec.winch.y + 0.35)
    const wanted = this.hoistGoal ? reachLine : 0
    const move = spec.hoistRate * dt
    this.hoist += clamp(wanted - this.hoist, -move, move)
    if (this.hoist > reachLine) this.hoist = Math.max(0, reachLine)
    this.basketInWater = this.hoistGoal === 1 && this.hoist > 0 && this.hoist >= reachLine - 0.05
    this.velocity.set(
      this.course.x,
      this.heaveVelocity + 0.35 * gust(t, 7) + this.carrierVelocity,
      this.course.z,
    )
  }

  local(point: Vector3, x: number, y: number, z: number) {
    return point.set(x, y, z).applyQuaternion(this.attitude).add(this.position)
  }
}
