import {
  AnimationMixer,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Matrix4,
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
  type Material,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { forestThreatSpecs, type ForestThreat, type ForestThreatKind } from '../simulation/forest-threats.ts'
import { SpecGlossMaterialPlugin } from './gltf-spec-gloss.ts'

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
  monsterSkin: new MeshStandardMaterial({ color: 0x283b9c, roughness: 0.78 }),
  monsterHide: new MeshStandardMaterial({ color: 0x18225f, roughness: 0.85 }),
  monsterClaw: new MeshStandardMaterial({ color: 0x9c2c24, roughness: 0.8 }),
  monsterHorn: new MeshStandardMaterial({ color: 0xd98a3a, roughness: 0.65 }),
  reaperCloak: new MeshStandardMaterial({ color: 0x262220, roughness: 0.95 }),
  reaperHood: new MeshStandardMaterial({ color: 0x161413, roughness: 1 }),
  reaperBone: new MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.7 }),
  reaperScythe: new MeshStandardMaterial({ color: 0x5b6068, roughness: 0.45, metalness: 0.6 }),
  rhamphBody: new MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.9 }),
  rhamphWing: new MeshStandardMaterial({ color: 0xb9ab92, roughness: 0.95, side: DoubleSide }),
  rhamphBeak: new MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.8 }),
  tankGreen: new MeshStandardMaterial({ color: 0x4a5a3a, roughness: 0.85, metalness: 0.25 }),
  tankTan: new MeshStandardMaterial({ color: 0x8d8674, roughness: 0.85, metalness: 0.2 }),
  tankTrack: new MeshStandardMaterial({ color: 0x1d1e1a, roughness: 0.95 }),
  tankDetail: new MeshStandardMaterial({ color: 0x2c2f2a, roughness: 0.7, metalness: 0.35 }),
  eye: new MeshStandardMaterial({ color: 0xff5326, emissive: 0x9c2200, emissiveIntensity: 1.4 }),
}

type TankWheel = {
  pivot: Object3D
  axis: 'x' | 'z'
  sign: number
  /** Rolling radius in world metres (including the model and jitter scale). */
  radius: number
  angle: number
}

