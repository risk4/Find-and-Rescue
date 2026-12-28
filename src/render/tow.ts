import {
  AdditiveBlending,
  Box3,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  Object3D,
  PointLight,
  RingGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { TowMissile } from '../simulation/land-vehicle.ts'

export const TOW_MODEL_PATH = 'models/others/camouflage-coated_missiles.glb'
// The real BGM-71 is 1.5 m long, but at 300 m/s it is only a few pixels wide
// from the chase camera. Game-play readability needs a slightly larger body.
const TOW_MODEL_LENGTH = 2.8
const TOW_HALF_LENGTH = TOW_MODEL_LENGTH / 2

const forward = new Vector3(0, 0, 1)
const direction = new Vector3()

/** Centers the imported missile, puts its long axis on +Z and scales it to 2.8 m. */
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
const TRAIL_LIFE = 1.05
const TRAIL_WIDTH = 0.16
const MAX_SMOKE_PUFFS = 72
const MAX_HOT_PUFFS = 16
const MAX_BLAST_FIRE = 28
const MAX_BLAST_SMOKE = 24
const MAX_BLAST_SPARKS = 24
const MAX_BLAST_RINGS = 3
/** Spacing of lingering exhaust smoke puffs left along the flight path. */
const FLIGHT_SMOKE_SPACING = 7

/** Soft round particle texture: hides the quad edge so puffs never look boxy. */
function makePuffTexture() {
  if (typeof document === 'undefined') return null
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const c = size / 2
  const gradient = ctx.createRadialGradient(c, c, 1, c, c, c)
  gradient.addColorStop(0, 'rgba(255,255,255,0.95)')
  gradient.addColorStop(0.38, 'rgba(255,255,255,0.58)')
  gradient.addColorStop(0.72, 'rgba(255,255,255,0.18)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** Fades both ends of each short contrail segment so joints stay seamless. */
function makeTrailTexture() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 16
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createLinearGradient(0, 0, 0, 64)
  gradient.addColorStop(0, 'rgba(255,255,255,0)')
  gradient.addColorStop(0.22, 'rgba(255,255,255,0.38)')
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.9)')
  gradient.addColorStop(0.78, 'rgba(255,255,255,0.38)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 16, 64)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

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
  /** Distance flown since the last exhaust smoke puff, in metres. */
  carry: number
}

interface BlastRing {
  mesh: Mesh
  material: MeshBasicMaterial
  age: number
  life: number
  from: number
  to: number
  opacity: number
  active: boolean
}

interface Puff {
  sprite: Sprite
  material: SpriteMaterial
  vx: number
  vy: number
  vz: number
  age: number
  life: number
  size: number
  grow: number
  opacity: number
  drag: number
  rise: number
}

/**
 * BGM-71 TOW missiles in flight: the imported missile body with a soft exhaust
 * glow, plus shaded backblast smoke and a fading contrail. Pooled sprites keep
 * launches allocation-free and avoid opaque additive blobs at the launcher.
 */
export class TowMissileView {
  readonly group = new Group()
  /** Fading exhaust trail and backblast smoke, drawn behind the missile markers. */
  readonly trailGroup = new Group()
  private readonly markers: Object3D[] = []
  private template: Object3D | null = null
  private readonly bodyGeometry: CylinderGeometry
  private readonly noseGeometry: CylinderGeometry
  private readonly bodyMaterial = new MeshBasicMaterial({ color: 0x83906c, toneMapped: false })
  private readonly noseMaterial = new MeshBasicMaterial({ color: 0xc85d3e, toneMapped: false })
  private readonly glowMaterial: SpriteMaterial
  private readonly flameMaterial: SpriteMaterial
  private readonly puffTexture = makePuffTexture()
  private readonly trailGeometry: CylinderGeometry
  private readonly trailMaterial: MeshBasicMaterial
  private readonly trail: InstancedMesh
  private readonly segments: TrailSegment[] = []
  private readonly smokePuffs: Puff[]
  private readonly hotPuffs: Puff[]
  private readonly blastFirePuffs: Puff[]
  private readonly blastSmokePuffs: Puff[]
  private readonly blastSparkPuffs: Puff[]
  private readonly blastRings: BlastRing[]
  private readonly blastLight = new PointLight(0xffb15c, 0, 46, 1.7)
  private blastLightTime = 0
  private blastLightLife = 0.24
  private previous = new WeakMap<TowMissile, PreviousPoint>()
  /** Tail position recorded at launch, used to draw the first frame's trail. */
  private pendingLaunch: { x: number; y: number; z: number } | null = null
  private readonly dummy = new Object3D()
  private readonly trailColor = new Color()
  private seed = 0x7f4a7c15

  constructor() {
    this.bodyGeometry = new CylinderGeometry(0.095, 0.095, TOW_MODEL_LENGTH, 12)
    this.bodyGeometry.rotateX(Math.PI / 2)
    this.noseGeometry = new CylinderGeometry(0.02, 0.095, 0.42, 12)
    this.noseGeometry.rotateX(Math.PI / 2)
    this.glowMaterial = new SpriteMaterial({
      map: this.puffTexture,
      color: 0xffc46b,
      toneMapped: false,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      fog: false,
      blending: AdditiveBlending,
    })
    this.flameMaterial = new SpriteMaterial({
      map: this.puffTexture,
      color: 0xff8a3c,
      toneMapped: false,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: false,
      blending: AdditiveBlending,
    })
    this.trailGeometry = new CylinderGeometry(0.5, 0.5, 1, 8)
    this.trailGeometry.rotateX(Math.PI / 2)
    this.trailMaterial = new MeshBasicMaterial({
      map: makeTrailTexture(),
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
    this.smokePuffs = this.makePuffPool(MAX_SMOKE_PUFFS, false)
    this.hotPuffs = this.makePuffPool(MAX_HOT_PUFFS, true)
    this.blastFirePuffs = this.makePuffPool(MAX_BLAST_FIRE, true, 'tow-blast-fire')
    this.blastSmokePuffs = this.makePuffPool(MAX_BLAST_SMOKE, false, 'tow-blast-smoke')
    this.blastSparkPuffs = this.makePuffPool(MAX_BLAST_SPARKS, true, 'tow-blast-spark')
    this.blastRings = []
    const ringGeometry = new RingGeometry(0.72, 1, 36)
    ringGeometry.rotateX(-Math.PI / 2)
    for (let i = 0; i < MAX_BLAST_RINGS; i++) {
      const material = new MeshBasicMaterial({
        map: makeTrailTexture(),
        color: 0xffb56b,
        toneMapped: false,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      })
      const mesh = new Mesh(ringGeometry, material)
      mesh.name = 'tow-blast-ring'
      mesh.visible = false
      mesh.frustumCulled = false
      mesh.renderOrder = 4
      this.trailGroup.add(mesh)
      this.blastRings.push({ mesh, material, age: 0, life: 0.55, from: 1, to: 10, opacity: 0.85, active: false })
    }
    this.blastLight.name = 'tow-blast-light'
    this.trailGroup.add(this.blastLight)
    if (typeof document !== 'undefined') void this.loadModel()
  }

  private makePuffPool(count: number, additive: boolean, name = ''): Puff[] {
    const pool: Puff[] = []
    for (let i = 0; i < count; i++) {
      const material = new SpriteMaterial({
        map: this.puffTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        blending: additive ? AdditiveBlending : NormalBlending,
      })
      const sprite = new Sprite(material)
      sprite.name = name
      sprite.visible = false
      sprite.renderOrder = additive ? 4 : 3
      this.trailGroup.add(sprite)
      pool.push({
        sprite,
        material,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0,
        size: 0,
        grow: 1,
        opacity: 0,
        drag: 0,
        rise: 0,
      })
    }
    return pool
  }

  private rand() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  private spawnPuff(
    pool: Puff[],
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    grow: number,
    color: number,
    opacity: number,
    drag: number,
    rise: number,
  ) {
    let puff = pool.find((candidate) => candidate.life <= 0 || candidate.age >= candidate.life)
    if (!puff) {
      puff = pool.reduce((oldest, candidate) =>
        candidate.age / candidate.life > oldest.age / oldest.life ? candidate : oldest,
      )
    }
    puff.vx = vx
    puff.vy = vy
    puff.vz = vz
    puff.age = 0
    puff.life = life
    puff.size = size
    puff.grow = grow
    puff.opacity = opacity
    puff.drag = drag
    puff.rise = rise
    puff.sprite.position.set(x, y, z)
    puff.sprite.scale.set(size, size, 1)
    puff.sprite.visible = true
    puff.material.color.setHex(color)
    puff.material.opacity = opacity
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
    body.name = 'tow-body'
    fallback.add(body)
    const nose = new Mesh(this.noseGeometry, this.noseMaterial)
    nose.name = 'tow-nose'
    nose.position.z = TOW_HALF_LENGTH - 0.15
    fallback.add(nose)
    marker.add(fallback)
    // Keep the exhaust sprites behind the tail so they mark the plume without
    // covering the missile body when viewed from the chase camera.
    const glow = new Sprite(this.glowMaterial)
    glow.name = 'tow-glow'
    glow.position.z = -TOW_HALF_LENGTH - 0.45
    glow.scale.set(0.85, 0.85, 1)
    marker.add(glow)
    const flame = new Sprite(this.flameMaterial)
    flame.name = 'tow-flame'
    flame.position.z = -TOW_HALF_LENGTH - 0.95
    flame.scale.set(0.62, 0.62, 1)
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

  /** Records soft backblast smoke, a brief warm flash and no opaque launch blob. */
  launch(x: number, y: number, z: number, dx: number, dy: number, dz: number) {
    const length = Math.hypot(dx, dy, dz) || 1
    const ux = dx / length
    const uy = dy / length
    const uz = dz / length
    // Horizontal perpendicular for a little lateral spread without a solid box.
    const sideX = -uz
    const sideZ = ux
    // Start the first contrail at the tube mouth itself, not behind the turret.
    this.pendingLaunch = { x, y, z }

    // Posterior vent cloud: several small puffs drift back and up, expanding
    // and fading like real launch smoke.
    for (let i = 0; i < 9; i++) {
      const back = 0.24 + this.rand() * 0.52
      const sideways = (this.rand() - 0.5) * 0.44
      const speed = 2.2 + this.rand() * 3.2 + i * 0.14
      this.spawnPuff(
        this.smokePuffs,
        x - ux * back + sideX * sideways,
        y - uy * back + 0.05 + this.rand() * 0.18,
        z - uz * back + sideZ * sideways,
        -ux * speed + sideX * (this.rand() - 0.5) * 1.4,
        -uy * speed + 0.35 + this.rand() * 0.55,
        -uz * speed + sideZ * (this.rand() - 0.5) * 1.4,
        0.8 + this.rand() * 0.7,
        0.26 + this.rand() * 0.24,
        1.7 + this.rand() * 1.2,
        i < 3 ? 0xd8cfbd : 0xa9a79e,
        0.3 + this.rand() * 0.2,
        1.7,
        0.28,
      )
    }

    // Short orange flash at the muzzle and in the immediate backblast.
    for (let i = 0; i < 5; i++) {
      const back = 0.05 + this.rand() * 0.26
      this.spawnPuff(
        this.hotPuffs,
        x - ux * back,
        y - uy * back + 0.04,
        z - uz * back,
        -ux * (1.6 + this.rand() * 2.8) + sideX * (this.rand() - 0.5),
        -uy * 2 + 0.25 + this.rand() * 0.35,
        -uz * (1.6 + this.rand() * 2.8) + sideZ * (this.rand() - 0.5),
        0.12 + this.rand() * 0.16,
        0.2 + this.rand() * 0.16,
        1.2,
        i === 0 ? 0xffd28a : 0xff9a45,
        0.68 + this.rand() * 0.2,
        4,
        0.1,
      )
    }
    // A tiny forward muzzle glint marks the warhead leaving the tube.
    this.spawnPuff(
      this.hotPuffs,
      x + ux * 0.16,
      y + uy * 0.16,
      z + uz * 0.16,
      ux * 2,
      uy * 2 + 0.1,
      uz * 2,
      0.1,
      0.24,
      1.4,
      0xffc36b,
      0.72,
      3,
      0,
    )
  }

  /**
   * Detonates the warhead: an expanding fireball, dark smoke column, sparks,
   * a shockwave ring and a brief point-light flash. Pools keep it allocation-free.
   */
  impact(x: number, y: number, z: number) {
    const tau = Math.PI * 2
    // Central white-hot flash and bright rolling fireball.
    for (let i = 0; i < 4; i++) {
      const angle = this.rand() * tau
      const spread = this.rand() * 0.5
      this.spawnPuff(
        this.blastFirePuffs,
        x + Math.cos(angle) * spread,
        y + 0.18 + this.rand() * 0.35,
        z + Math.sin(angle) * spread,
        Math.cos(angle) * (1 + this.rand() * 2),
        1.5 + this.rand() * 1.8,
        Math.sin(angle) * (1 + this.rand() * 2),
        0.16 + this.rand() * 0.14,
        2.4 + this.rand() * 1.4,
        2.2,
        i === 0 ? 0xfff7d6 : 0xffd37a,
        0.95,
        3.2,
        0.2,
      )
    }
    for (let i = 0; i < 18; i++) {
      const angle = this.rand() * tau
      const speed = 2.6 + this.rand() * 8.5
      const lift = 1.4 + this.rand() * 7.2
      const color = i % 3 === 0 ? 0xffd27a : i % 3 === 1 ? 0xff9838 : 0xf35a1d
      this.spawnPuff(
        this.blastFirePuffs,
        x + (this.rand() - 0.5) * 0.7,
        y + 0.2 + this.rand() * 0.8,
        z + (this.rand() - 0.5) * 0.7,
        Math.cos(angle) * speed,
        lift,
        Math.sin(angle) * speed,
        0.36 + this.rand() * 0.52,
        1.3 + this.rand() * 1.9,
        2.0 + this.rand() * 1.5,
        color,
        0.78 + this.rand() * 0.18,
        3.3,
        0.4,
      )
    }
    // Sparks thrown out and dragged down by gravity.
    for (let i = 0; i < 20; i++) {
      const angle = this.rand() * tau
      const speed = 9 + this.rand() * 22
      const up = 2 + this.rand() * 13
      this.spawnPuff(
        this.blastSparkPuffs,
        x + (this.rand() - 0.5) * 0.3,
        y + 0.15 + this.rand() * 0.5,
        z + (this.rand() - 0.5) * 0.3,
        Math.cos(angle) * speed,
        up,
        Math.sin(angle) * speed,
        0.32 + this.rand() * 0.45,
        0.12 + this.rand() * 0.16,
        0.4,
        i % 4 === 0 ? 0xfff1be : 0xffb24a,
        0.92,
        1.4,
        -10.5,
      )
    }
    // Thick smoke that lingers after the fireball has burned out.
    for (let i = 0; i < 16; i++) {
      const angle = this.rand() * tau
      const speed = 1.1 + this.rand() * 3.8
      const lift = 0.9 + this.rand() * 2.7
      const shade = i % 3 === 0 ? 0x29251f : i % 3 === 1 ? 0x514a41 : 0x746b5f
      this.spawnPuff(
        this.blastSmokePuffs,
        x + (this.rand() - 0.5) * 1.4,
        y + 0.3 + this.rand() * 1.2,
        z + (this.rand() - 0.5) * 1.4,
        Math.cos(angle) * speed,
        lift,
        Math.sin(angle) * speed,
        1.8 + this.rand() * 1.8,
        1.1 + this.rand() * 1.3,
        2.4 + this.rand() * 1.2,
        shade,
        0.52 + this.rand() * 0.24,
        1.05,
        0.85,
      )
    }
    // Ground shockwave ring.
    const ring =
      this.blastRings.find((candidate) => !candidate.active) ??
      this.blastRings.reduce((oldest, candidate) =>
        candidate.age / candidate.life > oldest.age / oldest.life ? candidate : oldest,
      )
    ring.age = 0
    ring.life = 0.55
    ring.from = 0.8
    ring.to = 9 + this.rand() * 3
    ring.opacity = 0.9
    ring.active = true
    ring.mesh.position.set(x, y + 0.05, z)
    ring.mesh.scale.setScalar(ring.from)
    ring.material.opacity = ring.opacity
    ring.mesh.visible = true
    // Brief orange light flash over the surroundings.
    this.blastLight.position.set(x, y + 0.75, z)
    this.blastLightLife = 0.24
    this.blastLightTime = this.blastLightLife
    this.blastLight.intensity = 900
  }

  /** Drops live markers and trails without waiting for them to expire. */
  clear() {
    this.segments.length = 0
    this.previous = new WeakMap()
    this.pendingLaunch = null
    this.trail.count = 0
    this.trail.visible = false
    for (const puff of [
      ...this.smokePuffs,
      ...this.hotPuffs,
      ...this.blastFirePuffs,
      ...this.blastSmokePuffs,
      ...this.blastSparkPuffs,
    ]) {
      puff.age = 0
      puff.life = 0
      puff.sprite.visible = false
    }
    for (const ring of this.blastRings) {
      ring.active = false
      ring.age = 0
      ring.mesh.visible = false
      ring.material.opacity = 0
    }
    this.blastLight.intensity = 0
    this.blastLightTime = 0
    for (const marker of this.markers) marker.visible = false
  }

  private updatePuffs(pool: Puff[], dt: number) {
    for (const puff of pool) {
      if (puff.life <= 0 || puff.age >= puff.life) continue
      puff.age += dt
      if (puff.age >= puff.life) {
        puff.sprite.visible = false
        continue
      }
      const t = puff.age / puff.life
      const slow = Math.exp(-puff.drag * dt)
      puff.vx *= slow
      puff.vy = puff.vy * slow + puff.rise * dt
      puff.vz *= slow
      const position = puff.sprite.position
      position.x += puff.vx * dt
      position.y += puff.vy * dt
      position.z += puff.vz * dt
      const size = puff.size * (1 + puff.grow * t)
      puff.sprite.scale.set(size, size, 1)
      puff.material.opacity = puff.opacity * Math.pow(1 - t, 1.4)
    }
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
    this.updatePuffs(this.smokePuffs, step)
    this.updatePuffs(this.hotPuffs, step)
    this.updatePuffs(this.blastFirePuffs, step)
    this.updatePuffs(this.blastSmokePuffs, step)
    this.updatePuffs(this.blastSparkPuffs, step)
    for (const ring of this.blastRings) {
      if (!ring.active) continue
      ring.age += step
      if (ring.age >= ring.life) {
        ring.active = false
        ring.mesh.visible = false
        ring.material.opacity = 0
        continue
      }
      const t = ring.age / ring.life
      const ease = 1 - Math.pow(1 - t, 3)
      const scale = ring.from + (ring.to - ring.from) * ease
      ring.mesh.scale.setScalar(scale)
      ring.material.opacity = ring.opacity * Math.pow(1 - t, 1.7)
    }
    if (this.blastLightTime > 0) {
      this.blastLightTime = Math.max(0, this.blastLightTime - step)
      const k = this.blastLightTime / this.blastLightLife
      this.blastLight.intensity = 900 * k * k
    } else if (this.blastLight.intensity !== 0) {
      this.blastLight.intensity = 0
    }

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
    // Track the tail, not the centre, so the trail and plume never draw over
    // the missile body itself.
    const tx = shot.x - direction.x * TOW_HALF_LENGTH
    const ty = shot.y - direction.y * TOW_HALF_LENGTH
    const tz = shot.z - direction.z * TOW_HALF_LENGTH
    let previous = this.previous.get(shot)
    if (!previous) {
      // Start the first contrail segment at the launcher tail so a whole frame
      // of travel (up to 20 m at the clamped timestep) is still drawn.
      const start = this.pendingLaunch ?? { x: tx, y: ty, z: tz }
      this.pendingLaunch = null
      previous = { x: start.x, y: start.y, z: start.z, carry: 0 }
      this.previous.set(shot, previous)
    }
    const dx = tx - previous.x
    const dy = ty - previous.y
    const dz = tz - previous.z
    const length = Math.hypot(dx, dy, dz)
    if (length < 0.04) return
    this.addSegment(
      previous.x,
      previous.y,
      previous.z,
      tx,
      ty,
      tz,
      TRAIL_LIFE,
      TRAIL_WIDTH,
      false,
    )

    // Leave a column of soft, lingering motor smoke along the flight path so
    // the shot stays readable after the fast missile has flown far away.
    const total = previous.carry + length
    const puffs = Math.min(4, Math.floor(total / FLIGHT_SMOKE_SPACING))
    if (puffs > 0) {
      const first = FLIGHT_SMOKE_SPACING - previous.carry
      for (let i = 0; i < puffs; i++) {
        const t = Math.min(1, (first + i * FLIGHT_SMOKE_SPACING) / length)
        const jitter = (this.rand() - 0.5) * 0.24
        const drift = 0.5 + this.rand() * 0.6
        this.spawnPuff(
          this.smokePuffs,
          previous.x + dx * t - direction.z * jitter,
          previous.y + dy * t + (this.rand() - 0.5) * 0.1,
          previous.z + dz * t + direction.x * jitter,
          direction.x * drift - direction.z * jitter,
          direction.y * drift + 0.12 + this.rand() * 0.2,
          direction.z * drift + direction.x * jitter,
          (1.05 + this.rand() * 0.55) * (1 + i * 0.05),
          0.42 + this.rand() * 0.2,
          2.8 + this.rand() * 1.2,
          i % 3 === 0 ? 0xf3efe4 : 0xdedbd2,
          0.4 + this.rand() * 0.16,
          1.1,
          0.16,
        )
      }
      previous.carry = total - puffs * FLIGHT_SMOKE_SPACING
    } else {
      previous.carry = total
    }
    previous.x = tx
    previous.y = ty
    previous.z = tz
  }

  private renderTrail() {
    const count = Math.min(MAX_TRAIL_SEGMENTS, this.segments.length)
    for (let i = 0; i < count; i++) {
      const segment = this.segments[i]
      const t = Math.max(0, Math.min(1, segment.age / segment.life))
      const fade = 1 - t
      const brightness = fade * Math.sqrt(fade)
      const width = segment.width * (1 + t * 1.6)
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
        this.trailColor.setRGB(0.82 * brightness, 0.43 * brightness, 0.16 * brightness)
      } else {
        this.trailColor.setRGB(0.5 * brightness, 0.49 * brightness, 0.44 * brightness)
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
