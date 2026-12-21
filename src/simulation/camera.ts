import { PerspectiveCamera, Vector3 } from 'three'
import { clamp, damp } from './math.ts'
import type { Craft, CraftKind } from './craft.ts'

const nearRange = 8.8
const farRange = 55
const zoomSpan = Math.log(farRange / nearRange)

export type CameraSurface = {
  height(x: number, z: number): number
  rogue?: { height(x: number, z: number): number }
  /** Solid trunks and boulders the camera must not sit behind or inside. */
  obstacles?: { clearFraction(ax: number, az: number, bx: number, bz: number, radius?: number): number }
}

export class Chase {
  readonly camera = new PerspectiveCamera(44, 1, 0.11, 1900)
  private target = new Vector3()
  private yaw = 0.623
  private tilt = 0.093
  private range = 18.65
  private currentYaw = this.yaw
  private currentTilt = this.tilt
  private currentRange = this.range
  private lift = 0
  private track = 0
  private height = 0
  private started = false
  private scale = 1
  private currentScale = 1
  private occlusion = 1

  resize(aspect: number) {
    this.camera.aspect = aspect
    this.camera.fov = clamp(44 + (1.45 - aspect) * 31, 44, 78)
    this.camera.updateProjectionMatrix()
  }

  pan(dx: number, dy: number) {
    this.yaw -= dx * 0.0047
    this.tilt = clamp(this.tilt + dy * 0.0038, -0.179, 1.31)
  }

  // Equal distances along the ruler should give equal changes in magnification.
  get zoomRatio() {
    return Math.log(farRange / this.range) / zoomSpan
  }

  set zoomRatio(value: number) {
    this.range = clamp(farRange * Math.exp(-clamp(value, 0, 1) * zoomSpan), nearRange, farRange)
  }

  zoom(delta: number) {
    this.range = clamp(this.range * Math.exp(clamp(delta, -1, 1)), nearRange, farRange)
  }

  // A helicopter and its rotor need a wider frame than a small boat.
  setCraft(kind: CraftKind) {
    this.scale = kind === 'helicopter' ? 1.4 : 1
  }

  reset() {
    this.yaw = Math.round(this.yaw / (2 * Math.PI)) * 2 * Math.PI + 0.623
    this.tilt = 0.093
    this.range = 18.65
  }

  /** Snap the chase camera behind the craft after starting a fresh mission. */
  restart() {
    this.reset()
    this.started = false
    this.lift = 0
  }

  update(boat: Pick<Craft, 'position' | 'heading'>, sea: CameraSurface | null, dt: number) {
    const { camera, target } = this
    if (!this.started) {
      this.currentYaw = this.yaw
      this.currentTilt = this.tilt
      this.currentRange = this.range
      this.currentScale = this.scale
      this.track = boat.heading
    }
    this.currentYaw = damp(this.currentYaw, this.yaw, 19, dt)
    this.currentTilt = damp(this.currentTilt, this.tilt, 18, dt)
    this.currentRange = damp(this.currentRange, this.range, 11, dt)
    this.currentScale = damp(this.currentScale, this.scale, 3, dt)
    this.track = damp(this.track, boat.heading, 4.8, dt)
    const a = this.currentYaw - this.track
    const d = this.currentRange * clamp(0.52 / camera.aspect, 1, 1.5) * this.currentScale
    const dist = d * Math.cos(this.currentTilt)
    let x = boat.position.x + dist * Math.sin(a)
    let z = boat.position.z + dist * Math.cos(a)
    if (sea?.obstacles) {
      // Pull the camera in front of any trunk between it and the vehicle, fast
      // when something steps in the way and slowly when the view reopens.
      const clear = sea.obstacles.clearFraction(boat.position.x, boat.position.z, x, z, 0.7)
      const wanted = this.started ? clear : Math.max(0.3, clear)
      this.occlusion = damp(this.occlusion, Math.max(0.3, wanted), wanted < this.occlusion ? 16 : 2.2, dt)
      x = boat.position.x + (x - boat.position.x) * this.occlusion
      z = boat.position.z + (z - boat.position.z) * this.occlusion
    } else this.occlusion = 1
    const carrier = sea?.rogue?.height(boat.position.x, boat.position.z) ?? 0
    const base = boat.position.y - carrier
    if (!this.started) this.height = base
    this.height = damp(this.height, base, 5.7, dt)
    const targetY = carrier + 2.53 + 0.55 * this.height + 0.45 * base
    const cameraY = carrier + 2.53 + this.height * 0.81 + d * Math.sin(this.currentTilt)
    const floor = sea ? sea.height(x, z) + 1.04 : 0.8
    let safety = floor
    if (sea) {
      for (let i = 1; i <= 6; i++) {
        const t = i * 0.103
        const hill = sea.height(x + (boat.position.x - x) * t, z + (boat.position.z - z) * t)
        const clearance = (hill + 0.65 - t * targetY) / (1 - t)
        safety = Math.max(safety, clearance)
      }
    }
    const extra = Math.max(0, safety - cameraY)
    this.lift = this.started ? damp(this.lift, extra, extra > this.lift ? 11 : 2.7, dt) : extra
    this.started = true
    target.set(boat.position.x, targetY, boat.position.z)
    camera.position.set(x, Math.max(floor, cameraY + this.lift), z)
    camera.lookAt(target)
  }
}