type BuiltModel = {
  group: Group
  legs: Object3D[]
  arms: Object3D[]
  rate: number
  amplitude: number
  turret?: Object3D
  wheels?: TankWheel[]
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
  turret: Object3D | null
  wheels: TankWheel[]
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
  /** Uniform scale applied straight to the file, for models better sized by span than height. */
  scale?: number
  /** Mesh node names to keep from a multi-mesh file; omitted keeps every mesh. */
  meshes?: string[]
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
  /** Uniform scale applied to the imported model to reach its real-world size. */
  modelScale: number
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
    gait: { rate: 12.5, bob: 0.07 },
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
    url: 'models/forest-threats/zombie_walking.glb',
    // The rigged zombie walks toward +Z; turn it onto the -Z forward axis.
    rotationY: Math.PI,
    height: 1.9,
    moveClip: 0,
    poseClip: 0,
    // The walk advances about 0.66 m/s at 1.9 m tall; playback speeds up with ground speed.
    strideSpeed: 0.66,
  },
  monster: {
    url: 'models/forest-threats/monster.glb',
    // The diorama packs a ground plane, props, a rider and a moth; keep only the clawed brute.
    meshes: ['Object_11'],
    // The brute faces +Z; turn it onto the -Z forward axis.
    rotationY: Math.PI,
    height: 3.3,
    moveClip: 'Take 001',
    poseClip: 'Take 001',
    strideSpeed: 7,
  },
  reaper: {
    url: 'models/forest-threats/grim_reaper_monster.glb',
    // The reaper faces +Z; turn it onto the -Z forward axis.
    rotationY: Math.PI,
    height: 2.35,
    moveClip: 'run',
    attackClip: 'attack',
    poseClip: 'run',
    // The run cycle covers roughly 4.6 m/s at this height; playback follows ground speed.
    strideSpeed: 4.6,
    attackRate: 1.05,
  },
  rhamph: {
    url: 'models/forest-threats/low-poly_rhamphorhynchus_idle.glb',
    // The pterosaur faces +Z; turn it onto the -Z forward axis.
    rotationY: Math.PI,
    // The file is authored at centimetre scale; 30x gives a ~2.4 m wingspan.
    scale: 30,
    // The idle clip already flaps the wings; the same loop keeps playing through a dive.
    moveClip: 'rhamphoidle.0001',
    poseClip: 'rhamphoidle.0001',
    strideSpeed: 0,
    fixedRate: 1.5,
  },
  t90: {
    url: 'models/forest-threats/russian_t-90m3.glb',
    // The T-90 faces +Z; turn it onto the -Z forward axis.
    rotationY: Math.PI,
    height: 2.4,
    moveClip: null,
    strideSpeed: 0,
  },
  merkava: {
    url: 'models/forest-threats/merkava_mark_iv.glb',
    // The Merkava faces +X; +90 degrees turns it onto the -Z forward axis.
    rotationY: Math.PI / 2,
    // The bounds include its tall whip antennas.
    height: 4,
    moveClip: null,
    strideSpeed: 0,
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

/**
 * Strips the forward travel baked into a walk clip so the animation loops on the
 * spot while the simulation moves the threat. The linear drift of the hips bone
 * is subtracted across the clip, which keeps its vertical bob and side sway.
 */
export function removeRootMotion(clip: AnimationClip) {
  for (const track of clip.tracks) {
    const keys = track.times.length
    if (keys < 2 || !track.name.endsWith('.position') || !/hips/i.test(track.name)) continue
    const span = track.times[keys - 1] - track.times[0]
    if (span <= 0) continue
    for (let axis = 0; axis < 3; axis++) {
      const drift = track.values[(keys - 1) * 3 + axis] - track.values[axis]
      for (let i = 0; i < keys; i++) {
        track.values[i * 3 + axis] -= (drift * (track.times[i] - track.times[0])) / span
      }
    }
  }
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

function makeMonster() {
  const group = new Group()
  const legs: Object3D[] = []
  const arms: Object3D[] = []
  // Hunched, broad-shouldered brute with heavy clawed legs.
  for (const side of [-1, 1]) {
    legs.push(leg(group, side * 0.62, 1.35, 0.06, 0.5, 1.35, 0.62, materials.monsterSkin))
    part(group, unitSphere, materials.monsterClaw, 0.42, 0.22, 0.62, side * 0.64, 0.14, -0.22)
    for (let i = -1; i <= 1; i++) {
      part(group, unitCone, materials.monsterClaw, 0.12, 0.42, 0.12, side * 0.64 + i * 0.22, 0.14, -0.7, -1.35)
    }
  }
  part(group, unitSphere, materials.monsterSkin, 1.0, 1.08, 0.8, 0, 2.2, 0.05)
  part(group, unitSphere, materials.monsterHide, 0.78, 0.72, 0.6, 0, 2.32, -0.2)
  part(group, unitSphere, materials.monsterSkin, 0.46, 0.5, 0.48, 0, 2.86, -0.34)
  part(group, unitSphere, materials.monsterHide, 0.36, 0.26, 0.36, 0, 2.68, -0.58)
  part(group, unitSphere, materials.eye, 0.075, 0.06, 0.05, -0.19, 2.94, -0.72)
  part(group, unitSphere, materials.eye, 0.075, 0.06, 0.05, 0.19, 2.94, -0.72)
  // A crest of orange horns runs from the skull down the spine.
  part(group, unitCone, materials.monsterHorn, 0.15, 0.85, 0.15, 0, 3.52, -0.16, 0.28)
  for (let i = 0; i < 4; i++) {
    const z = 0.05 + i * 0.28
    part(group, unitCone, materials.monsterHorn, 0.17, 0.72 - i * 0.08, 0.16, 0, 3.15 - i * 0.12, z, 0.65 + i * 0.12)
  }
  for (const side of [-1, 1]) {
    const shoulder = new Group()
    shoulder.position.set(side * 1.02, 2.5, 0)
    shoulder.rotation.z = side * 0.22
    const upper = new Mesh(unitSphere, materials.monsterSkin)
    upper.scale.set(0.4, 0.78, 0.44)
    upper.position.y = -0.55
    upper.castShadow = true
    shoulder.add(upper)
    const forearm = new Mesh(unitSphere, materials.monsterClaw)
    forearm.scale.set(0.34, 0.72, 0.38)
    forearm.position.set(side * 0.08, -1.35, -0.12)
    forearm.castShadow = true
    shoulder.add(forearm)
    const hand = new Mesh(unitSphere, materials.monsterClaw)
    hand.scale.set(0.36, 0.28, 0.42)
    hand.position.set(side * 0.1, -1.9, -0.2)
    hand.castShadow = true
    shoulder.add(hand)
    for (let i = -1; i <= 1; i++) {
      const claw = new Mesh(unitCone, materials.monsterClaw)
      claw.scale.set(0.09, 0.52, 0.09)
      claw.position.set(side * 0.1 + i * 0.18, -2.14, -0.42)
      claw.rotation.x = -1.9
      claw.castShadow = true
      shoulder.add(claw)
    }
    group.add(shoulder)
    arms.push(shoulder)
  }
  return { group, legs, arms, rate: 6.2, amplitude: 0.5 }
}

function makeReaper() {
  const group = new Group()
  const legs: Object3D[] = []
  const arms: Object3D[] = []
  // Tall hooded robe tapering into a tattered hem.
  part(group, unitCone, materials.reaperCloak, 0.56, 1.72, 0.48, 0, 0.86, 0.04)
  part(group, unitSphere, materials.reaperCloak, 0.5, 0.66, 0.4, 0, 1.72, 0.02)
  part(group, unitCylinder, materials.reaperHood, 0.35, 0.42, 0.34, 0, 2.08, 0)
  part(group, unitSphere, materials.reaperHood, 0.34, 0.4, 0.36, 0, 2.24, -0.02)
  // Skull face sunk inside the hood with burning eyes.
  part(group, unitSphere, materials.reaperBone, 0.21, 0.25, 0.2, 0, 2.14, -0.2)
  part(group, unitSphere, materials.reaperHood, 0.17, 0.13, 0.14, 0, 1.98, -0.24)
  part(group, unitSphere, materials.eye, 0.045, 0.04, 0.04, -0.085, 2.18, -0.37)
  part(group, unitSphere, materials.eye, 0.045, 0.04, 0.04, 0.085, 2.18, -0.37)
  for (const side of [-1, 1]) {
    legs.push(leg(group, side * 0.2, 0.42, 0.02, 0.2, 0.42, 0.26, materials.reaperHood))
  }
  // Left sleeve hangs at the side while the right arm carries the scythe.
  const sleeve = new Group()
  sleeve.position.set(-0.5, 1.92, 0)
  sleeve.rotation.z = -0.16
  const cloth = new Mesh(unitCylinder, materials.reaperCloak)
  cloth.scale.set(0.17, 0.86, 0.17)
  cloth.position.y = -0.43
  cloth.castShadow = true
  sleeve.add(cloth)
  const hand = new Mesh(unitSphere, materials.reaperBone)
  hand.scale.set(0.11, 0.13, 0.11)
  hand.position.y = -0.88
  sleeve.add(hand)
  group.add(sleeve)
  arms.push(sleeve)

  const weaponArm = new Group()
  weaponArm.position.set(0.5, 1.92, 0)
  weaponArm.rotation.z = 0.12
  const sleeveR = new Mesh(unitCylinder, materials.reaperCloak)
  sleeveR.scale.set(0.17, 0.82, 0.17)
  sleeveR.position.set(0.04, -0.4, -0.08)
  sleeveR.rotation.x = -0.35
  sleeveR.castShadow = true
  weaponArm.add(sleeveR)
  const grip = new Mesh(unitSphere, materials.reaperBone)
  grip.scale.set(0.12, 0.13, 0.12)
  grip.position.set(0.06, -0.82, -0.3)
  weaponArm.add(grip)
  // Long dark haft with a broad curved blade at the top.
  const haft = new Mesh(unitCylinder, materials.reaperScythe)
  haft.scale.set(0.045, 2.75, 0.045)
  haft.position.set(0.08, 0.1, -0.34)
  haft.rotation.x = 0.16
  haft.castShadow = true
  weaponArm.add(haft)
  const blade = new Mesh(unitBox, materials.reaperScythe)
  blade.scale.set(0.1, 0.14, 1.2)
  blade.position.set(0.08, 1.5, -0.96)
  blade.rotation.x = 0.2
  blade.castShadow = true
  weaponArm.add(blade)
  const tip = new Mesh(unitCone, materials.reaperScythe)
  tip.scale.set(0.1, 0.62, 0.1)
  tip.position.set(0.08, 1.36, -1.68)
  tip.rotation.x = -1.35
  tip.castShadow = true
  weaponArm.add(tip)
  group.add(weaponArm)
  arms.push(weaponArm)
  return { group, legs, arms, rate: 8.5, amplitude: 0.55 }
}

function makeRhamph() {
  const group = new Group()
  const arms: Object3D[] = []
  // Lightweight flyer built around its centre of mass, since the simulation
  // positions the whole group at flight altitude.
  part(group, unitSphere, materials.rhamphBody, 0.22, 0.2, 0.72, 0, 0, 0.05)
  part(group, unitSphere, materials.rhamphBody, 0.17, 0.17, 0.24, 0, 0.03, -0.48)
  part(group, unitCone, materials.rhamphBeak, 0.07, 0.78, 0.07, 0, 0, -0.92, -Math.PI / 2)
  part(group, unitCone, materials.rhamphWing, 0.08, 0.34, 0.08, 0, 0.16, -0.44, 0.5)
  part(group, unitSphere, materials.rhamphBody, 0.06, 0.06, 0.86, 0, 0, 0.95, -0.08)
  part(group, unitBox, materials.rhamphWing, 0.34, 0.05, 0.38, 0, 0.02, 1.42, 0, 0, 0.78)
  part(group, unitSphere, materials.eye, 0.035, 0.035, 0.035, -0.14, 0.08, -0.5)
  part(group, unitSphere, materials.eye, 0.035, 0.035, 0.035, 0.14, 0.08, -0.5)
  for (const side of [-1, 1]) {
    const wing = new Group()
    wing.position.set(side * 0.16, 0.04, -0.05)
    const inner = new Mesh(unitBox, materials.rhamphWing)
    inner.scale.set(0.8, 0.045, 0.5)
    inner.position.set(side * 0.4, 0, 0)
    inner.castShadow = true
    wing.add(inner)
    const outer = new Mesh(unitBox, materials.rhamphWing)
    outer.scale.set(0.7, 0.035, 0.32)
    outer.position.set(side * 1.15, 0, 0.06)
    outer.rotation.y = side * -0.16
    outer.castShadow = true
    wing.add(outer)
    group.add(wing)
    arms.push(wing)
  }
  return { group, legs: [], arms, rate: 0, amplitude: 0 }
}

function makeTank(kind: 't90' | 'merkava'): BuiltModel {
  const group = new Group()
  const hull = kind === 'merkava' ? materials.tankTan : materials.tankGreen
  const length = kind === 'merkava' ? 6.4 : 6.6
  const width = kind === 'merkava' ? 3.5 : 3.3
  part(group, unitBox, hull, width, 0.85, length, 0, 0.82, 0.1)
  part(group, unitBox, hull, width * 0.86, 0.45, length * 0.86, 0, 1.42, 0.1)
  const wheels: TankWheel[] = []
  for (const side of [-1, 1]) {
    part(group, unitBox, materials.tankTrack, 0.55, 0.82, length * 1.02, side * (width * 0.5 + 0.06), 0.46, 0.1)
    part(group, unitBox, materials.tankDetail, 0.32, 0.36, length * 0.82, side * (width * 0.42), 1.72, kind === 'merkava' ? 0.4 : 0.1)
    // Six visible road wheels per side so the fallback tank rolls like the GLB.
    for (let i = 0; i < 6; i++) {
      const z = length * 0.36 - (i * length * 0.72) / 5
      const pivot = new Group()
      pivot.name = 'threatWheelPivot'
      pivot.position.set(side * (width * 0.5 + 0.28), 0.46, z)
      const wheel = new Mesh(unitCylinder, materials.tankTrack)
      wheel.scale.set(0.42, 0.18, 0.42)
      wheel.rotation.z = Math.PI / 2
      wheel.castShadow = true
      pivot.add(wheel)
      group.add(pivot)
      // The fallback is built facing -Z, so forward rolling turns -X on the axle.
      wheels.push({ pivot, axis: 'x', sign: -1, radius: 0.42, angle: 0 })
    }
  }
  // Sloped turret with a long forward gun and roof machine gun on its own ring.
  const turret = new Group()
  turret.name = 'threatTurretPivot'
  turret.position.set(0, 2.02, -0.25)
  part(turret, unitBox, hull, width * 0.64, 0.62, 2.5, 0, 0, 0)
  part(turret, unitBox, materials.tankDetail, 1.3, 0.26, 1.3, 0, 0.36, -0.25)
  part(turret, unitCylinder, materials.tankDetail, 0.14, 3.6, 0.14, 0, 0.04, -2.85, Math.PI / 2)
  part(turret, unitCylinder, materials.tankDetail, 0.24, 0.7, 0.24, 0, 0.04, -1.25, Math.PI / 2)
  if (kind === 'merkava') {
    part(turret, unitCylinder, materials.tankDetail, 0.05, 2.2, 0.05, 0.8, 1.08, 1.65)
    part(turret, unitCylinder, materials.tankDetail, 0.05, 2.0, 0.05, -0.8, 0.98, 1.85)
  }
  group.add(turret)
  return { group, legs: [], arms: [], rate: 0, amplitude: 0, turret, wheels }
}

const T90_TURRET_MESHES = ['Mesh_0023', 'Mesh_0000', 'Mesh_0043', 'Mesh_0015', 'Mesh_0030', 'Mesh_0026', 'Mesh_0028']
// Wheel centres of the T-90 GLB in model-root units: six road wheels per side
// plus the front idler and rear drive sprocket.
const T90_WHEEL_CENTERS: Array<{ x: number; y: number; z: number }> = []
for (const side of [-1, 1]) {
  for (const z of [50.24, 34.14, 17.94, 1.8, -14.57, -30.98]) {
    T90_WHEEL_CENTERS.push({ x: side * 28.17, y: 9.25, z })
  }
  T90_WHEEL_CENTERS.push({ x: side * 28.4, y: 15.65, z: -44.33 })
  T90_WHEEL_CENTERS.push({ x: side * 28.58, y: 16.91, z: 66.8 })
}
const MERKAVA_WHEELS = ['wheel', 'wheel2', 'wheel15', 'wheel16', 'wheel17', 'wheel18', 'wheel19', 'wheel20']

function findMeshByPrefix(root: Object3D, prefix: string) {
  let found: Mesh | null = null
  root.traverse((node) => {
    if (!found && node instanceof Mesh && node.name.startsWith(prefix)) found = node
  })
  return found
}

function createTankPivot(
  model: Object3D,
  center: Vector3,
  name: 'threatTurretPivot' | 'threatWheelPivot',
  wheel?: { axis: 'x' | 'z'; sign: number; radius: number },
) {
  const pivot = new Group()
  pivot.name = name
  pivot.position.copy(center)
  if (wheel) pivot.userData.threatWheel = wheel
  model.add(pivot)
  return pivot
}

/** Moves a loaded node under a pivot at `center`, preserving its world transform. */
function attachToTankPivot(
  node: Object3D,
  pivot: Object3D,
  center: Vector3,
  rootInverse: Matrix4,
) {
  const relative = new Matrix4().multiplyMatrices(rootInverse, node.matrixWorld)
  node.removeFromParent()
  const local = new Matrix4()
    .makeTranslation(-center.x, -center.y, -center.z)
    .multiply(relative)
  local.decompose(node.position, node.quaternion, node.scale)
  node.matrixAutoUpdate = true
  pivot.add(node)
}

/**
 * Splits the T-90's single combined road-wheel mesh into individual wheels so
 * each one can spin on its own axle. The GLB keeps both sides' wheels and
 * sprockets in one mesh, so triangles are grouped by the nearest wheel hub.
 */
function splitT90Wheels(model: Object3D, mesh: Mesh) {
  model.updateMatrixWorld(true)
  const rootInverse = model.matrixWorld.clone().invert()
  const meshMatrix = new Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld)
  const geometry = mesh.geometry
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const world = new Vector3()
  const positions: Vector3[] = []
  for (let i = 0; i < position.count; i++) {
    world.fromBufferAttribute(position, i).applyMatrix4(meshMatrix)
    positions.push(world.clone())
  }
  const buckets: number[][] = T90_WHEEL_CENTERS.map(() => [])
  const triangles = (index ? index.count : position.count) / 3
  for (let t = 0; t < triangles; t++) {
    const a = index ? index.getX(t * 3) : t * 3
    const b = index ? index.getX(t * 3 + 1) : t * 3 + 1
    const c = index ? index.getX(t * 3 + 2) : t * 3 + 2
    const pa = positions[a]
    const pb = positions[b]
    const pc = positions[c]
    const cx = (pa.x + pb.x + pc.x) / 3
    const cy = (pa.y + pb.y + pc.y) / 3
    const cz = (pa.z + pb.z + pc.z) / 3
    let nearest = 0
    let nearestDistance = Infinity
    for (let i = 0; i < T90_WHEEL_CENTERS.length; i++) {
      const hub = T90_WHEEL_CENTERS[i]
      const dx = cx - hub.x
      const dy = cy - hub.y
      const dz = cz - hub.z
      const distance = dx * dx + dy * dy + dz * dz
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearest = i
      }
    }
    buckets[nearest].push(a, b, c)
  }
  for (let i = 0; i < buckets.length; i++) {
    const indices = buckets[i]
    if (indices.length === 0) continue
    const hub = T90_WHEEL_CENTERS[i]
    const center = new Vector3(hub.x, hub.y, hub.z)
    let radius = 0
    for (const vertex of indices) {
      const p = positions[vertex]
      radius = Math.max(radius, Math.hypot(p.y - center.y, p.z - center.z))
    }
    const wheelGeometry = new BufferGeometry()
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      wheelGeometry.setAttribute(name, attribute)
    }
    wheelGeometry.setIndex(indices)
    const wheelMesh = new Mesh(wheelGeometry, mesh.material)
    wheelMesh.name = 't90Wheel'
    wheelMesh.castShadow = true
    wheelMesh.receiveShadow = true
    wheelMesh.frustumCulled = false
    wheelMesh.matrixAutoUpdate = false
    wheelMesh.matrix
      .makeTranslation(-center.x, -center.y, -center.z)
      .multiply(meshMatrix)
    const pivot = createTankPivot(model, center, 'threatWheelPivot', {
      // The T-90 faces +Z, so forward rolling is positive rotation around X.
      axis: 'x',
      sign: 1,
      radius: Math.max(0.1, radius),
    })
    wheelMesh.matrixWorldNeedsUpdate = true
    pivot.add(wheelMesh)
  }
  mesh.removeFromParent()
}

