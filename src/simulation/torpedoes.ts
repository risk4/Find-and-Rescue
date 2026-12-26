import type { TracerTarget, ThreatKind } from './guns.ts'
import type { AimEntity } from '../rescue/autofire.ts'

export interface Torpedo {
  kind: 'shark' | 'spinosaurus' | 'eel'
  id: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  life: number
}

export interface TorpedoAim {
  x: number
  y: number
  z: number
  vx?: number
  vy?: number
  vz?: number
}

const SPEED = 62
const COOLDOWN = 5.5
const SEEK_RADIUS = 1100
const BODY_RADIUS = 3.2

/** Automatic anti-submarine ordnance for armed craft, independent of machine-gun targeting. */
export class Torpedoes {
  readonly shots: Torpedo[] = []
  cooldown = 0
  private readonly aim = { x: 0, y: 0, z: 0, distance: Infinity, kind: 'shark' as ThreatKind, id: -1 }

  update(dt: number, origin: TorpedoAim, threats: readonly AimEntity[], targets: readonly TracerTarget[]) {
    this.cooldown = Math.max(0, this.cooldown - dt)
    if (this.cooldown > 0) return false
    this.aim.distance = Infinity
    this.aim.id = -1
    for (const entity of threats) {
      const kind = entity.kind
      if (kind !== 'shark' && kind !== 'spinosaurus' && kind !== 'eel') continue
      if (entity.state === 'dead' || entity.state === 'gone' || entity.state === 'flee' || entity.state === 'retreat') continue
      for (const part of targets) {
        if (part.kind !== kind || part.id !== entity.id) continue
        const distance = Math.hypot(part.x - origin.x, part.y - origin.y, part.z - origin.z)
        if (distance < this.aim.distance) Object.assign(this.aim, { x: part.x, y: part.y, z: part.z, distance, kind, id: entity.id })
      }
    }
    if (this.aim.distance > SEEK_RADIUS || this.aim.id < 0) return false
    const target = threats.find((entity) =>
      entity.kind === this.aim.kind && entity.id === this.aim.id &&
      entity.state !== 'dead' && entity.state !== 'gone' && entity.state !== 'flee' && entity.state !== 'retreat'
    )
    if (!target) return false
    const sharkSpeed = target.kind === 'shark'
      ? target.state === 'lunge' ? 13 + target.id * 0.35
        : target.state === 'windup' ? target.speed + 0.8 : 0
      : 0
    const vx = target.vx ?? Math.sin(target.heading) * sharkSpeed
    const vy = target.vy ?? 0
    const vz = target.vz ?? -Math.cos(target.heading) * sharkSpeed
    // Intercept in relative motion: both the launch platform and target may
    // travel quickly during the torpedo's flight. Solve |r + v*t| = SPEED*t.
    const rx = this.aim.x - origin.x
    const ry = this.aim.y - origin.y
    const rz = this.aim.z - origin.z
    const px = vx - (origin.vx ?? 0)
    const py = vy - (origin.vy ?? 0)
    const pz = vz - (origin.vz ?? 0)
    const a = px * px + py * py + pz * pz - SPEED * SPEED
    const b = 2 * (rx * px + ry * py + rz * pz)
    const c = rx * rx + ry * ry + rz * rz
    if (Math.abs(a) < 1e-8) {
      if (Math.abs(b) < 1e-8) return false
      const flight = -c / b
      if (!(flight > 0) || flight > 24) return false
      return this.launch(origin, this.aim.kind, this.aim.id, this.aim.x + vx * flight, this.aim.y + vy * flight, this.aim.z + vz * flight, flight)
    }
    const discriminant = b * b - 4 * a * c
    if (discriminant < 0) return false
    const roots = [(-b - Math.sqrt(discriminant)) / (2 * a), (-b + Math.sqrt(discriminant)) / (2 * a)]
    const flight = roots.filter((time) => Number.isFinite(time) && time > 0).sort((left, right) => left - right)[0]
    if (flight === undefined || flight > 24) return false
    const x = this.aim.x + vx * flight
    const y = this.aim.y + vy * flight
    const z = this.aim.z + vz * flight
    return this.launch(origin, this.aim.kind, this.aim.id, x, y, z, flight)
  }

  private launch(origin: TorpedoAim, kind: ThreatKind, id: number, x: number, y: number, z: number, flight: number) {
    const launchX = origin.x + (origin.vx ?? 0) * flight
    const launchY = origin.y + (origin.vy ?? 0) * flight
    const launchZ = origin.z + (origin.vz ?? 0) * flight
    const length = Math.hypot(x - launchX, y - launchY, z - launchZ) || 1
    this.shots.push({
      kind: kind as Torpedo['kind'], id,
      x: origin.x, y: origin.y, z: origin.z,
      vx: (x - launchX) / length * SPEED + (origin.vx ?? 0),
      vy: (y - launchY) / length * SPEED + (origin.vy ?? 0),
      vz: (z - launchZ) / length * SPEED + (origin.vz ?? 0),
      age: 0,
      life: Math.min(24, flight + 3),
    })
    this.cooldown = COOLDOWN
    return true
  }

  step(dt: number, targets: readonly TracerTarget[], hit: (kind: Torpedo['kind'], id: number, x: number, y: number, z: number, damage: number) => void) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i]
      shot.age += dt
      const x = shot.x + shot.vx * dt
      const y = shot.y + shot.vy * dt
      const z = shot.z + shot.vz * dt
      const dx = x - shot.x, dy = y - shot.y, dz = z - shot.z
      let impact: TracerTarget | undefined
      let fraction = 1
      for (const target of targets) {
        if (target.kind !== shot.kind || target.id !== shot.id) continue
        const fx = shot.x - target.x, fy = shot.y - target.y, fz = shot.z - target.z
        const a = dx * dx + dy * dy + dz * dz
        const b = 2 * (fx * dx + fy * dy + fz * dz)
        const c = fx * fx + fy * fy + fz * fz - (target.radius + BODY_RADIUS) ** 2
        const disc = b * b - 4 * a * c
        if (disc < 0 || a < 1e-8) continue
        const t = (-b - Math.sqrt(disc)) / (2 * a)
        if (t >= 0 && t <= fraction) { impact = target; fraction = t }
      }
      if (impact) {
        const ix = shot.x + dx * fraction, iy = shot.y + dy * fraction, iz = shot.z + dz * fraction
        hit(shot.kind, shot.id, ix, iy, iz, 4)
        this.shots.splice(i, 1)
      } else if (shot.age >= shot.life) this.shots.splice(i, 1)
      else { shot.x = x; shot.y = y; shot.z = z }
    }
  }
}
