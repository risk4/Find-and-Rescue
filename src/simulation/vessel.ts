import { Euler, Quaternion, Vector3 } from 'three'
import { clamp, damp, smooth } from './math.ts'
import type { Sea } from '../ocean/spectrum.ts'
import { boatSpecs, type BoatModelId, type BoatSpec } from './models.ts'

export interface Helm {
  thrust: number
  turn: number
  // Only the helicopter uses this: +1 climbs, -1 descends.
  climb?: number
}

// Local frame in metres, bow towards -Z. Stations run from transom to stem.
interface HullGeometry {
  probes: { x: number; z: number; weight: number }[]
  area: number
  momentX: number
  momentZ: number
  bowProbe: number
  bowOffset: number
}

function hullGeometry(spec: BoatSpec): HullGeometry {
  const probes: { x: number; z: number; weight: number }[] = []
  for (const [z, halfBeam, weight] of spec.probes) {
    for (const ratio of [-1, -0.39, 0.39, 1]) probes.push({ x: halfBeam * ratio, z, weight })
  }
  const area = probes.reduce((a, p) => a + p.weight, 0)
  const momentX = probes.reduce((a, p) => a + p.weight * p.x * p.x, 0)
  const momentZ = probes.reduce((a, p) => a + p.weight * p.z * p.z, 0)
  let bowProbe = 0
  for (const p of probes) if (p.z < bowProbe) bowProbe = p.z
  return { probes, area, momentX, momentZ, bowProbe, bowOffset: -bowProbe }
}

// Keep the throttle, coasting and steering curves in their original units.
// World-space velocity (including the propeller wake) runs at the new pace.
export const speedScale = 1.75

export class Vessel {
  readonly kind = 'boat' as const
  readonly model: BoatModelId
  readonly spec: BoatSpec
  private readonly hull: HullGeometry
  readonly position = new Vector3()
  readonly attitude = new Quaternion()
  private euler = new Euler(0, 0, 0, 'YXZ')
  speed: number
  throttle: number
  rudder = 0
  heading = 0
  yawRate = 0
  pitch = 0
  roll = 0
  heaveVelocity = 0
  private pitchRate = 0
  private rollRate = 0
  private drift = 0
  private level = 0
  private bowWater = 0
  private previousDepth = 0
  private carrier = 0
  private initialized = false
  private autoCruise = true
  impact = 0
  slam = 0
  damage = 0
  bowContact = 0
  readonly course = new Vector3()
  /** Complete world-space velocity, including hull heave. */
  readonly velocity = new Vector3()
  private waveCarrierVelocity = 0

  constructor(model: BoatModelId = 'rescue') {
    this.model = model
    this.spec = boatSpecs[model]
    this.hull = hullGeometry(this.spec)
    this.speed = this.spec.initialPace * speedScale
    this.throttle = this.spec.autoCruise
  }

  /** Smoothed vertical velocity of the long-wave carrier. */
  get carrierVelocity() {
    return this.waveCarrierVelocity
  }

  hit(severity: number) {
    this.damage = clamp(this.damage + Math.max(0, severity), 0, 1)
  }

  // Integrate steering separately from buoyancy, so an unpowered boat still drifts.
  private advance(dt: number, control: Helm) {
    const spec = this.spec
    if (control.thrust !== 0) this.autoCruise = false
    const command = this.autoCruise ? spec.autoCruise : control.thrust
    this.throttle = damp(this.throttle, command, command < this.throttle ? spec.throttleFall : spec.throttleRise, dt)
    this.rudder = damp(this.rudder, control.turn, spec.rudderRate, dt)
    const health = 1 - 0.45 * this.damage
    const throttleForce =
      this.throttle * (this.throttle < 0 ? spec.thrustReverse : spec.thrustForward) * health
    // Running head-on into a wall of water spends forward momentum.
    const entryDrag =
      this.speed > 0 ? 0.47 * smooth(0.18, 0.48, this.pitch) + this.impact * 0.24 * this.bowContact : 0
    let pace = this.speed / speedScale
    const drag = entryDrag + (pace < 0 ? spec.dragReverse : spec.dragLinear) * Math.abs(pace) + spec.dragConstant
    pace +=
      (throttleForce -
        pace * (drag + Math.abs(this.rudder) * spec.rudderDrag) -
        this.pitch * Math.min(4, Math.abs(pace) * spec.pitchDrag)) *
      dt
    this.speed = pace * speedScale
    const steer = clamp(Math.abs(pace) / spec.steerSpan, spec.steerMin, spec.steerMax)
    this.yawRate = damp(
      this.yawRate,
      this.rudder *
        steer *
        spec.yawGain *
        (0.55 + 0.45 * health) *
        (pace < spec.reverseTurnPace ? -1 : 1),
      2.6,
      dt,
    )
    this.heading += this.yawRate * dt
    this.drift = damp(this.drift, -pace * this.yawRate * spec.driftYaw - this.roll * spec.driftRoll, 1.6, dt)
    const sine = Math.sin(this.heading),
      cosine = Math.cos(this.heading)
    this.course
      .set(pace * sine + this.drift * cosine - 0.23, 0, -pace * cosine + this.drift * sine + 0.47)
      .multiplyScalar(speedScale)
    this.position.addScaledVector(this.course, dt)
  }

  // Put the hull back on the sea at a new place, e.g. after leaving the helicopter.
  relocate(x: number, z: number, heading: number, speed: number, sea: Sea) {
    this.position.set(x, 0, z)
    this.heading = heading
    this.speed = clamp(speed, -this.spec.reverseClamp, this.spec.relocateMax * speedScale)
    this.yawRate = this.drift = this.rudder = 0
    this.heaveVelocity = this.pitchRate = this.rollRate = 0
    this.waveCarrierVelocity = 0
    this.impact = this.slam = this.bowContact = 0
    this.carrier = sea.rogue?.height(x, z) ?? 0
    this.autoCruise = true
    this.initialized = false
  }

