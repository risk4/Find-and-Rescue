import {
  AdditiveBlending,
  Box3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { TowMissile } from '../simulation/land-vehicle.ts'

export const TOW_MODEL_PATH = 'models/others/camouflage-coated_missiles.glb'
const TOW_MODEL_LENGTH = 1.5

const forward = new Vector3(0, 0, 1)
const direction = new Vector3()

/** Centers the imported missile, puts its long axis on +Z and scales it to 1.5 m. */
export function orientTowMissile(source: Object3D, targetLength = TOW_MODEL_LENGTH) {
  source.updateMatrixWorld(true)
  const bounds = new Box3().setFromObject(source)
  const size = bounds.getSize(new Vector3())
  const longest = Math.max(size.x, size.y, size.z)
  if (!Number.isFinite(longest) || longest < 0.01) throw new Error('Invalid TOW model bounds')
  const center = bounds.getCenter(new Vector3())
  source.position.sub(center)
  const oriented = new Group()
  if (size.x >= size.y && size.x >= size.z) oriented.rotation.y = -Math.PI / 2
  else if (size.y > size.x && size.y > size.z) oriented.rotation.x = Math.PI / 2
  oriented.scale.setScalar(targetLength / longest)
  oriented.add(source)
  return oriented
}

const MAX_TRAIL_SEGMENTS = 96
const TRAIL_LIFE = 0.9
const TRAIL_WIDTH = 0.24

interface TrailSegment {
  ax: number
  ay: number
  az: number
  bx: number
  by: number
  bz: number
  age: number
  life: number
  width: number
  hot: boolean
}

interface PreviousPoint {
  x: number
  y: number
  z: number
}

/**
 * BGM-71 TOW missiles in flight: a slim tube with a bright warhead nose, an
 * additive exhaust flame and a fading contrail. Pooled meshes keep launches
 * allocation-free, and the launch plume also marks point-blank detonations.
 */
export class TowMissileView {
  readonly group = new Group()
  /** Fading exhaust trail and backblast smoke, drawn behind the missile markers. */
  readonly trailGroup = new Group()
  private readonly markers: Object3D[] = []
  private template: Object3D | null = null
  private readonly bodyGeometry: CylinderGeometry
  private readonly noseGeometry: ConeGeometry
  private readonly glowGeometry: SphereGeometry
  private readonly flameGeometry: ConeGeometry
  private readonly bodyMaterial = new MeshBasicMaterial({ color: 0x83906c, toneMapped: false })
  private readonly noseMaterial = new MeshBasicMaterial({ color: 0xc85d3e, toneMapped: false })
  private readonly glowMaterial: MeshBasicMaterial
  private readonly flameMaterial: MeshBasicMaterial
  private readonly trailGeometry: CylinderGeometry
  private readonly trailMaterial: MeshBasicMaterial
  private readonly trail: InstancedMesh
  private readonly segments: TrailSegment[] = []
  private previous = new WeakMap<TowMissile, PreviousPoint>()
  private readonly dummy = new Object3D()
  private readonly trailColor = new Color()

  constructor() {
    this.bodyGeometry = new CylinderGeometry(0.11, 0.11, 1.5, 10)
    this.bodyGeometry.rotateX(Math.PI / 2)
    this.noseGeometry = new ConeGeometry(0.11, 0.34, 10)
    this.noseGeometry.rotateX(Math.PI / 2)
    this.glowGeometry = new SphereGeometry(0.26, 10, 8)
    this.flameGeometry = new ConeGeometry(0.17, 0.95, 8)
    this.flameGeometry.rotateX(-Math.PI / 2)
    this.glowMaterial = new MeshBasicMaterial({
      color: 0xffb45c,
      toneMapped: false,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      fog: false,
      blending: AdditiveBlending,
    })
    this.glowMaterial.color.setRGB(3.6, 2.1, 0.75)
    this.flameMaterial = new MeshBasicMaterial({
      color: 0xffa24a,
      toneMapped: false,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
      blending: AdditiveBlending,
    })
    this.flameMaterial.color.setRGB(4.8, 2.5, 0.72)
    this.trailGeometry = new CylinderGeometry(0.5, 0.5, 1, 6)
    this.trailGeometry.rotateX(Math.PI / 2)
    this.trailMaterial = new MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: AdditiveBlending,
    })
    this.trail = new InstancedMesh(this.trailGeometry, this.trailMaterial, MAX_TRAIL_SEGMENTS)
    this.trail.instanceMatrix.setUsage(DynamicDrawUsage)
    this.trail.frustumCulled = false
    this.trail.renderOrder = 4
    this.trail.visible = false
    this.trail.count = 0
    for (let i = 0; i < MAX_TRAIL_SEGMENTS; i++) this.trail.setColorAt(i, this.trailColor)
    this.trail.instanceColor?.setUsage(DynamicDrawUsage)
    this.trailGroup.add(this.trail)
    if (typeof document !== 'undefined') void this.loadModel()
  }

  private async loadModel() {
    try {
      const gltf = await new GLTFLoader().loadAsync(new URL(TOW_MODEL_PATH, document.baseURI).href)
      this.template = orientTowMissile(gltf.scene)
      this.template.name = 'tow-glb'
      for (const marker of this.markers) this.installModel(marker)
      this.bodyGeometry.dispose()
      this.noseGeometry.dispose()
      this.bodyMaterial.dispose()
      this.noseMaterial.dispose()
    } catch (error) {
      console.error(`Unable to load TOW model: ${TOW_MODEL_PATH}`, error)
    }
  }

  private installModel(marker: Object3D) {
    if (!this.template) return
    const fallback = marker.getObjectByName('tow-fallback')
    if (fallback) marker.remove(fallback)
    const model = this.template.clone(true)
    model.name = 'tow-glb-instance'
    marker.add(model)
  }

  private createMarker(): Object3D {
    const marker = new Group()
    const fallback = new Group()
    fallback.name = 'tow-fallback'
    const body = new Mesh(this.bodyGeometry, this.bodyMaterial)
    fallback.add(body)
    const nose = new Mesh(this.noseGeometry, this.noseMaterial)
    nose.position.z = 0.92
    fallback.add(nose)
    marker.add(fallback)
    const glow = new Mesh(this.glowGeometry, this.glowMaterial)
    glow.position.z = -0.72
    glow.scale.set(1, 1, 1.35)
    marker.add(glow)
    const flame = new Mesh(this.flameGeometry, this.flameMaterial)
    flame.position.z = -1.14
    marker.add(flame)
    this.installModel(marker)
    return marker
  }

  private addSegment(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    life: number,
    width: number,
    hot: boolean,
  ) {
    if (this.segments.length >= MAX_TRAIL_SEGMENTS) this.segments.shift()
    this.segments.push({ ax, ay, az, bx, by, bz, age: 0, life, width, hot })
  }

  /** Records the launch flash, backblast smoke and first contrail at the muzzle. */
  launch(x: number, y: number, z: number, dx: number, dy: number, dz: number) {
    const length = Math.hypot(dx, dy, dz) || 1
    const ux = dx / length
    const uy = dy / length
    const uz = dz / length
    // The launcher vents rearward; a wide pale puff plus a hot core make the
    // shot obvious even when the warhead detonates on a nearby threat.
    this.addSegment(
      x - ux * 0.12,
      y - uy * 0.12 + 0.04,
      z - uz * 0.12,
      x - ux * 1.15,
      y - uy * 1.15 + 0.28,
      z - uz * 1.15,
      1.25,
      0.72,
      false,
    )
    this.addSegment(
      x - ux * 0.04,
      y - uy * 0.04 + 0.02,
      z - uz * 0.04,
      x - ux * 0.58,
      y - uy * 0.58 + 0.12,
      z - uz * 0.58,
      0.42,
      0.36,
      true,
    )
  }

  /** Drops live markers and trails without waiting for them to expire. */
  clear() {
    this.segments.length = 0
    this.previous = new WeakMap()
    this.trail.count = 0
    this.trail.visible = false
    for (const marker of this.markers) marker.visible = false
  }

  update(shots: readonly TowMissile[], dt = 1 / 60) {
    const step = Math.max(0, dt)
    let write = 0
    for (let i = 0; i < this.segments.length; i++) {
      const segment = this.segments[i]
      segment.age += step
      if (segment.age < segment.life) this.segments[write++] = segment
    }
    this.segments.length = write

    while (this.markers.length < shots.length) {
      const marker = this.createMarker()
      this.group.add(marker)
      this.markers.push(marker)
    }
    for (let i = 0; i < this.markers.length; i++) {
      const marker = this.markers[i]
      if (i >= shots.length) {
        marker.visible = false
        continue
      }
      const shot = shots[i]
      marker.visible = true
      marker.position.set(shot.x, shot.y, shot.z)
      direction.set(shot.vx, shot.vy, shot.vz)
      if (direction.lengthSq() > 1e-6) {
        direction.normalize()
        this.recordFlight(shot)
      } else {
        this.previous.delete(shot)
      }
      if (direction.lengthSq() > 1e-6) marker.quaternion.setFromUnitVectors(forward, direction)
    }

    this.renderTrail()
  }

  private recordFlight(shot: TowMissile) {
    let previous = this.previous.get(shot)
    if (!previous) {
      // Start the contrail just behind the missile on its first visible frame.
      previous = {
        x: shot.x - direction.x * 1.45,
        y: shot.y - direction.y * 1.45,
        z: shot.z - direction.z * 1.45,
      }
      this.previous.set(shot, previous)
    }
    const length = Math.hypot(shot.x - previous.x, shot.y - previous.y, shot.z - previous.z)
    if (length < 0.04) return
    this.addSegment(
      previous.x,
      previous.y,
      previous.z,
      shot.x,
      shot.y,
      shot.z,
      TRAIL_LIFE,
      TRAIL_WIDTH,
      true,
    )
    previous.x = shot.x
    previous.y = shot.y
    previous.z = shot.z
  }

  private renderTrail() {
    const count = Math.min(MAX_TRAIL_SEGMENTS, this.segments.length)
    for (let i = 0; i < count; i++) {
      const segment = this.segments[i]
      const t = Math.max(0, Math.min(1, segment.age / segment.life))
      const fade = 1 - t
      const brightness = fade * fade
      const width = segment.width * (1 + t * 1.35)
      const sx = segment.bx - segment.ax
      const sy = segment.by - segment.ay
      const sz = segment.bz - segment.az
      const length = Math.hypot(sx, sy, sz) || 1
      direction.set(sx / length, sy / length, sz / length)
      this.dummy.position.set(
        (segment.ax + segment.bx) / 2,
        (segment.ay + segment.by) / 2,
        (segment.az + segment.bz) / 2,
      )
      this.dummy.quaternion.setFromUnitVectors(forward, direction)
      this.dummy.scale.set(width, width, Math.max(0.08, length + width * 0.45))
      this.dummy.updateMatrix()
      this.trail.setMatrixAt(i, this.dummy.matrix)
      if (segment.hot) {
        this.trailColor.setRGB(3.1 * brightness, 2.05 * brightness, 0.95 * brightness)
      } else {
        this.trailColor.setRGB(1.5 * brightness, 1.32 * brightness, 1.08 * brightness)
      }
      this.trail.setColorAt(i, this.trailColor)
    }
    this.trail.count = count
    this.trail.visible = count > 0
    if (count > 0) {
      this.trail.instanceMatrix.needsUpdate = true
      if (this.trail.instanceColor) this.trail.instanceColor.needsUpdate = true
    }
  }
}