function rigT90(model: Object3D) {
  model.updateMatrixWorld(true)
  const turretMesh = findMeshByPrefix(model, 'Mesh_0023')
  if (turretMesh) {
    const bounds = new Box3().setFromObject(turretMesh)
    const center = bounds.getCenter(new Vector3())
    center.y = 0
    const pivot = createTankPivot(model, center, 'threatTurretPivot')
    const rootInverse = model.matrixWorld.clone().invert()
    for (const prefix of T90_TURRET_MESHES) {
      const mesh = findMeshByPrefix(model, prefix)
      if (mesh) attachToTankPivot(mesh, pivot, center, rootInverse)
    }
  }
  model.updateMatrixWorld(true)
  const wheelMesh = findMeshByPrefix(model, 'Mesh_0037')
  if (wheelMesh) splitT90Wheels(model, wheelMesh)
}

function rigMerkava(model: Object3D) {
  model.updateMatrixWorld(true)
  const turret = model.getObjectByName('turret')
  if (turret) {
    const bounds = new Box3().setFromObject(turret)
    const center = bounds.getCenter(new Vector3())
    center.y = 0
    const pivot = createTankPivot(model, center, 'threatTurretPivot')
    const rootInverse = model.matrixWorld.clone().invert()
    attachToTankPivot(turret, pivot, center, rootInverse)
  }
  for (const name of MERKAVA_WHEELS) {
    model.updateMatrixWorld(true)
    const wheel = model.getObjectByName(name)
    if (!wheel) continue
    const bounds = new Box3().setFromObject(wheel)
    const center = bounds.getCenter(new Vector3())
    const size = bounds.getSize(new Vector3())
    // Each wheel mesh holds the left/right pair, so spin about lateral Z.
    const pivot = createTankPivot(model, center, 'threatWheelPivot', {
      axis: 'z',
      sign: -1,
      radius: Math.max(0.05, Math.max(size.x, size.y) / 2),
    })
    const rootInverse = model.matrixWorld.clone().invert()
    attachToTankPivot(wheel, pivot, center, rootInverse)
  }
}

