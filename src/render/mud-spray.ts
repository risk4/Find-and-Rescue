import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  NormalBlending,
  Points,
  PointsMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three'
import type { LandVehicle } from '../simulation/land-vehicle.ts'
import { groundHeight, streamCenterX, trailBlend } from '../simulation/terrain.ts'

const MAX_DROPS = 260

function makeDropTexture() {
  if (typeof document === 'undefined') return null
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const c = size / 2
  const g = ctx.createRadialGradient(c, c, 2, c, c, c)
  g.addColorStop(0, 'rgba(255, 248, 232, 0.95)')
  g.addColorStop(0.45, 'rgba(220, 198, 165, 0.65)')
  g.addColorStop(1, 'rgba(150, 120, 85, 0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(c, c, c, 0, Math.PI * 2)
  ctx.fill()
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

/** Wheel & track mud/water splash particles kicked up on the dirt trail and in the creek. */
export class MudSpray {
  readonly object: Points
  private readonly positions = new Float32Array(MAX_DROPS * 3)
  private readonly colors = new Float32Array(MAX_DROPS * 3)
  private readonly vx = new Float32Array(MAX_DROPS)
  private readonly vy = new Float32Array(MAX_DROPS)
  private readonly vz = new Float32Array(MAX_DROPS)
  private readonly life = new Float32Array(MAX_DROPS)
  private readonly maxLife = new Float32Array(MAX_DROPS)
  private readonly posAttr: BufferAttribute
  private readonly colAttr: BufferAttribute
  private readonly point = new Vector3()
  private cursor = 0
  private carry = 0
  private seed = 0x517cc1b7

  constructor() {
    const geometry = new BufferGeometry()
    this.posAttr = new BufferAttribute(this.positions, 3)
    this.posAttr.setUsage(DynamicDrawUsage)
    this.colAttr = new BufferAttribute(this.colors, 3)
    this.colAttr.setUsage(DynamicDrawUsage)
    geometry.setAttribute('position', this.posAttr)
    geometry.setAttribute('color', this.colAttr)

    const material = new PointsMaterial({
      map: makeDropTexture(),
      size: 0.42,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      blending: NormalBlending,
    })

    this.object = new Points(geometry, material)
    this.object.frustumCulled = false
    this.object.renderOrder = 3
    for (let i = 0; i < MAX_DROPS; i++) this.positions[i * 3 + 1] = -999
  }

  private rand() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  clear() {
    this.life.fill(0)
    for (let i = 0; i < MAX_DROPS; i++) this.positions[i * 3 + 1] = -999
    this.posAttr.needsUpdate = true
    this.carry = 0
  }

  update(vehicle: LandVehicle, dt: number) {
    if (dt <= 0) return
    const speed = Math.abs(vehicle.speed)
    const onGround = vehicle.position.y - groundHeight(vehicle.position.x, vehicle.position.z) < 0.35
    const trail = trailBlend(vehicle.position.x, vehicle.position.z)
    const inCreek = Math.abs(vehicle.position.x - streamCenterX(vehicle.position.z)) < 3.6
    // Grass and leaf litter stay clean: only packed dirt and creek water kick up spray.
    if (onGround && speed > 2.2 && (inCreek || trail > 0.25)) {
      const rate = Math.min(220, speed * (inCreek ? 16 : 11))
      this.carry += rate * dt
      const emit = Math.min(16, Math.floor(this.carry))
      this.carry -= emit

      const halfW = vehicle.spec.track * 0.48
      const rearZ = (vehicle.speed >= 0 ? 1 : -1) * vehicle.spec.wheelbase * 0.52
      const frontZ = -rearZ * 0.85
      const fx = Math.sin(vehicle.heading) * (vehicle.speed >= 0 ? -1 : 1)
      const fz = -Math.cos(vehicle.heading) * (vehicle.speed >= 0 ? -1 : 1)
      const rx = Math.cos(vehicle.heading)
      const rz = Math.sin(vehicle.heading)

      for (let e = 0; e < emit; e++) {
        const side = e % 2 === 0 ? -1 : 1
        const axleZ = e % 4 === 3 ? frontZ : rearZ
        vehicle.local(this.point, side * halfW + (this.rand() - 0.5) * 0.22, 0.16, axleZ)
        const idx = this.cursor
        this.cursor = (this.cursor + 1) % MAX_DROPS
        const j = idx * 3
        this.positions[j] = this.point.x
        this.positions[j + 1] = this.point.y
        this.positions[j + 2] = this.point.z

        const kick = (1.6 + this.rand() * 2.4) * Math.min(1.6, speed * 0.08)
        const spread = (this.rand() - 0.5) * 1.8 + side * 0.62
        this.vx[idx] = vehicle.velocity.x * 0.25 + fx * kick + rx * spread
        this.vy[idx] = 1.2 + this.rand() * 2.2 * Math.min(1.45, speed * 0.07)
        this.vz[idx] = vehicle.velocity.z * 0.25 + fz * kick + rz * spread
        const ttl = 0.28 + this.rand() * 0.28
        this.life[idx] = ttl
        this.maxLife[idx] = ttl

        // Bright water splashes in the creek/puddles, rich brown mud on the road/soil.
        const wet = inCreek || (trail > 0.35 && this.rand() > 0.42)
        const shade = wet ? 0.72 + this.rand() * 0.26 : 0.34 + this.rand() * 0.22
        const c = inCreek
          ? new Color(shade * 0.84, shade * 0.94, shade)
          : new Color(shade, shade * (wet ? 0.9 : 0.74), shade * (wet ? 0.72 : 0.52))
        this.colors[j] = c.r
        this.colors[j + 1] = c.g
        this.colors[j + 2] = c.b
      }
    }

    for (let i = 0; i < MAX_DROPS; i++) {
      if (this.life[i] <= 0) continue
      this.life[i] -= dt
      const j = i * 3
      if (this.life[i] <= 0) {
        this.positions[j + 1] = -999
        continue
      }
      this.vy[i] -= 9.81 * dt
      this.positions[j] += this.vx[i] * dt
      this.positions[j + 1] += this.vy[i] * dt
      this.positions[j + 2] += this.vz[i] * dt
      const fade = Math.max(0, this.life[i] / this.maxLife[i])
      this.colors[j] *= 0.96 + 0.04 * fade
      this.colors[j + 1] *= 0.96 + 0.04 * fade
      this.colors[j + 2] *= 0.96 + 0.04 * fade
    }
    this.posAttr.needsUpdate = true
    this.colAttr.needsUpdate = true
  }
}
