import {
  AnimationMixer,
  Box3,
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type BufferGeometry,
  type Material,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { forestThreatSpecs, type ForestThreat, type ForestThreatKind } from '../simulation/forest-threats.ts'

const unitBox = new BoxGeometry(1, 1, 1)
const unitSphere = new SphereGeometry(1, 10, 8)
const unitCone = new ConeGeometry(1, 1, 8)
const unitCylinder = new CylinderGeometry(1, 1, 1, 8)
const unitRing = new RingGeometry(0.92, 1.22, 28)

const materials = {
  wolf: new MeshStandardMaterial({ color: 0x7c8288, roughness: 0.95 }),
  wolfDark: new MeshStandardMaterial({ color: 0x50555b, roughness: 0.95 }),
  bear: new MeshStandardMaterial({ color: 0x5f4028, roughness: 0.95 }),
  bearSnout: new MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.95 }),
  tiger: new MeshStandardMaterial({ color: 0xd08a34, roughness: 0.9 }),
  stripe: new MeshStandardMaterial({ color: 0x1e1b17, roughness: 0.95 }),
  zombieSkin: new MeshStandardMaterial({ color: 0x7c9a6c, roughness: 0.95 }),
  zombieCloth: new MeshStandardMaterial({ color: 0x3d4658, roughness: 0.95 }),
  zombiePants: new MeshStandardMaterial({ color: 0x2d3340, roughness: 0.95 }),
  giantSkin: new MeshStandardMaterial({ color: 0x5a6350, roughness: 1, flatShading: true }),
  giantMoss: new MeshStandardMaterial({ color: 0x3f5c36, roughness: 1, flatShading: true }),
  giantWood: new MeshStandardMaterial({ color: 0x4c3826, roughness: 1 }),
  giantRock: new MeshStandardMaterial({ color: 0x6d6b60, roughness: 1, flatShading: true }),
  eye: new MeshStandardMaterial({ color: 0xff5326, emissive: 0x9c2200, emissiveIntensity: 1.4 }),
}

type Entry = {
  kind: ForestThreatKind
  group: Group
  visual: Group
  ring: Mesh
  badge: Sprite
  alert: AlertBadge
  radius: number
  height: number
  legs: Object3D[]
  arms: Object3D[]
  rate: number
  amplitude: number
  jitter: number
  model: boolean
  pose: ModelPose | null
}

type AlertBadge = {
  material: SpriteMaterial
  texture: CanvasTexture | null
  ctx: CanvasRenderingContext2D | null
  ratio: number
}

const ALERT_SIZE = 128