function prepareTankModel(model: Object3D, kind: ForestThreatKind) {
  if (kind === 't90') rigT90(model)
  else if (kind === 'merkava') rigMerkava(model)
}

function build(kind: ForestThreatKind): BuiltModel {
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
    case 'monster':
      return makeMonster()
    case 'reaper':
      return makeReaper()
    case 'rhamph':
      return makeRhamph()
    case 't90':
      return makeTank('t90')
    case 'merkava':
      return makeTank('merkava')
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
    entry.turret = null
    entry.wheels = []
    instance.traverse((node) => {
      if (node.name === 'threatTurretPivot') entry.turret = node
      else if (node.name === 'threatWheelPivot') {
        const wheel = node.userData.threatWheel as
          | { axis?: 'x' | 'z'; sign?: number; radius?: number }
          | undefined
        if (wheel && (wheel.axis === 'x' || wheel.axis === 'z')) {
          entry.wheels.push({
            pivot: node,
            axis: wheel.axis,
            sign: wheel.sign ?? 1,
            radius: Math.max(0.08, (wheel.radius ?? 0.35) * template.modelScale * entry.jitter),
            angle: 0,
          })
        }
      }
    })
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
      legs: asset.gait ? bindGallop(instance) : [],
      blend: 0,
    }
  }

  const requestModel = (kind: ForestThreatKind) => {
    if (loading.has(kind) || templates.has(kind)) return
    const asset = threatModelAssets[kind]
    if (!asset || typeof document === 'undefined') return
    const loader = new GLTFLoader()
    // The rigged zombie stores its diffuse texture in the legacy spec/gloss extension.
    loader.register((parser) => new SpecGlossMaterialPlugin(parser))
    const request = loader
      .loadAsync(new URL(asset.url, document.baseURI).href)
      .then((gltf) => {
        const model = gltf.scene
        // Multi-mesh diorama files bundle scenery around the creature; keep only the listed meshes.
        if (asset.meshes) {
          const keep = new Set(asset.meshes)
          const drop: Object3D[] = []
          model.traverse((node) => {
            if (node instanceof Mesh && !keep.has(node.name)) drop.push(node)
          })
          for (const node of drop) node.removeFromParent()
        }
        // The mixamo walk carries its own forward travel; drive it from the simulation instead.
        if (kind === 'zombie') for (const clip of gltf.animations) removeRootMotion(clip)
        model.updateMatrixWorld(true)
        // Re-pivot tank turrets and wheels so they can move independently of the hull.
        prepareTankModel(model, kind)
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
        const modelScale = asset.scale ?? (asset.height ? asset.height / size.y : 1)
        holder.scale.setScalar(modelScale)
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
          modelScale,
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
        const isTank = spec.category === 'vehicle'
        const badgeSize =
          isTank ? 1.5 : threat.kind === 'giant' ? 1.35 : threat.kind === 'monster' ? 1.05 : 0.85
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
          turret: built.turret ?? null,
          wheels: built.wheels ?? [],
        }
        entries.set(threat.id, entry)
        group.add(root)
        const template = templates.get(threat.kind)
        if (template) attachModel(entry, template)
        else if (threatModelAssets[threat.kind]) requestModel(threat.kind)
      }
      const moving = threat.state !== 'attack'
      const tank = forestThreatSpecs[threat.kind].category === 'vehicle'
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
          driveGallop(pose.legs, beat, pose.blend)
          entry.visual.rotation.x = Math.sin(beat + 0.6) * 0.03 * pose.blend
          bounce = Math.abs(Math.sin(beat)) * pose.gait.bob * pose.blend
        }
      } else {
        const amp = moving ? entry.amplitude : entry.amplitude * 0.15
        entry.legs.forEach((leg, index) => {
          const offset = swing[index % 4] * Math.PI * 0.5
          leg.rotation.x = Math.sin(stride + offset) * amp
        })
        entry.arms.forEach((arm, index) => {
          if (threat.kind === 'rhamph') {
            // Two wing roots beat symmetrically around the body axis.
            const side = index === 0 ? -1 : 1
            const beat = threat.phase * 9
            arm.rotation.z = side * (0.16 + Math.sin(beat) * 0.55)
            arm.rotation.x = 0
            return
          }
          const base = threat.kind === 'zombie' ? -1.28 : 0
          arm.rotation.x = base + (moving ? Math.sin(stride * 0.5 + index * Math.PI) * 0.14 : Math.sin(time * 5) * 0.08)
        })
        if (moving) bounce = Math.abs(Math.sin(stride)) * (threat.kind === 'giant' ? 0.12 : threat.kind === 'monster' ? 0.09 : 0.05)
        if (threat.kind === 'rhamph') bounce = Math.sin(threat.phase * 2.6) * 0.14
      }
      updateAlertBadge(
        entry.alert,
        threat.maxHealth > 0 ? threat.health / threat.maxHealth : 0,
      )
      const pulse = 1 + Math.sin(time * 5.2 + threat.phase) * 0.08
      const flying = forestThreatSpecs[threat.kind].hover !== undefined
      entry.ring.visible = showMarkers && !flying
      entry.badge.visible = showMarkers
      entry.ring.position.y = 0.08 - bounce
      entry.ring.scale.setScalar(entry.radius * 1.15 * pulse)
      entry.badge.position.y = entry.height + 0.85 + Math.sin(time * 4.4 + threat.phase) * 0.08 - bounce
      if (entry.turret) entry.turret.rotation.y = -threat.turretYaw
      const rolled = threat.speed * dt
      if (rolled !== 0) {
        for (const wheel of entry.wheels) {
          wheel.angle += rolled / wheel.radius
          wheel.pivot.rotation[wheel.axis] = wheel.angle * wheel.sign
        }
      }
      entry.group.position.set(threat.x, threat.y + bounce, threat.z)
      entry.group.rotation.y = -threat.heading
      entry.group.rotation.x =
        !tank && showMarkers && threat.state === 'attack' ? Math.sin(threat.phase * 7) * 0.07 : 0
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
