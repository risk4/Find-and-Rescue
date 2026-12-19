import { DataTexture, LinearFilter, RGBAFormat, Vector2 } from 'three'
import { clamp, smooth } from '../simulation/math.ts'
import type { World } from '../render/world.ts'

const RES = 320
const SCALE = 2.5
const LIFE = 12
interface Ripple {
  x: number
  z: number
  t: number
  cs: number
  sn: number
  power: number
  speed: number
}

// A small, world-aligned field of turbulent prop wash and two diverging
// wake fronts. Markers remain behind and spread after changing course.
export class Wash {
  private readonly pixels = new Uint8Array(RES * RES * 4)
  readonly texture = new DataTexture(this.pixels, RES, RES, RGBAFormat)
  readonly origin = new Vector2()
  readonly invSize = SCALE / RES
  private readonly trail: Ripple[] = []

  constructor() {
    this.texture.minFilter = this.texture.magFilter = LinearFilter
  }

  private stamp(x: number, z: number, radius: number, amount: number, channel: number) {
    const cx = (x - this.origin.x) * SCALE - 0.5
    const cz = (z - this.origin.y) * SCALE - 0.5
    const r = radius * SCALE
    const r2 = 1 / (r * r)
    const z0 = Math.max(0, Math.ceil(cz - r)),
      z1 = Math.min(RES - 1, Math.floor(cz + r))
    const x0 = Math.max(0, Math.ceil(cx - r)),
      x1 = Math.min(RES - 1, Math.floor(cx + r))
    for (let j = z0; j <= z1; j++) {
      const dj = (j - cz) ** 2 * r2
      for (let i = x0; i <= x1; i++) {
        const f = 1 - dj - (i - cx) ** 2 * r2
        if (f > 0) {
          const k = (j * RES + i) * 4 + channel
          const b = f * f * (3 - 2 * f) * amount * 255
          if (b > this.pixels[k]) this.pixels[k] = b
        }
      }
    }
  }

  update(time: number, boat: { speed: number }, w: World) {
    const pos = w.uStern.value
    const speed = Math.abs(boat.speed)
    const power = smooth(0.3, 7.6, speed)
    const { x: cs, y: sn } = w.uAxis.value
    const previous = this.trail[this.trail.length - 1]
    if (!previous) {
      for (let i = 144; i > 0; i--) {
        this.trail.push({
          x: pos.x - sn * i * 0.65,
          z: pos.z + cs * i * 0.65,
          t: time - (i * 0.65) / Math.max(speed, 1),
          cs,
          sn,
          speed,
          power,
        })
      }
    }
    if (
      !previous ||
      time - previous.t >= 0.058 ||
      (pos.x - previous.x) ** 2 + (pos.z - previous.z) ** 2 > 0.46
    ) {
      this.trail.push({ x: pos.x, z: pos.z, t: time, cs, sn, speed, power })
    }
    while (this.trail.length && this.trail[0].t < time - LIFE) this.trail.shift()
    this.origin.set(
      (Math.round(pos.x * SCALE) - RES / 2) / SCALE,
      (Math.round(pos.z * SCALE) - RES / 2) / SCALE,
    )
    this.pixels.fill(0)
    for (const point of this.trail) {
      if (point.power < 0.02) continue
      const t = time - point.t
      const x = point.x - 0.31 * t,
        z = point.z + 0.42 * t
      const f = point.power * Math.exp(-0.28 * t) * (1 - smooth(7, LIFE, t))
      this.stamp(x, z, 2.55 + t * 1.08, f, 0)
      for (const side of [-1, 1]) {
        const spread = side * (2.35 + t * clamp(0.286 * point.speed, 1.4, 3.7))
        this.stamp(x + spread * point.cs, z + spread * point.sn, 1.75 + 0.38 * t, f * 0.96, 1)
        const turbulence = side * (1.05 + 0.52 * t)
        this.stamp(x + turbulence * point.cs, z + turbulence * point.sn, 1.15 + t * 0.62, f, 2)
      }
    }
    this.texture.needsUpdate = true
  }
}