export function paintAlertBadge(ctx: CanvasRenderingContext2D, ratio: number) {
  const size = ALERT_SIZE
  const c = size / 2
  ctx.clearRect(0, 0, size, size)

  const glow = ctx.createRadialGradient(c, c, 24, c, c, 60)
  glow.addColorStop(0, 'rgba(255, 59, 48, 0.55)')
  glow.addColorStop(1, 'rgba(255, 59, 48, 0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(c, c, 60, 0, Math.PI * 2)
  ctx.fill()

  // Inner red disc stays constant while the outer ring becomes the health arc.
  ctx.fillStyle = '#e83428'
  ctx.beginPath()
  ctx.arc(c, c, 36, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)'
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(c, c, 43, 0, Math.PI * 2)
  ctx.stroke()

  if (ratio > 0) {
    ctx.strokeStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(c, c, 43, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
    ctx.stroke()
  }

  ctx.fillStyle = '#ffffff'
  ctx.font = '900 54px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('!', c, c + 3)
}

function createAlertBadge(): AlertBadge {
  if (typeof document === 'undefined') {
    return {
      material: new SpriteMaterial({ color: 0xff3b30, transparent: true, opacity: 0.95, depthTest: false }),
      texture: null,
      ctx: null,
      ratio: 1,
    }
  }
  const canvas = document.createElement('canvas')
  canvas.width = ALERT_SIZE
  canvas.height = ALERT_SIZE
  const ctx = canvas.getContext('2d')!
  paintAlertBadge(ctx, 1)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  const material = new SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
  return { material, texture, ctx, ratio: 1 }
}

function updateAlertBadge(badge: AlertBadge, ratio: number) {
  const clamped = Math.max(0, Math.min(1, ratio))
  if (!badge.ctx || Math.abs(clamped - badge.ratio) < 0.002) return
  badge.ratio = clamped
  paintAlertBadge(badge.ctx, clamped)
  if (badge.texture) badge.texture.needsUpdate = true
}

function disposeAlertBadge(badge: AlertBadge) {
  badge.texture?.dispose()
  badge.material.dispose()
}

type ModelClip = string | number

type GaitAsset = {
  kind: 'gallop' | 'shamble'
  /** Gait phase advance in radians per second. */
  rate: number
  /** Vertical body bob amplitude in metres. */
  bob: number
}

type ThreatModelAsset = {
  /** Path relative to the page base, matching the land vehicle model lookup. */
  url: string
  /** Y rotation needed so the imported model faces -Z like the procedural builds. */
  rotationY: number
  /** Height in metres after scaling; omitted keeps the file's native scale. */
  height?: number
  /** Loop played while moving; `null` keeps the mesh still. */
  moveClip: ModelClip | null
  /** Loop played while attacking; falls back to the move clip when omitted. */
  attackClip?: ModelClip | null
  /** Clip whose pose grounds and centres the model; omitted uses the bind pose. */
  poseClip?: ModelClip
  /** Ground speed (m/s) that matches the natural stride of the move clip. */
  strideSpeed: number
  /** Fixed playback rate instead of following ground speed. */
  fixedRate?: number
  /** Playback rate for the attack loop while the creature is stationary. */
  attackRate?: number
  /** Procedural motion for models that have no walk cycle in the file. */
  gait?: GaitAsset
}

type BonePose = {
  bone: Object3D
  rest: Quaternion
  /** Sideways axis of the creature, expressed in the bone's parent frame. */
  axis: Vector3
}

type GaitLeg = {
  thigh: BonePose
  shin: BonePose
  foot: BonePose
  offset: number
}

type ModelPose = {
  mixer: AnimationMixer
  move: AnimationAction | null
  attack: AnimationAction | null
  attacking: boolean
  strideSpeed: number
  fixedRate: number | null
  attackRate: number
  gait: GaitAsset | null
  legs: GaitLeg[]
  blend: number
}

type ThreatModelTemplate = {
  scene: Group
  asset: ThreatModelAsset
  moveClip: AnimationClip | null
  attackClip: AnimationClip | null
}

const threatModelAssets: Partial<Record<ForestThreatKind, ThreatModelAsset>> = {
  wolf: {
    url: 'models/forest-threats/wolf.glb',
    // The Sketchfab wolf faces +Z; threats are simulated facing -Z at heading 0.
    rotationY: Math.PI,
    moveClip: 0,
    strideSpeed: 2.5,
  },
  bear: {
    url: 'models/forest-threats/bear.glb',
    rotationY: Math.PI,
    height: 2.05,
    // The bear file only ships a facial idle, so its legs are driven from the skeleton.
    moveClip: 0,
    strideSpeed: 0,
    fixedRate: 1,
    gait: { kind: 'gallop', rate: 12.5, bob: 0.07 },
  },
  tiger: {
    url: 'models/forest-threats/tiger.glb',
    // The tiger faces -X; -90 degrees turns it onto the -Z forward axis.
    rotationY: -Math.PI / 2,
    moveClip: 'Run',
    attackClip: 'Walk',
    poseClip: 'Run',
    strideSpeed: 8.5,
    attackRate: 0.85,
  },
  zombie: {
    url: 'models/forest-threats/zombie.glb',
    rotationY: Math.PI,
    height: 1.9,
    moveClip: null,
    strideSpeed: 0,
    gait: { kind: 'shamble', rate: 6.5, bob: 0.035 },
  },
}

const gaitSpin = new Quaternion()

// The bear rig's four legs in bounding-gallop phase order (front pair then hind pair).
// GLTFLoader strips dots from node names, hence `front_thighL` rather than `front_thigh.L`.
const gallopLegs = [
  { names: ['front_thighL', 'front_shinL', 'front_footL'], offset: 0 },
  { names: ['front_thighR', 'front_shinR', 'front_footR'], offset: 0.6 },
  { names: ['thighL', 'shinL', 'footL'], offset: Math.PI - 0.25 },
  { names: ['thighR', 'shinR', 'footR'], offset: Math.PI + 0.35 },
]

function findBone(root: Object3D, prefix: string) {
  let found: Object3D | null = null
  root.traverse((node) => {
    if (!found && node.name.startsWith(prefix)) found = node
  })
  return found
}

function bindBone(bone: Object3D, rootInverse: Quaternion): BonePose {
  const parentQuat = (bone.parent ?? bone).getWorldQuaternion(new Quaternion()).premultiply(rootInverse)
  return {
    bone,
    rest: bone.quaternion.clone(),
    axis: new Vector3(1, 0, 0).applyQuaternion(parentQuat.invert()),
  }
}

/** Locates the leg bones of a rigged quadruped so a gallop can be posed procedurally. */
function bindGallop(root: Object3D): GaitLeg[] {
  root.updateMatrixWorld(true)
  const rootInverse = root.getWorldQuaternion(new Quaternion()).invert()
  const legs: GaitLeg[] = []
  for (const leg of gallopLegs) {
    const [thigh, shin, foot] = leg.names.map((prefix) => findBone(root, prefix))
    if (!thigh || !shin || !foot) return []
    legs.push({
      thigh: bindBone(thigh, rootInverse),
      shin: bindBone(shin, rootInverse),
      foot: bindBone(foot, rootInverse),
      offset: leg.offset,
    })
  }
  return legs
}

function driveGallop(legs: GaitLeg[], beat: number, amount: number) {
  for (const leg of legs) {
    const phase = beat + leg.offset
    const swing = Math.sin(phase)
    // Fold the knee through the recovery swing and extend it for the push-off.
    const tuck = Math.max(0, Math.cos(phase))
    leg.thigh.bone.quaternion
      .copy(leg.thigh.rest)
      .premultiply(gaitSpin.setFromAxisAngle(leg.thigh.axis, swing * 0.62 * amount))
    leg.shin.bone.quaternion
      .copy(leg.shin.rest)
      .premultiply(gaitSpin.setFromAxisAngle(leg.shin.axis, -tuck * 1.0 * amount))
    leg.foot.bone.quaternion
      .copy(leg.foot.rest)
      .premultiply(gaitSpin.setFromAxisAngle(leg.foot.axis, (tuck * 0.6 - swing * 0.25) * amount))
  }
}

const IDENTITY_QUATERNION = new Quaternion()
const zombieArm = new Quaternion()
const zombieReach = new Vector3(0.3, -0.86, -0.42).normalize()
const zombieLeftArm = new Quaternion().setFromUnitVectors(new Vector3(-1, 0, 0), new Vector3(-zombieReach.x, zombieReach.y, zombieReach.z))
const zombieRightArm = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), zombieReach)

