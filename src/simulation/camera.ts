import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { clamp, damp } from './math.ts'
import type { Craft, CraftKind } from './craft.ts'

const nearRange = 8.8
const farRange = 55
const zoomSpan = Math.log(farRange / nearRange)

export type CameraMode = 'chase' | 'pov'
type CameraCraft = Pick<Craft, 'position' | 'heading'> & { attitude?: Quaternion }

export type CameraSurface = {
  height(x: number, z: number): number
  rogue?: { height(x: number, z: number): number }
  /** Solid trunks and boulders the camera must not sit behind or inside. */
  obstacles?: { clearFraction(ax: number, az: number, bx: number, bz: number, radius?: number): number }
}

// Driver / pilot eye positions in each craft's local frame (x right, y up, bow -Z).
const povEyes: Record<string, readonly [number, number, number]> = {
  'boat:rescue': [0, 3.12, -2.45],
  'boat:rbs3': [0, 1.85, -1.45],
  'helicopter:rescue': [0, 2.05, -2.35],
  'helicopter:mh60r': [0, 2.05, -2.4],
  'helicopter:apache': [0, 1.75, -2.6],
  'helicopter:k52': [0, 1.85, -2.5],
  'land-vehicle:f150': [0.36, 1.72, -0.1],
  'land-vehicle:humvee': [0.42, 1.82, -0.35],
  'land-vehicle:lynx-kf41': [0.35, 2.15, -1.7],
  'land-vehicle:m2-bradley': [0.35, 2.05, -1.55],
}
const defaultEyes = {
  boat: [0, 2.4, -1.5],
  helicopter: [0, 2, -2.3],
  'land-vehicle': [0.36, 1.72, -0.1],
} as const satisfies Record<string, readonly [number, number, number]>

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
  private mode: CameraMode = 'chase'
  private aspect = 1
  private readonly eye = new Vector3(0, 2.4, -1.5)
  private povYaw = 0
  private povPitch = 0
  private currentPovYaw = 0
  private currentPovPitch = 0
  private readonly base = new Quaternion()
  private readonly lookYaw = new Quaternion()
  private readonly lookPitch = new Quaternion()
  private readonly euler = new Euler(0, 0, 0, 'YXZ')
  private readonly up = new Vector3(0, 1, 0)
  private readonly right = new Vector3(1, 0, 0)

  get cameraMode() {
    return this.mode
  }

  get isPov() {
    return this.mode === 'pov'
  }

  /** Switch between the orbiting chase camera and the first-person POV camera. */
  toggleMode() {
    return this.setMode(this.mode === 'chase' ? 'pov' : 'chase')
  }

  setMode(mode: CameraMode) {
    if (mode === this.mode) return this.mode
    this.mode = mode
    this.povYaw = this.povPitch = this.currentPovYaw = this.currentPovPitch = 0
    if (mode === 'chase') this.started = false
    this.applyFov()
    return this.mode
  }

  private applyFov() {
    if (this.mode === 'pov') {
      const base = clamp(72 + (1.45 - this.aspect) * 18, 64, 98)
      this.camera.fov = clamp(base * (1.25 - 0.5 * this.zoomRatio), 32, 100)
    } else {
      this.camera.fov = clamp(44 + (1.45 - this.aspect) * 31, 44, 78)
    }
    this.camera.updateProjectionMatrix()
  }

  resize(aspect: number) {
    this.aspect = aspect
    this.camera.aspect = aspect
    this.applyFov()
  }

  pan(dx: number, dy: number) {
    if (this.mode === 'pov') {
      // Look around from the seat instead of orbiting the craft.
      this.povYaw = clamp(this.povYaw - dx * 0.0047, -2.5, 2.5)
      this.povPitch = clamp(this.povPitch - dy * 0.0038, -0.95, 0.8)
      return
    }
    this.yaw -= dx * 0.0047
    this.tilt = clamp(this.tilt + dy * 0.0038, -0.179, 1.31)
  }

  // Equal distances along the ruler should give equal changes in magnification.
  get zoomRatio() {
    return Math.log(farRange / this.range) / zoomSpan
  }

  set zoomRatio(value: number) {
    this.range = clamp(farRange * Math.exp(-clamp(value, 0, 1) * zoomSpan), nearRange, farRange)
    this.applyFov()
  }

  zoom(delta: number) {
    this.range = clamp(this.range * Math.exp(clamp(delta, -1, 1)), nearRange, farRange)
    this.applyFov()
  }

  // A helicopter and its rotor need a wider frame than a small boat.
  setCraft(kind: CraftKind | 'land-vehicle', model?: string) {
    this.scale = kind === 'helicopter' ? 1.4 : 1
    const fallback = kind === 'land-vehicle' ? 'f150' : 'rescue'
    const eye = povEyes[`${kind}:${model ?? fallback}`] ?? defaultEyes[kind]
    this.eye.set(eye[0], eye[1], eye[2])
  }

  reset() {
    this.povYaw = this.povPitch = this.currentPovYaw = this.currentPovPitch = 0
    // In POV, recenter the look direction without discarding the chosen zoom
    // or the orbit settings the chase camera should return to.
    if (this.mode === 'pov') return
    this.yaw = Math.round(this.yaw / (2 * Math.PI)) * 2 * Math.PI + 0.623
    this.tilt = 0.093
    this.range = 18.65
    this.applyFov()
  }

  /** Snap the chase camera behind the craft after starting a fresh mission. */
  restart() {
    this.reset()
    this.started = false
    this.lift = 0
  }

  update(craft: CameraCraft, sea: CameraSurface | null, dt: number) {
    const { camera } = this
    if (this.mode === 'pov') {
      this.currentPovYaw = damp(this.currentPovYaw, this.povYaw, 22, dt)
      this.currentPovPitch = damp(this.currentPovPitch, this.povPitch, 22, dt)
      const base =
        craft.attitude ?? this.base.setFromEuler(this.euler.set(0, -craft.heading, 0))
      camera.position.copy(this.eye).applyQuaternion(base).add(craft.position)
      this.lookYaw.setFromAxisAngle(this.up, this.currentPovYaw)
      this.lookPitch.setFromAxisAngle(this.right, this.currentPovPitch)
      camera.quaternion.copy(base).multiply(this.lookYaw).multiply(this.lookPitch)
      return
    }
    const { target } = this
    if (!this.started) {
      this.currentYaw = this.yaw
      this.currentTilt = this.tilt
      this.currentRange = this.range
      this.currentScale = this.scale
      this.track = craft.heading
    }
    this.currentYaw = damp(this.currentYaw, this.yaw, 19, dt)
    this.currentTilt = damp(this.currentTilt, this.tilt, 18, dt)
    this.currentRange = damp(this.currentRange, this.range, 11, dt)
    this.currentScale = damp(this.currentScale, this.scale, 3, dt)
    this.track = damp(this.track, craft.heading, 4.8, dt)
    const a = this.currentYaw - this.track
    const d = this.currentRange * clamp(0.52 / camera.aspect, 1, 1.5) * this.currentScale
    const dist = d * Math.cos(this.currentTilt)
    let x = craft.position.x + dist * Math.sin(a)
    let z = craft.position.z + dist * Math.cos(a)
    if (sea?.obstacles) {
      // Pull the camera in front of any trunk between it and the vehicle, fast
      // when something steps in the way and slowly when the view reopens.
      const clear = sea.obstacles.clearFraction(craft.position.x, craft.position.z, x, z, 0.7)
      const wanted = this.started ? clear : Math.max(0.3, clear)
      this.occlusion = damp(this.occlusion, Math.max(0.3, wanted), wanted < this.occlusion ? 16 : 2.2, dt)
      x = craft.position.x + (x - craft.position.x) * this.occlusion
      z = craft.position.z + (z - craft.position.z) * this.occlusion
    } else this.occlusion = 1
    const carrier = sea?.rogue?.height(craft.position.x, craft.position.z) ?? 0
    const base = craft.position.y - carrier
    if (!this.started) this.height = base
    this.height = damp(this.height, base, 5.7, dt)
    const targetY = carrier + 2.53 + 0.55 * this.height + 0.45 * base
    const cameraY = carrier + 2.53 + this.height * 0.81 + d * Math.sin(this.currentTilt)
    const floor = sea ? sea.height(x, z) + 1.04 : 0.8
    let safety = floor
    if (sea) {
      for (let i = 1; i <= 6; i++) {
        const t = i * 0.103
        const hill = sea.height(x + (craft.position.x - x) * t, z + (craft.position.z - z) * t)
        const clearance = (hill + 0.65 - t * targetY) / (1 - t)
        safety = Math.max(safety, clearance)
      }
    }
    const extra = Math.max(0, safety - cameraY)
    this.lift = this.started ? damp(this.lift, extra, extra > this.lift ? 11 : 2.7, dt) : extra
    this.started = true
    target.set(craft.position.x, targetY, craft.position.z)
    camera.position.set(x, Math.max(floor, cameraY + this.lift), z)
    camera.lookAt(target)
  }
}
