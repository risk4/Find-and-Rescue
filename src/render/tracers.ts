import {
  AdditiveBlending,
  BoxGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three'
import type { Tracer } from '../simulation/guns.ts'

const MAX_TRACERS = 128
const FLASH_LIFE = 0.055
const zAxis = new Vector3(0, 0, 1)
const forward = new Vector3()

// Lightweight GPU streaks + a muzzle flash. There are only a handful of live
// rounds at a time even at 650 rpm, so one instanced draw call is ample.
export class Tracers {
  readonly group = new Group()
  private readonly streaks: InstancedMesh
  private readonly flash: Mesh
  private readonly dummy = new Object3D()
  private readonly dir = new Vector3()
  private readonly flashPos = new Vector3()
  private readonly flashDir = new Vector3(0, 0, -1)
  private flashSize = 0.4
  private flashTime = 0

  constructor() {
    const streakMaterial = new MeshBasicMaterial({
      color: 0xffc66e,
      toneMapped: false,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    streakMaterial.color.setRGB(3.4, 2.2, 0.86)
    this.streaks = new InstancedMesh(new BoxGeometry(1, 1, 1), streakMaterial, MAX_TRACERS)
    this.streaks.instanceMatrix.setUsage(DynamicDrawUsage)
    this.streaks.count = 0
    this.streaks.frustumCulled = false
    this.streaks.renderOrder = 4

    const flashMaterial = new MeshBasicMaterial({
      color: 0xffd891,
      toneMapped: false,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    flashMaterial.color.setRGB(5.2, 2.9, 0.82)
    this.flash = new Mesh(new SphereGeometry(1, 10, 8), flashMaterial)
    this.flash.visible = false
    this.flash.frustumCulled = false
    this.flash.renderOrder = 5
    this.group.add(this.streaks, this.flash)
  }

  flashAt(position: Vector3, direction: Vector3, size: number) {
    this.flashPos.copy(position)
    this.flashDir.copy(direction).normalize()
    this.flashSize = size
    this.flashTime = FLASH_LIFE
  }

  clear() {
    this.streaks.count = 0
    this.flash.visible = false
    this.flashTime = 0
  }

  update(tracers: Tracer[], dt: number) {
    const count = Math.min(MAX_TRACERS, tracers.length)
    const offset = tracers.length - count
    for (let i = 0; i < count; i++) {
      const t = tracers[offset + i]
      this.dir.set(t.vx, t.vy, t.vz)
      const speed = this.dir.length()
      if (speed > 0.0001) this.dir.divideScalar(speed)
      else this.dir.set(0, 0, -1)
      const length = Math.min(22, Math.max(2.4, speed * 0.016))
      // The leading edge sits at the simulated point; the tail trails behind.
      this.dummy.position.set(
        t.x - this.dir.x * length * 0.5,
        t.y - this.dir.y * length * 0.5,
        t.z - this.dir.z * length * 0.5,
      )
      this.dummy.quaternion.setFromUnitVectors(zAxis, this.dir)
      const brightness = t.dim ?? 1
      this.dummy.scale.set(t.width * brightness, t.width * brightness, length * brightness)
      this.dummy.updateMatrix()
      this.streaks.setMatrixAt(i, this.dummy.matrix)
    }
    this.streaks.count = count
    this.streaks.instanceMatrix.needsUpdate = true

    if (this.flashTime > 0) {
      this.flashTime = Math.max(0, this.flashTime - Math.max(0, dt))
      if (this.flashTime > 0) {
        const k = this.flashTime / FLASH_LIFE
        const size = this.flashSize * (0.72 + 0.5 * k)
        forward.copy(this.flashDir)
        this.flash.position.copy(this.flashPos).addScaledVector(forward, size * 0.34)
        this.flash.quaternion.setFromUnitVectors(zAxis, forward)
        this.flash.scale.set(size * 0.42, size * 0.42, size * 1.38)
        this.flash.visible = true
      } else {
        this.flash.visible = false
      }
    } else if (this.flash.visible) {
      this.flash.visible = false
    }
  }
}