/**
 * The zombie GLB is an unrigged T-pose scan. Its arms are rotated forward around
 * the shoulder joints once at load time so it reaches like a proper walker.
 */
function reachZombieArms(root: Object3D) {
  const shoulderX = 19
  const shoulderY = 3.5
  const shoulderZ = 141
  const blendEnd = 33
  const points = new Vector3()
  const vertex = new Vector3()
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const position = node.geometry.getAttribute('position')
    const normal = node.geometry.getAttribute('normal')
    const tangent = node.geometry.getAttribute('tangent')
    let changed = false
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i)
      const ax = Math.abs(x)
      if (ax <= shoulderX) continue
      const t = Math.min(1, (ax - shoulderX) / (blendEnd - shoulderX))
      const weight = t * t * (3 - 2 * t)
      const side = x < 0 ? -1 : 1
      zombieArm.slerpQuaternions(IDENTITY_QUATERNION, side < 0 ? zombieLeftArm : zombieRightArm, weight)
      const pivotX = side * shoulderX
      points.set(x - pivotX, position.getY(i) - shoulderY, position.getZ(i) - shoulderZ)
      points.applyQuaternion(zombieArm)
      position.setXYZ(i, points.x + pivotX, points.y + shoulderY, points.z + shoulderZ)
      if (normal) {
        vertex.set(normal.getX(i), normal.getY(i), normal.getZ(i)).applyQuaternion(zombieArm)
        normal.setXYZ(i, vertex.x, vertex.y, vertex.z)
      }
      if (tangent) {
        vertex.set(tangent.getX(i), tangent.getY(i), tangent.getZ(i)).applyQuaternion(zombieArm)
        tangent.setXYZ(i, vertex.x, vertex.y, vertex.z, tangent.getW(i))
      }
      changed = true
    }
    if (!changed) return
    position.needsUpdate = true
    if (normal) normal.needsUpdate = true
    if (tangent) tangent.needsUpdate = true
    node.geometry.computeBoundingBox()
    node.geometry.computeBoundingSphere()
  })
}

