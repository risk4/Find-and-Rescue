import { Euler, Quaternion, Vector3 } from 'three'
import { clamp, damp } from './math.ts'
import type { GunSpec } from './models.ts'

export type LandVehicleModel = 'f150' | 'humvee' | 'bmp3' | 'lynx-kf41' | 'm2-bradley'
export type LandVehicleSpec = {
  name: string
  maxSpeed: number
  acceleration: number
  turnRate: number
  armed: boolean
}

const crewGun: GunSpec = {
  name: 'M2HB .50 cal',
  caliber: '.50 BMG',
  rpm: 500,
  speed: 890,
  range: 750,
  spread: 0.009,
  muzzle: [0.15, 2.5, -3.1],
  direction: [0, -0.045, -1],
  width: 0.09,
  flash: 0.75,
  tone: 0.3,
  casing: {
    port: [0.42, 2.45, -1.8],
    velocity: [4.2, 2.5, 1.4],
    length: 0.18,
    radius: 0.035,
  },
}

const cannon30: GunSpec = {
  name: '2A72 30 mm',
  caliber: '30 × 165 mm',
  rpm: 420,
  speed: 960,
  range: 1050,
  spread: 0.0075,
  muzzle: [0, 2.25, -4.05],
  direction: [0, -0.05, -1],
  width: 0.135,
  flash: 1.45,
  tone: 0.86,
  casing: {
    port: [0.42, 2.2, -2.6],
    velocity: [4.4, 2.0, 1.6],
    length: 0.25,
    radius: 0.05,
  },
}

const autocannonLynx: GunSpec = {
  name: 'MK30-2 30 mm',
  caliber: '30 × 173 mm',
  rpm: 600,
  speed: 1000,
  range: 1150,
  spread: 0.0068,
  muzzle: [0, 2.3, -4.3],
  direction: [0, -0.05, -1],
  width: 0.13,
  flash: 1.4,
  tone: 0.82,
  casing: {
    port: [0.46, 2.25, -2.8],
    velocity: [4.5, 2.1, 1.7],
    length: 0.24,
    radius: 0.048,
  },
}

const autocannonBradley: GunSpec = {
  name: 'M242 Bushmaster 25 mm',
  caliber: '25 × 137 mm',
  rpm: 500,
  speed: 1000,
  range: 1050,
  spread: 0.0072,
  muzzle: [0, 2.2, -4.0],
  direction: [0, -0.05, -1],
  width: 0.125,
  flash: 1.3,
  tone: 0.76,
  casing: {
    port: [0.4, 2.15, -2.5],
    velocity: [4.4, 2.0, 1.6],
    length: 0.22,
    radius: 0.044,
  },
}

export const landVehicleSpecs: Record<LandVehicleModel, LandVehicleSpec> = {
  f150: { name: 'Ford F-150', maxSpeed: 38, acceleration: 8, turnRate: 1.2, armed: false },
  humvee: { name: 'Humvee', maxSpeed: 31, acceleration: 6, turnRate: 0.95, armed: true },
  bmp3: { name: 'BMP-3', maxSpeed: 22, acceleration: 4, turnRate: 0.68, armed: true },
  'lynx-kf41': { name: 'Lynx KF41', maxSpeed: 25, acceleration: 4.5, turnRate: 0.72, armed: true },
  'm2-bradley': { name: 'M2 Bradley', maxSpeed: 24, acceleration: 4.2, turnRate: 0.7, armed: true },
}

export const landVehicleGunSpecs: Partial<Record<LandVehicleModel, GunSpec>> = {
  humvee: crewGun,
  bmp3: cannon30,
  'lynx-kf41': autocannonLynx,
  'm2-bradley': autocannonBradley,
}

export const isLandVehicleModel = (value: unknown): value is LandVehicleModel =>
  typeof value === 'string' && value in landVehicleSpecs

/** Basic deterministic ground-vehicle handling, isolated from the maritime craft simulation. */
export class LandVehicle {
  readonly kind = 'land-vehicle' as const
  readonly position = new Vector3()
  readonly attitude = new Quaternion()
  readonly velocity = new Vector3()
  readonly model: LandVehicleModel
  readonly spec: LandVehicleSpec
  readonly gun?: GunSpec
  heading = 0
  speed = 0
  throttle = 0
  damage = 0
  private readonly euler = new Euler(0, 0, 0, 'YXZ')

  constructor(model: LandVehicleModel = 'f150') {
    this.model = model
    this.spec = landVehicleSpecs[model]
    this.gun = landVehicleGunSpecs[model]
  }

  step(dt: number, control: { thrust: number; turn: number }) {
    const h = clamp(dt, 0, 0.1)
    this.throttle = damp(this.throttle, clamp(control.thrust, -1, 1), 4.2, h)
    // Battle damage degrades the drivetrain but never immobilises the player completely.
    const desired = this.throttle * this.spec.maxSpeed * (1 - 0.45 * this.damage)
    this.speed = damp(this.speed, desired, Math.abs(desired) > Math.abs(this.speed) ? this.spec.acceleration : 2.8, h)
    this.heading += clamp(control.turn, -1, 1) * this.spec.turnRate * (0.25 + Math.min(1, Math.abs(this.speed) / 8)) * h
    this.position.x += Math.sin(this.heading) * this.speed * h
    this.position.z -= Math.cos(this.heading) * this.speed * h
    this.attitude.setFromEuler(this.euler.set(0, -this.heading, 0))
    this.velocity.set(Math.sin(this.heading) * this.speed, 0, -Math.cos(this.heading) * this.speed)
  }

  local(point: Vector3, x: number, y: number, z: number) {
    return point.set(x, y, z).applyQuaternion(this.attitude).add(this.position)
  }

  hit(amount: number) {
    this.damage = clamp(this.damage + Math.max(0, amount), 0, 1)
  }
}