  followWave(sea: Sea, dt = 0) {
    const p = this.position
    // Integrate the short-period heave in a frame riding the long wave. Its
    // vertical motion alone can exceed the local slamming speed limit.
    const carrier = sea.rogue?.height(p.x, p.z) ?? 0
    const change = carrier - this.carrier
    this.carrier = carrier
    if (dt > 0) {
      // The carrier moves the hull directly in world space. Track that part of
      // the velocity as well as the hull's relative heave response.
      const carrierSpeed = clamp(change / dt, -40, 40)
      this.waveCarrierVelocity = damp(this.waveCarrierVelocity, carrierSpeed, 18, dt)
    }
    p.y += change
    this.level += change
    this.bowWater += change
  }

  step(dt: number, sea: Sea, control: Helm) {
    const spec = this.spec
    const { probes, area, momentX, momentZ, bowProbe, bowOffset } = this.hull
    this.advance(dt, control)
    this.followWave(sea, dt)
    const sn = Math.sin(this.heading),
      cs = Math.cos(this.heading)
    const p = this.position
    const steep = smooth(0, 18, Math.abs(this.carrier))
    let mean = 0,
      xx = 0,
      zz = 0,
      bow = 0
    for (const probe of probes) {
      const { x, z, weight } = probe
      const h = sea.height(p.x + cs * x - sn * z, p.z + sn * x + cs * z)
      mean += weight * h
      xx += weight * x * h
      zz += weight * z * h
      if (z === bowProbe) bow += h * 0.25
    }
    const water = mean / area
    const planing = smooth(spec.planingStart, spec.planingFull, this.speed / speedScale)
    const targetLevel = water - spec.draftOffset + planing * spec.planingLift
    const targetPitch = clamp(
      Math.atan(-zz / momentZ) * spec.pitchGain + planing * spec.planingPitch,
      -spec.pitchDown - spec.pitchDownSteep * steep,
      spec.pitchUp + spec.pitchUpSteep * steep,
    )
    const targetRoll = clamp(
      Math.atan(xx / momentX) * spec.rollGain - ((this.yawRate * this.speed) / speedScale) * spec.turnLean,
      -spec.rollBase - spec.rollSteep * steep,
      spec.rollBase + spec.rollSteep * steep,
    )
    if (!this.initialized) {
      p.y = this.level = targetLevel
      this.pitch = targetPitch
      this.roll = targetRoll
      this.bowWater = bow
      this.previousDepth = bow - p.y - bowOffset * Math.sin(this.pitch)
      this.initialized = true
    }
    // Damped hydrostatic heave and pitch/roll moments. The falling hull is
    // gravity-limited, while entry into a steep face has a shorter response.
    const dtSafe = Math.max(0.001, dt)
    const rise = clamp((targetLevel - this.level) / dtSafe, -9, 9)
    const slammingSpeed = (bow - this.bowWater) / dtSafe - this.heaveVelocity - bowOffset * this.pitchRate
    this.bowWater = bow
    this.level = targetLevel
    const steps = Math.max(1, Math.ceil(dt * 100))
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      const submerged = targetLevel - p.y
      const lift = submerged * spec.heaveStiffness + (rise * spec.heaveRiseGain - this.heaveVelocity) * spec.heaveDamping
      this.heaveVelocity +=
        clamp(lift, -9.81 - spec.heaveDownAccel * smooth(0.1, 1.2, -submerged), spec.heaveMaxAccel) * h
      this.heaveVelocity = clamp(this.heaveVelocity, spec.heaveMinVel, spec.heaveMaxVel)
      p.y += this.heaveVelocity * h
      const deflection = targetPitch - this.pitch
      this.pitchRate += (deflection * spec.pitchStiffness - this.pitchRate * spec.pitchDamping) * h
      this.rollRate += ((targetRoll - this.roll) * spec.rollStiffness - this.rollRate * spec.rollDamping) * h
      this.pitch += this.pitchRate * h
      this.roll += this.rollRate * h
    }
    // A breaking crest can be much thinner than the waterplane. Limit
    // separation softly instead of extrapolating its speed into free flight.
    const separation = p.y - targetLevel
    if (separation > spec.separation) {
      const excess = separation - spec.separation
      const tension = 1 - Math.exp(-12 * dt * excess)
      p.y -= excess * tension
      this.heaveVelocity = damp(this.heaveVelocity, Math.min(rise, 0), tension * 22, dt)
    }
    // Extra displacement reserve for short-period breaking seas.
    if (p.y < targetLevel - spec.maxSink) {
      p.y = targetLevel - spec.maxSink
      this.heaveVelocity = Math.max(this.heaveVelocity, Math.min(4, rise * 0.55))
    }
    const depth = bow - p.y - bowOffset * Math.sin(this.pitch)
    const reentry = smooth(-0.97, 0.12, depth)
    this.bowContact = smooth(-1.4, -0.25, depth)
    this.slam = Math.max(
      0,
      smooth(1.9, 10, slammingSpeed) * reentry * smooth(0, 0.3, depth - this.previousDepth + 0.16),
    )
    this.impact = Math.max(this.slam, this.impact * Math.exp(-dt * 3.1))
    this.previousDepth = depth
    this.attitude.setFromEuler(this.euler.set(this.pitch, -this.heading, this.roll))
    this.velocity.set(this.course.x, this.heaveVelocity + this.carrierVelocity, this.course.z)
  }

  local(point: Vector3, x: number, y: number, z: number) {
    return point.set(x, y, z).applyQuaternion(this.attitude).add(this.position)
  }
}