function part(
  parent: Object3D,
  geometry: BufferGeometry,
  material: Material,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
) {
  const mesh = new Mesh(geometry, material)
  mesh.scale.set(sx, sy, sz)
  mesh.position.set(x, y, z)
  mesh.rotation.set(rx, ry, rz)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function leg(parent: Object3D, x: number, hipY: number, z: number, w: number, h: number, d: number, material: Material) {
  const pivot = new Group()
  pivot.position.set(x, hipY, z)
  const mesh = new Mesh(unitBox, material)
  mesh.scale.set(w, h, d)
  mesh.position.y = -h / 2
  mesh.castShadow = true
  mesh.receiveShadow = true
  pivot.add(mesh)
  parent.add(pivot)
  return pivot
}

function smoothLeg(parent: Object3D, x: number, hipY: number, z: number, w: number, h: number, d: number, material: Material) {
  const pivot = new Group()
  pivot.position.set(x, hipY, z)
  const limb = new Mesh(unitSphere, material)
  limb.scale.set(w * 0.72, h * 0.62, d * 0.78)
  limb.position.y = -h * 0.38
  limb.castShadow = true
  limb.receiveShadow = true
  pivot.add(limb)
  parent.add(pivot)
  return pivot
}

function makeWolf() {
  const group = new Group()
  const legs: Object3D[] = []
  // Long, lean torso with a raised shoulder and a tapered canine muzzle.
  part(group, unitSphere, materials.wolf, 0.34, 0.39, 0.83, 0, 0.98, 0.08)
  part(group, unitSphere, materials.wolfDark, 0.39, 0.43, 0.48, 0, 1.08, -0.48)
  part(group, unitSphere, materials.wolf, 0.29, 0.31, 0.36, 0, 1.1, -0.88)
  part(group, unitSphere, materials.wolfDark, 0.2, 0.17, 0.34, 0, 1.02, -1.12)
  // Upright, tapered ears and a bushy segmented tail.
  part(group, unitCone, materials.wolfDark, 0.105, 0.3, 0.1, -0.2, 1.43, -0.72, 0, 0, -0.16)
  part(group, unitCone, materials.wolfDark, 0.105, 0.3, 0.1, 0.2, 1.43, -0.72, 0, 0, 0.16)
  part(group, unitSphere, materials.wolfDark, 0.13, 0.13, 0.42, 0, 0.94, 0.88, 0.42)
  part(group, unitSphere, materials.wolfDark, 0.1, 0.1, 0.24, 0, 0.79, 1.17, 0.55)
  part(group, unitSphere, materials.eye, 0.035, 0.035, 0.035, -0.18, 1.18, -0.98)
  part(group, unitSphere, materials.eye, 0.035, 0.035, 0.035, 0.18, 1.18, -0.98)
  for (const [x, z] of [[-0.22, -0.48], [0.22, -0.48], [-0.22, 0.52], [0.22, 0.52]]) {
    legs.push(smoothLeg(group, x, 0.78, z, 0.17, 0.72, 0.2, materials.wolfDark))
  }
  return { group, legs, arms: [] as Object3D[], rate: 9.5, amplitude: 0.62 }
}

function makeBear() {
  const group = new Group()
  const legs: Object3D[] = []
  // Broad shoulder hump, rounded belly, short neck and compact head.
  part(group, unitSphere, materials.bear, 0.57, 0.62, 0.9, 0, 1.18, 0.1)
  part(group, unitSphere, materials.bear, 0.59, 0.58, 0.56, 0, 1.48, -0.38)
  part(group, unitSphere, materials.bear, 0.39, 0.4, 0.42, 0, 1.42, -0.92)
  part(group, unitSphere, materials.bearSnout, 0.27, 0.23, 0.31, 0, 1.28, -1.2)
  // Rounded ears, dark nose and subtle eyes.
  part(group, unitSphere, materials.bear, 0.16, 0.17, 0.14, -0.29, 1.7, -0.82)
  part(group, unitSphere, materials.bear, 0.16, 0.17, 0.14, 0.29, 1.7, -0.82)
  part(group, unitSphere, materials.wolfDark, 0.11, 0.085, 0.1, 0, 1.32, -1.46)
  part(group, unitSphere, materials.eye, 0.035, 0.035, 0.035, -0.23, 1.5, -1.13)
  part(group, unitSphere, materials.eye, 0.035, 0.035, 0.035, 0.23, 1.5, -1.13)
  for (const [x, z] of [[-0.38, -0.58], [0.38, -0.58], [-0.4, 0.62], [0.4, 0.62]]) {
    legs.push(smoothLeg(group, x, 0.88, z, 0.34, 0.82, 0.4, materials.bear))
    part(group, unitSphere, materials.wolfDark, 0.16, 0.07, 0.2, x, 0.16, z - 0.08)
  }
  return { group, legs, arms: [] as Object3D[], rate: 7.2, amplitude: 0.5 }
}

function makeTiger() {
  const group = new Group()
  const legs: Object3D[] = []
  part(group, unitSphere, materials.tiger, 0.43, 0.42, 0.88, 0, 1.06, 0.08)
  part(group, unitSphere, materials.tiger, 0.43, 0.46, 0.5, 0, 1.16, -0.52)
  part(group, unitSphere, materials.tiger, 0.31, 0.32, 0.37, 0, 1.17, -0.96)
  part(group, unitSphere, materials.stripe, 0.2, 0.16, 0.25, 0, 1.06, -1.22)
  part(group, unitCone, materials.stripe, 0.12, 0.2, 0.11, -0.2, 1.49, -0.91)
  part(group, unitCone, materials.stripe, 0.12, 0.2, 0.11, 0.2, 1.49, -0.91)
  // Narrow curved-looking flank markings, formed from small flattened ellipsoids.
  for (let i = 0; i < 5; i++) {
    const z = -0.55 + i * 0.27
    part(group, unitSphere, materials.stripe, 0.045, 0.3, 0.11, -0.39, 1.1, z, 0, 0, -0.22)
    part(group, unitSphere, materials.stripe, 0.045, 0.3, 0.11, 0.39, 1.1, z, 0, 0, 0.22)
  }
  part(group, unitSphere, materials.tiger, 0.075, 0.075, 0.52, 0, 1.0, 1.22, -0.35)
  part(group, unitSphere, materials.stripe, 0.09, 0.09, 0.1, 0, 0.82, 1.65)
  part(group, unitSphere, materials.eye, 0.035, 0.035, 0.035, -0.18, 1.25, -1.08)
  part(group, unitSphere, materials.eye, 0.035, 0.035, 0.035, 0.18, 1.25, -1.08)
  for (const [x, z] of [[-0.3, -0.58], [0.3, -0.58], [-0.3, 0.65], [0.3, 0.65]]) {
    legs.push(smoothLeg(group, x, 0.84, z, 0.22, 0.8, 0.26, materials.tiger))
  }
  return { group, legs, arms: [] as Object3D[], rate: 10, amplitude: 0.66 }
}

function makeZombie() {
  const group = new Group()
  const legs: Object3D[] = []
  const arms: Object3D[] = []
  part(group, unitBox, materials.zombieCloth, 0.64, 0.84, 0.38, 0, 1.22, 0)
  part(group, unitBox, materials.zombieCloth, 0.54, 0.26, 0.34, 0, 0.76, 0)
  part(group, unitSphere, materials.zombieSkin, 0.23, 0.27, 0.23, 0, 1.84, -0.02)
  part(group, unitBox, materials.eye, 0.055, 0.045, 0.04, -0.09, 1.88, -0.22)
  part(group, unitBox, materials.eye, 0.055, 0.045, 0.04, 0.09, 1.88, -0.22)
  for (const side of [-1, 1]) {
    const shoulder = new Group()
    shoulder.position.set(side * 0.4, 1.55, -0.04)
    shoulder.rotation.x = -1.28
    shoulder.rotation.z = side * -0.1
    const arm = new Mesh(unitBox, materials.zombieSkin)
    arm.scale.set(0.17, 0.76, 0.17)
    arm.position.y = -0.38
    arm.castShadow = true
    shoulder.add(arm)
    const cuff = new Mesh(unitBox, materials.zombieCloth)
    cuff.scale.set(0.19, 0.28, 0.19)
    cuff.position.y = -0.12
    shoulder.add(cuff)
    group.add(shoulder)
    arms.push(shoulder)
  }
  for (const side of [-1, 1]) {
    legs.push(leg(group, side * 0.17, 0.78, 0, 0.22, 0.78, 0.25, materials.zombiePants))
  }
  return { group, legs, arms, rate: 4.6, amplitude: 0.38 }
}

function makeGiant() {
  const group = new Group()
  const legs: Object3D[] = []
  const arms: Object3D[] = []
  for (const side of [-1, 1]) {
    legs.push(leg(group, side * 0.56, 2.15, 0, 0.74, 2.05, 0.82, materials.giantSkin))
    part(group, unitBox, materials.giantRock, 0.82, 0.3, 0.95, side * 0.56, 0.15, -0.12)
  }
  part(group, unitBox, materials.giantSkin, 1.95, 1.95, 1.25, 0, 3.25, 0)
  part(group, unitBox, materials.giantRock, 2.35, 0.72, 1.2, 0, 4.05, 0.02)
  part(group, unitSphere, materials.giantMoss, 0.72, 0.36, 0.64, -0.5, 4.28, 0.15)
  part(group, unitSphere, materials.giantMoss, 0.58, 0.3, 0.55, 0.62, 4.22, -0.2)
  part(group, unitBox, materials.giantMoss, 0.55, 0.9, 0.18, 0.3, 3.1, -0.66, 0.12)
  for (const side of [-1, 1]) {
    part(group, unitBox, materials.giantRock, 1.02, 0.32, 1.0, side * 0.56, 1.12, 0)
  }
  part(group, unitSphere, materials.giantSkin, 0.68, 0.8, 0.68, 0, 4.75, -0.14)
  part(group, unitBox, materials.giantSkin, 0.72, 0.34, 0.5, 0, 4.55, -0.56)
  part(group, unitCone, materials.giantRock, 0.2, 0.62, 0.18, -0.45, 5.32, -0.1, 0, 0, 0.35)
  part(group, unitCone, materials.giantRock, 0.2, 0.62, 0.18, 0.45, 5.32, -0.1, 0, 0, -0.35)
  part(group, unitBox, materials.eye, 0.13, 0.1, 0.08, -0.25, 4.82, -0.76)
  part(group, unitBox, materials.eye, 0.13, 0.1, 0.08, 0.25, 4.82, -0.76)
  for (const side of [-1, 1]) {
    const shoulder = new Group()
    shoulder.position.set(side * 1.22, 3.7, 0)
    shoulder.rotation.z = side * 0.18
    const arm = new Mesh(unitBox, materials.giantSkin)
    arm.scale.set(0.5, 1.95, 0.56)
    arm.position.y = -0.98
    arm.castShadow = true
    shoulder.add(arm)
    const fist = new Mesh(unitSphere, materials.giantRock)
    fist.scale.set(0.4, 0.36, 0.4)
    fist.position.y = -2.0
    shoulder.add(fist)
    group.add(shoulder)
    arms.push(shoulder)
  }
  // A mossy tree trunk club held in the right hand.
  const club = new Group()
  club.position.set(1.55, 2.15, -0.45)
  club.rotation.x = -0.42
  const trunk = new Mesh(unitCylinder, materials.giantWood)
  trunk.scale.set(0.2, 2.9, 0.2)
  trunk.position.y = -0.45
  trunk.castShadow = true
  club.add(trunk)
  const knob = new Mesh(unitSphere, materials.giantRock)
  knob.scale.set(0.42, 0.5, 0.42)
  knob.position.y = 0.95
  club.add(knob)
  group.add(club)
  return { group, legs, arms, rate: 3.3, amplitude: 0.34 }
}

function build(kind: ForestThreatKind) {
  switch (kind) {
    case 'wolf':
      return makeWolf()
    case 'bear':
      return makeBear()
    case 'tiger':
      return makeTiger()
    case 'zombie':
      return makeZombie()
    case 'giant':
      return makeGiant()
  }
}

type Impact = {
  mesh: Mesh<SphereGeometry, MeshBasicMaterial>
  life: number
  max: number
}

/** Creates renderable low-poly models for all active forest threats. */
export function makeForestThreatView() {
  const group = new Group()
  const entries = new Map<number, Entry>()
  const swing = [-1, 1, 1, -1]
  const impactGeometry = new SphereGeometry(0.14, 6, 5)
  const impacts: Impact[] = []
  for (let i = 0; i < 18; i++) {
    const material = new MeshBasicMaterial({
      color: 0xffc46b,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const mesh = new Mesh(impactGeometry, material)
    mesh.visible = false
    group.add(mesh)
    impacts.push({ mesh, life: 0, max: 0.24 })
  }
  let nextImpact = 0
  const templates = new Map<ForestThreatKind, ThreatModelTemplate>()
  const loading = new Map<ForestThreatKind, Promise<void>>()
  const ringMaterial = new MeshBasicMaterial({
    color: 0xff3b30,
    transparent: true,
    opacity: 0.78,
    side: DoubleSide,
    depthWrite: false,
  })
  const resolveClip = (animations: readonly AnimationClip[], selector: ModelClip | null | undefined) => {
    if (selector === null || selector === undefined) return null
    return typeof selector === 'number'
      ? (animations[selector] ?? null)
      : (animations.find((animation) => animation.name === selector) ?? null)
  }

  const attachModel = (entry: Entry, template: ThreatModelTemplate) => {
    const instance = cloneSkinned(template.scene)
    entry.visual.clear()
    entry.visual.add(instance)
    entry.legs = []
    entry.arms = []
    entry.model = true
    entry.pose = null
    const mixer = new AnimationMixer(instance)
    let move: AnimationAction | null = null
    if (template.moveClip) {
      const action = mixer.clipAction(template.moveClip)
      if (action) {
        action.play()
        // Stagger packs through the cycle so a wave does not move in lockstep.
        action.time = (entry.jitter * 5.17) % template.moveClip.duration
        move = action
      }
    }
    const attack = template.attackClip ? mixer.clipAction(template.attackClip) : null
    const { asset } = template
    entry.pose = {
      mixer,
      move,
      attack,
      attacking: false,
      strideSpeed: asset.strideSpeed,
      fixedRate: asset.fixedRate ?? null,
      attackRate: asset.attackRate ?? 0.3,
      gait: asset.gait ?? null,
      legs: asset.gait?.kind === 'gallop' ? bindGallop(instance) : [],
      blend: 0,
    }
  }

  const requestModel = (kind: ForestThreatKind) => {
    if (loading.has(kind) || templates.has(kind)) return
    const asset = threatModelAssets[kind]
    if (!asset || typeof document === 'undefined') return
    const request = new GLTFLoader()
      .loadAsync(new URL(asset.url, document.baseURI).href)
      .then((gltf) => {
        const model = gltf.scene
        if (kind === 'zombie') reachZombieArms(model)
        model.updateMatrixWorld(true)
        const bounds = new Box3()
        const poseClip = resolveClip(gltf.animations, asset.poseClip)
        if (poseClip) {
          // Lying or crouched bind poses need the travel clip to measure the real footprint.
          const mixer = new AnimationMixer(model)
          const action = mixer.clipAction(poseClip)
          action?.play()
          for (let i = 0; i < 8; i++) {
            mixer.setTime((poseClip.duration * i) / 8)
            model.updateMatrixWorld(true)
            bounds.union(new Box3().setFromObject(model, true))
          }
          mixer.stopAllAction()
          mixer.uncacheRoot(model)
          model.updateMatrixWorld(true)
        } else {
          bounds.setFromObject(model)
        }
        const size = bounds.getSize(new Vector3())
        if (!Number.isFinite(size.y) || size.y < 0.01) {
          throw new Error(`Invalid GLB bounds: ${asset.url}`)
        }
        const center = bounds.getCenter(new Vector3())
        // Ground and centre the model before turning it onto the simulation's -Z forward axis.
        model.position.set(-center.x, -bounds.min.y, -center.z)
        model.traverse((node) => {
          if (node instanceof Mesh) {
            node.castShadow = true
            node.receiveShadow = true
            // Skinned bounds are computed in bind pose and can cull a moving animal.
            node.frustumCulled = false
          }
        })
        const holder = new Group()
        if (asset.height) holder.scale.setScalar(asset.height / size.y)
        holder.add(model)
        const orientation = new Group()
        orientation.rotation.y = asset.rotationY
        orientation.add(holder)
        const scene = new Group()
        scene.add(orientation)
        const template: ThreatModelTemplate = {
          scene,
          asset,
          moveClip: resolveClip(gltf.animations, asset.moveClip),
          attackClip: resolveClip(gltf.animations, asset.attackClip),
        }
        templates.set(kind, template)
        for (const entry of entries.values()) {
          if (entry.kind === kind && !entry.model) attachModel(entry, template)
        }
      })
      .catch((error: unknown) => {
        console.error(`Unable to load forest threat model: ${asset.url}`, error)
      })
    loading.set(kind, request)
  }

  const update = (threats: readonly ForestThreat[], time: number, dt: number, showMarkers = true) => {
    for (const impact of impacts) {
      if (impact.life <= 0) continue
      impact.life -= dt
      if (impact.life <= 0) {
        impact.mesh.visible = false
        continue
      }
      const t = impact.life / impact.max
      impact.mesh.material.opacity = t * 0.9
      const scale = 1.4 - t * 0.9
      impact.mesh.scale.setScalar(scale)
    }
    const seen = new Set<number>()
    for (const threat of threats) {
      seen.add(threat.id)
      let entry = entries.get(threat.id)
      if (!entry) {
        const spec = forestThreatSpecs[threat.kind]
        const built = build(threat.kind)
        const seed = (threat.id * 2654435761) >>> 0
        const jitter = 0.92 + ((seed % 1000) / 1000) * 0.16
        built.group.scale.setScalar(jitter)
        // The wrapper is positioned and turned by the simulation; the inner visual
        // holds either the procedural placeholder or the imported GLB model.
        const root = new Group()
        root.add(built.group)
        const ring = new Mesh(unitRing, ringMaterial)
        ring.rotation.x = -Math.PI / 2
        ring.position.y = 0.08
        ring.scale.setScalar(spec.radius * 1.15)
        root.add(ring)
        const alert = createAlertBadge()
        const badge = new Sprite(alert.material)
        const badgeSize = threat.kind === 'giant' ? 1.35 : 0.85
        badge.scale.set(badgeSize, badgeSize, 1)
        badge.position.y = spec.height + 0.85
        root.add(badge)
        entry = {
          kind: threat.kind,
          group: root,
          visual: built.group,
          ring,
          badge,
          alert,
          radius: spec.radius,
          height: spec.height,
          legs: built.legs,
          arms: built.arms,
          rate: built.rate,
          amplitude: built.amplitude,
          jitter,
          model: false,
          pose: null,
        }
        entries.set(threat.id, entry)
        group.add(root)
        const template = templates.get(threat.kind)
        if (template) attachModel(entry, template)
        else if (threatModelAssets[threat.kind]) requestModel(threat.kind)
      }
      const moving = threat.state !== 'attack'
      const stride = threat.phase * entry.rate
      let bounce = 0
      if (entry.pose) {
        const pose = entry.pose
        const wantAttack = !moving && pose.attack !== null
        if (pose.attack && wantAttack !== pose.attacking) {
          // Prowl/run creatures crossfade between their travel loop and attack loop.
          const next = wantAttack ? pose.attack : pose.move
          const prev = wantAttack ? pose.move : pose.attack
          pose.attacking = wantAttack
          if (next) next.reset().setEffectiveWeight(1).fadeIn(0.18).play()
          if (prev) prev.fadeOut(0.18)
        }
        const active = pose.attacking ? pose.attack : pose.move
        if (active) {
          if (pose.attacking) active.timeScale = pose.attackRate
          else if (pose.fixedRate !== null) active.timeScale = pose.fixedRate
          else {
            active.timeScale = moving
              ? Math.max(0.5, Math.min(6, (threat.speed || pose.strideSpeed) / pose.strideSpeed))
              : 0.3
          }
        }
        pose.mixer.update(Math.min(dt, 0.1))
        if (pose.gait) {
          pose.blend += ((moving ? 1 : 0.12) - pose.blend) * Math.min(1, dt * 9)
          const beat = threat.phase * pose.gait.rate
          if (pose.gait.kind === 'gallop') {
            driveGallop(pose.legs, beat, pose.blend)
            entry.visual.rotation.x = Math.sin(beat + 0.6) * 0.03 * pose.blend
          } else {
            entry.visual.rotation.z = Math.sin(beat) * 0.07 * pose.blend
            entry.visual.rotation.x = -0.05 * pose.blend
          }
          bounce = Math.abs(Math.sin(beat)) * pose.gait.bob * pose.blend
        }
      } else {
        const amp = moving ? entry.amplitude : entry.amplitude * 0.15
        entry.legs.forEach((leg, index) => {
          const offset = swing[index % 4] * Math.PI * 0.5
          leg.rotation.x = Math.sin(stride + offset) * amp
        })
        entry.arms.forEach((arm, index) => {
          const base = threat.kind === 'zombie' ? -1.28 : 0
          arm.rotation.x = base + (moving ? Math.sin(stride * 0.5 + index * Math.PI) * 0.14 : Math.sin(time * 5) * 0.08)
        })
        if (moving) bounce = Math.abs(Math.sin(stride)) * (threat.kind === 'giant' ? 0.12 : 0.05)
      }
      updateAlertBadge(
        entry.alert,
        threat.maxHealth > 0 ? threat.health / threat.maxHealth : 0,
      )
      const pulse = 1 + Math.sin(time * 5.2 + threat.phase) * 0.08
      entry.ring.visible = showMarkers
      entry.badge.visible = showMarkers
      entry.ring.position.y = 0.08 - bounce
      entry.ring.scale.setScalar(entry.radius * 1.15 * pulse)
      entry.badge.position.y = entry.height + 0.85 + Math.sin(time * 4.4 + threat.phase) * 0.08 - bounce
      entry.group.position.set(threat.x, threat.y + bounce, threat.z)
      entry.group.rotation.y = -threat.heading
      entry.group.rotation.x = showMarkers && threat.state === 'attack' ? Math.sin(threat.phase * 7) * 0.07 : 0
    }
    for (const [id, entry] of entries) {
      if (seen.has(id)) continue
      group.remove(entry.group)
      disposeAlertBadge(entry.alert)
      entries.delete(id)
    }
  }

  const impact = (x: number, y: number, z: number, killed = false) => {
    const count = killed ? 4 : 2
    for (let i = 0; i < count; i++) {
      const burst = impacts[nextImpact++ % impacts.length]
      burst.life = burst.max
      burst.mesh.visible = true
      burst.mesh.position.set(
        x + (Math.random() - 0.5) * 0.35,
        y + (Math.random() - 0.5) * 0.35,
        z + (Math.random() - 0.5) * 0.35,
      )
      burst.mesh.material.color.setHex(killed ? 0xff8c52 : 0xffd58a)
      burst.mesh.scale.setScalar(killed ? 1.8 : 1.2)
    }
  }

  const clear = () => {
    for (const entry of entries.values()) {
      group.remove(entry.group)
      disposeAlertBadge(entry.alert)
    }
    entries.clear()
    for (const burst of impacts) {
      burst.life = 0
      burst.mesh.visible = false
    }
  }

  return { group, update, clear, impact }
}
