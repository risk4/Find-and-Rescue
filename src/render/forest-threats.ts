import {
  AnimationMixer,
  Box3,
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { forestThreatSpecs, type ForestThreat, type ForestThreatKind } from '../simulation/forest-threats.ts'

const unitBox = new BoxGeometry(1, 1, 1)
const unitSphere = new SphereGeometry(1, 10, 8)
const unitCone = new ConeGeometry(1, 1, 8)
const unitCylinder = new CylinderGeometry(1, 1, 1, 8)

const assetFiles: Partial<Record<ForestThreatKind, string>> = {
  wolf: '/models/forest-threats/wolf.glb',
  bear: '/models/forest-threats/bear.glb',
  tiger: '/models/forest-threats/tiger.glb',
  zombie: '/models/forest-threats/zombie.glb',
}

type ThreatAsset = { scene: Object3D; animations: import('three').AnimationClip[] }
const assetLoader = new GLTFLoader()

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
  legs: Object3D[]
  arms: Object3D[]
  rate: number
  amplitude: number
  mixer?: AnimationMixer
  actions?: Map<string, ReturnType<AnimationMixer['clipAction']>>
  activeAction?: ReturnType<AnimationMixer['clipAction']>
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
  return { kind: 'wolf' as const, group, legs, arms: [] as Object3D[], rate: 9.5, amplitude: 0.62 }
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
  return { kind: 'bear' as const, group, legs, arms: [] as Object3D[], rate: 7.2, amplitude: 0.5 }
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
  return { kind: 'tiger' as const, group, legs, arms: [] as Object3D[], rate: 10, amplitude: 0.66 }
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
  return { kind: 'zombie' as const, group, legs, arms, rate: 4.6, amplitude: 0.38 }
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
  return { kind: 'giant' as const, group, legs, arms, rate: 3.3, amplitude: 0.34 }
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
function makeAnimatedAssetEntry(kind: ForestThreatKind, asset: ThreatAsset): Entry {
  const group = new Group()
  const model = cloneSkeleton(asset.scene)
  const bounds = new Box3().setFromObject(model)
  const size = bounds.getSize(new Vector3())
  const targetHeight = forestThreatSpecs[kind].height
  const scale = targetHeight / Math.max(0.001, size.y)
  model.scale.multiplyScalar(scale)
  model.position.set(
    -(bounds.min.x + bounds.max.x) * 0.5 * scale,
    -bounds.min.y * scale,
    -(bounds.min.z + bounds.max.z) * 0.5 * scale,
  )
  model.traverse((node) => {
    if (node instanceof Mesh) {
      node.castShadow = true
      node.receiveShadow = true
    }
  })
  group.add(model)
  const mixer = new AnimationMixer(model)
  const actions = new Map<string, ReturnType<AnimationMixer['clipAction']>>()
  for (const clip of asset.animations) actions.set(clip.name.toLowerCase(), mixer.clipAction(clip))
  return { kind, group, legs: [], arms: [], rate: 0, amplitude: 0, mixer, actions }
}

function selectAnimation(entry: Entry, state: ForestThreat['state']) {
  if (!entry.actions?.size || !entry.mixer) return
  const names = [...entry.actions.keys()]
  const find = (...terms: string[]) => names.find((name) => terms.some((term) => name.includes(term)))
  const selected = state === 'attack'
    ? find('attack', 'bite', 'hit', 'howl') ?? names[0]
    : find('run', 'walk fast', 'walk', 'idle') ?? names[0]
  const action = entry.actions.get(selected)
  if (!action || action === entry.activeAction) return
  entry.activeAction?.fadeOut(0.18)
  action.reset().fadeIn(0.18).play()
  entry.activeAction = action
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
  const assets = new Map<ForestThreatKind, ThreatAsset>()
  const assetsReady = Promise.all(
    Object.entries(assetFiles).map(async ([kind, url]) => {
      try {
        const gltf = await assetLoader.loadAsync(url)
        assets.set(kind as ForestThreatKind, { scene: gltf.scene, animations: gltf.animations })
        for (const entry of entries.values()) {
          if (entry.kind !== kind) continue
          const replacement = makeAnimatedAssetEntry(entry.kind, assets.get(entry.kind)!)
          replacement.group.scale.copy(entry.group.scale)
          group.remove(entry.group)
          entry.group = replacement.group
          entry.legs = replacement.legs
          entry.arms = replacement.arms
          entry.mixer = replacement.mixer
          entry.actions = replacement.actions
          entry.activeAction = undefined
          group.add(entry.group)
        }
      } catch (error) {
        console.warn(`Could not load forest threat model: ${url}`, error)
      }
    }),
  )

  const update = (threats: readonly ForestThreat[], time: number, dt: number) => {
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
        const built = assets.has(threat.kind)
          ? makeAnimatedAssetEntry(threat.kind, assets.get(threat.kind)!)
          : build(threat.kind)
        const seed = (threat.id * 2654435761) >>> 0
        const jitter = 0.92 + ((seed % 1000) / 1000) * 0.16
        built.group.scale.setScalar(jitter)
        entry = built
        entries.set(threat.id, entry)
        group.add(entry.group)
      }
      const moving = threat.state !== 'attack'
      const stride = threat.phase * entry.rate
      const amp = moving ? entry.amplitude : entry.amplitude * 0.15
      if (entry.mixer) {
        selectAnimation(entry, threat.state)
        entry.mixer.update(dt)
      }
      entry.legs.forEach((leg, index) => {
        const offset = swing[index % 4] * Math.PI * 0.5
        leg.rotation.x = Math.sin(stride + offset) * amp
      })
      if (!entry.mixer) entry.arms.forEach((arm, index) => {
        const base = threat.kind === 'zombie' ? -1.28 : 0
        arm.rotation.x = base + (moving ? Math.sin(stride * 0.5 + index * Math.PI) * 0.14 : Math.sin(time * 5) * 0.08)
      })
      const bounce = moving ? Math.abs(Math.sin(stride || threat.phase * 5)) * (threat.kind === 'giant' ? 0.12 : 0.035) : 0
      entry.group.position.set(threat.x, threat.y + bounce, threat.z)
      entry.group.rotation.y = -threat.heading
      entry.group.rotation.x = threat.state === 'attack' ? Math.sin(threat.phase * 7) * 0.07 : 0
    }
    for (const [id, entry] of entries) {
      if (seen.has(id)) continue
      group.remove(entry.group)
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
    for (const entry of entries.values()) group.remove(entry.group)
    entries.clear()
    for (const burst of impacts) {
      burst.life = 0
      burst.mesh.visible = false
    }
  }

  return { group, update, clear, impact, assetsReady }
}
