import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  type Material,
  SphereGeometry,
  SpotLight,
  Texture,
  TorusGeometry,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { LandVehicle, LandVehicleModel } from '../simulation/land-vehicle.ts'
import { loftData, makeTrackPath, type LoftSection, type TrackPath, type TrackPoint } from './vehicle-loft.ts'

const TAU = Math.PI * 2

const palette: Record<LandVehicleModel, number> = {
  f150: 0x7d8a76,
  humvee: 0x6b6f4c,
  'lynx-kf41': 0x5f6a4a,
  'm2-bradley': 0x56613f,
}

type Materials = ReturnType<typeof makeMaterials>

function disposeImportedScene(root: Object3D) {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  const textures = new Set<Texture>()
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    geometries.add(node.geometry)
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(material)
      for (const value of Object.values(material)) {
        if (value instanceof Texture) textures.add(value)
      }
    }
  })
  for (const geometry of geometries) geometry.dispose()
  for (const material of materials) material.dispose()
  for (const texture of textures) texture.dispose()
}

function makeMaterials(paintColor: number, finish: 'auto' | 'armor') {
  const base = new Color(paintColor)
  const rough = finish === 'auto' ? 0.34 : 0.78
  const metal = finish === 'auto' ? 0.35 : 0.18
  // Painted skins carry a baked mud and camouflage tint in their vertex colours.
  const hullPaint =
    finish === 'auto'
      ? new MeshPhysicalMaterial({
          color: base,
          vertexColors: true,
          roughness: rough,
          metalness: metal,
          clearcoat: 0.55,
          clearcoatRoughness: 0.32,
        })
      : new MeshStandardMaterial({ color: base, vertexColors: true, roughness: rough, metalness: metal })
  const paint = new MeshStandardMaterial({ color: base, roughness: rough, metalness: metal })
  const paintLight = new MeshStandardMaterial({
    color: base.clone().lerp(new Color(0xffffff), finish === 'auto' ? 0.16 : 0.1),
    roughness: rough + 0.05,
    metalness: metal * 0.9,
  })
  const paintDark = new MeshStandardMaterial({
    color: base.clone().multiplyScalar(finish === 'auto' ? 0.58 : 0.7),
    roughness: rough + 0.08,
    metalness: metal * 0.8,
  })
  const trim = new MeshStandardMaterial({ color: 0x15191b, roughness: 0.84, metalness: 0.14 })
  const rubber = new MeshStandardMaterial({ color: 0x0e1011, roughness: 0.97, metalness: 0.02 })
  const tread = new MeshStandardMaterial({ color: 0x191c1d, roughness: 0.95, metalness: 0.04 })
  const trackSteel = new MeshStandardMaterial({ color: 0x2d2f2c, roughness: 0.72, metalness: 0.6 })
  const steel = new MeshStandardMaterial({ color: 0x8b9294, roughness: 0.36, metalness: 0.85 })
  const steelDark = new MeshStandardMaterial({ color: 0x3a4143, roughness: 0.52, metalness: 0.72 })
  const glass = new MeshPhysicalMaterial({
    color: 0x152b38,
    roughness: 0.06,
    metalness: 0.5,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  })
  const interior = new MeshStandardMaterial({ color: 0x101415, roughness: 0.94 })
  const light = new MeshStandardMaterial({
    color: 0xffe9bd,
    emissive: 0xffd58a,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  })
  const tail = new MeshStandardMaterial({
    color: 0x8f1714,
    emissive: 0x3d0504,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  })
  const canvas = new MeshStandardMaterial({ color: 0x424835, roughness: 0.92, metalness: 0.02 })
  const rust = new MeshStandardMaterial({ color: 0x6a4a34, roughness: 0.9, metalness: 0.3 })
  return {
    hullPaint,
    paint,
    paintLight,
    paintDark,
    trim,
    rubber,
    tread,
    trackSteel,
    steel,
    steelDark,
    glass,
    interior,
    light,
    tail,
    canvas,
    rust,
  }
}

function box(
  parent: Object3D,
  material: MeshStandardMaterial,
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  radius = 0.04,
) {
  const geometry =
    radius > 0
      ? new RoundedBoxGeometry(width, height, depth, 1, Math.min(radius, width / 2, height / 2, depth / 2))
      : new BoxGeometry(width, height, depth)
  const mesh = new Mesh(geometry, material)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

function plate(
  parent: Object3D,
  material: MeshStandardMaterial,
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
) {
  return box(parent, material, width, height, depth, x, y, z, 0)
}

function cylinder(
  parent: Object3D,
  material: MeshStandardMaterial,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  x: number,
  y: number,
  z: number,
  axis: 'x' | 'y' | 'z' = 'y',
  segments = 18,
) {
  const mesh = new Mesh(new CylinderGeometry(radiusTop, radiusBottom, height, segments), material)
  if (axis === 'x') mesh.rotation.z = Math.PI / 2
  if (axis === 'z') mesh.rotation.x = Math.PI / 2
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

function sphere(
  parent: Object3D,
  material: MeshStandardMaterial,
  radius: number,
  x: number,
  y: number,
  z: number,
  scale = new Vector3(1, 1, 1),
) {
  const mesh = new Mesh(new SphereGeometry(radius, 14, 10), material)
  mesh.position.set(x, y, z)
  mesh.scale.copy(scale)
  parent.add(mesh)
  return mesh
}

/** Baked dirt that climbs the lower body, plus faint camouflage blotches on armour. */
function surfaceColors(positions: Float32Array, camo: number) {
  const colors = new Float32Array(positions.length)
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]
    const y = positions[i + 1]
    const z = positions[i + 2]
    const patchy = 0.55 + 0.45 * Math.abs(Math.sin(z * 2.7 + x * 4.1 + y * 3.3))
    const mud = Math.max(0, Math.min(1, (0.98 - y) / 0.5)) * patchy
    const blot = Math.sin(x * 3.1 + z * 1.6) * Math.sin(z * 2.2 - x * 1.7 + 1.1)
    const shade = 1 - camo * 0.26 * Math.max(0, Math.min(1, (blot - 0.15) * 3))
    colors[i] = shade + (0.42 - shade) * mud
    colors[i + 1] = shade + (0.33 - shade) * mud
    colors[i + 2] = shade + (0.24 - shade) * mud
  }
  return colors
}

/** A smooth lofted body: rounded fenders, sloped plates and tumblehome instead of stacked boxes. */
function skin(
  parent: Object3D,
  material: MeshStandardMaterial,
  sections: readonly LoftSection[],
  options: { ring?: number; camo?: number } = {},
) {
  const data = loftData(sections, options.ring ?? 20)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3))
  geometry.setAttribute('color', new BufferAttribute(surfaceColors(data.positions, options.camo ?? 0), 3))
  geometry.setIndex(new BufferAttribute(data.indices, 1))
  geometry.computeVertexNormals()
  const mesh = new Mesh(geometry, material)
  parent.add(mesh)
  return mesh
}

type Corner = {
  mount: Group
  spin: Group
  radius: number
  /** 0 front-left, 1 front-right, 2 rear-left, 3 rear-right. */
  index: number
  steer: boolean
  base: number
}

type Wheel = { group: Group; radius: number }

function wheel(materials: Materials, radius: number, width: number, style: 'alloy' | 'steel' | 'offroad'): Wheel {
  const group = new Group()
  group.name = 'procedural-wheel-spin'
  const tire = cylinder(group, materials.rubber, radius - 0.04, radius - 0.04, width, 0, 0, 0, 'x', 24)
  tire.name = 'tire'
  // Rounded sidewall shoulders on both faces.
  for (const side of [-1, 1]) {
    const shoulder = new Mesh(new TorusGeometry(radius * 0.8, width * 0.2, 6, 24), materials.rubber)
    shoulder.rotation.y = Math.PI / 2
    shoulder.position.x = side * width * 0.34
    group.add(shoulder)
  }
  const rimRadius = style === 'offroad' ? radius * 0.5 : radius * 0.58
  cylinder(group, style === 'alloy' ? materials.steel : materials.steelDark, rimRadius, rimRadius, width * 1.02, 0, 0, 0, 'x', 18)
  cylinder(group, materials.steelDark, radius * 0.19, radius * 0.19, width * 1.08, 0, 0, 0, 'x', 12)
  if (style === 'alloy') {
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * TAU
      for (const side of [-1, 1]) {
        const spoke = new Mesh(new BoxGeometry(0.035, radius * 0.62, 0.1), materials.steel)
        spoke.position.set(side * width * 0.53, Math.cos(angle) * radius * 0.3, Math.sin(angle) * radius * 0.3)
        spoke.rotation.x = angle
        group.add(spoke)
      }
    }
  } else {
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * TAU
      const bolt = new Mesh(new CylinderGeometry(0.022, 0.022, width * 1.1, 6), materials.steel)
      bolt.rotation.z = Math.PI / 2
      bolt.position.set(0, Math.cos(angle) * radius * 0.3, Math.sin(angle) * radius * 0.3)
      group.add(bolt)
    }
  }
  // Tread lugs: chunky blocks for all-terrain tyres, finer ones elsewhere.
  const lugs = style === 'offroad' ? 22 : 16
  const lugDepth = style === 'offroad' ? 0.2 : 0.11
  const lug = new InstancedMesh(new BoxGeometry(width * 0.88, style === 'offroad' ? 0.085 : 0.055, lugDepth), materials.tread, lugs)
  const dummy = new Object3D()
  for (let i = 0; i < lugs; i++) {
    const angle = (i / lugs) * TAU
    dummy.position.set(0, Math.cos(angle) * (radius - 0.03), Math.sin(angle) * (radius - 0.03))
    dummy.rotation.set(angle, 0, 0)
    dummy.updateMatrix()
    lug.setMatrixAt(i, dummy.matrix)
  }
  lug.instanceMatrix.needsUpdate = true
  group.add(lug)
  return { group, radius }
}

function addWheel(
  parent: Object3D,
  corners: Corner[],
  materials: Materials,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  style: 'alloy' | 'steel' | 'offroad',
  steer: boolean,
) {
  const mount = new Group()
  mount.position.set(x, y, z)
  const w = wheel(materials, radius, width, style)
  mount.add(w.group)
  parent.add(mount)
  const index = (z > 0 ? 2 : 0) + (x > 0 ? 1 : 0)
  corners.push({ mount, spin: w.group, radius, index, steer, base: y })
}

type TrackRig = {
  side: -1 | 1
  mesh: InstancedMesh
  path: TrackPath
  count: number
  wheels: Array<{ mount: Group; spin: Group; radius: number; z: number; base: number }>
  half: number
}

/** A real closed track loop: plates travel the path, so tracks visibly run and skid-steer. */
function trackRig(
  parent: Object3D,
  materials: Materials,
  side: -1 | 1,
  x: number,
  width: number,
  length: number,
  roadWheels: number,
): TrackRig {
  const group = new Group()
  group.position.set(x, 0, 0)
  parent.add(group)
  const thickness = 0.055
  const endRadius = 0.37
  const path = makeTrackPath(length, endRadius, 0, thickness)
  const count = Math.round(path.total / 0.2)
  const pitch = path.total / count
  const base = new BoxGeometry(width, thickness, pitch * 0.93)
  const grouser = new BoxGeometry(width * 0.94, 0.04, 0.035)
  grouser.translate(0, -thickness / 2 - 0.012, pitch * 0.28)
  const guide = new BoxGeometry(0.06, 0.05, 0.1)
  guide.translate(0, thickness / 2 + 0.02, 0)
  const plateGeometry = mergeGeometries([base, grouser, guide])!
  const mesh = new InstancedMesh(plateGeometry, materials.trackSteel, count)
  mesh.name = 'procedural-track-belt'
  group.add(mesh)

  const half = length / 2 - endRadius
  const wheels: TrackRig['wheels'] = []
  const radius = 0.29
  const baseY = thickness + radius
  const span = half - 0.6
  for (let i = 0; i < roadWheels; i++) {
    const mount = new Group()
    const z = -span + (i * 2 * span) / (roadWheels - 1)
    mount.position.set(0, baseY, z)
    const w = wheel(materials, radius, width * 0.7, 'steel')
    mount.add(w.group)
    group.add(mount)
    wheels.push({ mount, spin: w.group, radius, z, base: baseY })
  }
  const endY = path.radius + thickness / 2
  for (const z of [-half, half]) {
    const mount = new Group()
    mount.position.set(0, endY, z)
    const r = endRadius - 0.02
    const w = wheel(materials, r, width * 0.66, 'steel')
    mount.add(w.group)
    group.add(mount)
    wheels.push({ mount, spin: w.group, radius: r, z: Math.sign(z) * 99, base: endY })
  }
  // Return rollers carry the top run.
  for (const z of [-half * 0.5, half * 0.15]) {
    cylinder(group, materials.steelDark, 0.07, 0.07, width * 0.5, 0, endY + path.radius - 0.1, z, 'x', 10)
  }
  return { side, mesh, path, count, wheels, half }
}

function headlights(parent: Object3D, materials: Materials, width: number, y: number, z: number, radius = 0.1) {
  for (const x of [-width / 2, width / 2]) {
    const lamp = sphere(parent, materials.light, radius, x, y, z, new Vector3(1.25, 1, 0.55))
    lamp.name = 'headlight'
  }
}

type Built = { group: Group; corners: Corner[]; tracks: TrackRig[]; lampY: number; lampZ: number }

const archRing = (radius: number) => new TorusGeometry(radius, 0.07, 6, 18, Math.PI)

function pickup(m: Materials): Built {
  const group = new Group()
  const corners: Corner[] = []
  const radius = 0.58
  // Frame rails and the underbody tray.
  for (const x of [-0.6, 0.6]) plate(group, m.trim, 0.16, 0.16, 4.9, x, 0.62, 0)
  box(group, m.paintDark, 1.5, 0.12, 4.4, 0, 0.7, 0, 0.03)

  // Smooth tub-and-hood skin and a tumblehome cab.
  skin(
    group,
    m.hullPaint,
    [
      { z: -2.7, yb: 0.7, yt: 1.0, wb: 0.72, wt: 0.68, n: 4 },
      { z: -2.54, yb: 0.62, yt: 1.14, wb: 0.9, wt: 0.86, n: 4 },
      { z: -1.7, yb: 0.64, yt: 1.34, wb: 0.93, wt: 0.88, n: 4.5 },
      { z: -0.62, yb: 0.64, yt: 1.3, wb: 0.94, wt: 0.9, n: 4.5 },
      { z: 2.5, yb: 0.64, yt: 1.22, wb: 0.94, wt: 0.92, n: 5 },
      { z: 2.76, yb: 0.68, yt: 1.12, wb: 0.9, wt: 0.88, n: 4 },
      { z: 2.82, yb: 0.68, yt: 1.12, wb: 0.9, wt: 0.88, n: 4 },
    ],
    { ring: 24 },
  )
  skin(
    group,
    m.hullPaint,
    [
      { z: -0.66, yb: 1.2, yt: 1.6, wb: 0.9, wt: 0.82, n: 3.4 },
      { z: -0.22, yb: 1.2, yt: 2.04, wb: 0.92, wt: 0.77, n: 3.4 },
      { z: 0.7, yb: 1.2, yt: 2.08, wb: 0.92, wt: 0.75, n: 3.4 },
      { z: 1.12, yb: 1.2, yt: 1.72, wb: 0.9, wt: 0.82, n: 3.4 },
    ],
    { ring: 24 },
  )
  box(group, m.paintLight, 1.6, 0.05, 1.45, 0, 1.28, -1.7, 0.04)
  // Raked glass.
  const windshield = box(group, m.glass, 1.5, 0.6, 0.06, 0, 1.76, -0.56, 0.03)
  windshield.rotation.x = 0.46
  const rearGlass = box(group, m.glass, 1.44, 0.5, 0.06, 0, 1.78, 1.0, 0.03)
  rearGlass.rotation.x = -0.4
  for (const x of [-0.865, 0.865]) {
    box(group, m.glass, 0.04, 0.42, 0.64, x, 1.76, -0.1, 0.01)
    box(group, m.glass, 0.04, 0.4, 0.44, x, 1.76, 0.62, 0.01)
    box(group, m.trim, 0.06, 0.6, 0.06, x, 1.72, 0.26, 0)
  }
  // Open bed: floor and walls.
  box(group, m.interior, 1.62, 0.06, 1.7, 0, 1.24, 1.86, 0.02)
  for (const x of [-0.88, 0.88]) box(group, m.paint, 0.12, 0.46, 1.74, x, 1.45, 1.86, 0.04)
  box(group, m.paint, 1.86, 0.46, 0.12, 0, 1.45, 2.72, 0.04)
  box(group, m.paint, 1.86, 0.46, 0.12, 0, 1.45, 0.98, 0.04)

  // Overland kit: roof rack, light bar, jerry cans, snorkel, bull bar, winch and sliders.
  for (const x of [-0.62, 0.62]) cylinder(group, m.steelDark, 0.02, 0.02, 1.3, x, 2.15, 0.12, 'z', 8)
  for (let i = 0; i < 5; i++) cylinder(group, m.steelDark, 0.016, 0.016, 1.24, 0, 2.15, -0.42 + i * 0.28, 'x', 6)
  box(group, m.trim, 1.05, 0.07, 0.07, 0, 2.2, -0.52, 0.01)
  const bar = box(group, m.light, 0.95, 0.04, 0.03, 0, 2.2, -0.57, 0)
  bar.name = 'lightbar'
  box(group, m.rust, 0.3, 0.38, 0.14, -0.35, 2.3, 0.45, 0.03)
  box(group, m.canvas, 0.3, 0.38, 0.14, -0.35, 2.3, 0.7, 0.03)
  box(group, m.canvas, 0.8, 0.22, 0.5, 0.2, 2.26, 0.55, 0.05)
  cylinder(group, m.steelDark, 0.045, 0.045, 1.05, 0.92, 1.72, -0.62, 'y', 10)
  box(group, m.trim, 0.12, 0.2, 0.16, 0.92, 2.32, -0.64, 0.03)
  cylinder(group, m.steelDark, 0.035, 0.035, 0.7, -0.45, 1.05, -2.8, 'y', 8)
  cylinder(group, m.steelDark, 0.035, 0.035, 0.7, 0.45, 1.05, -2.8, 'y', 8)
  cylinder(group, m.steelDark, 0.035, 0.035, 1.0, 0, 1.4, -2.8, 'x', 8)
  cylinder(group, m.steelDark, 0.035, 0.035, 1.0, 0, 0.7, -2.8, 'x', 8)
  box(group, m.steelDark, 0.36, 0.22, 0.26, 0, 0.86, -2.72, 0.03)
  cylinder(group, m.steel, 0.07, 0.07, 0.3, 0, 0.86, -2.9, 'x', 12)
  for (const side of [-1, 1]) {
    cylinder(group, m.steelDark, 0.05, 0.05, 2.2, side * 1.04, 0.54, 0.0, 'z', 8)
    box(group, m.trim, 0.2, 0.04, 1.8, side * 1.1, 0.7, 0.0, 0.01)
    box(group, m.trim, 0.03, 0.4, 0.34, side * 1.1, 0.66, 2.35, 0.01)
    box(group, m.glass, 0.08, 0.16, 0.12, side * 1.0, 1.62, -0.52, 0.02)
    box(group, m.trim, 0.14, 0.12, 0.08, side * 1.01, 1.62, -0.56, 0.02)
  }
  box(group, m.trim, 1.42, 0.34, 0.08, 0, 1.0, -2.56, 0.02)
  for (let i = 0; i < 4; i++) plate(group, m.steel, 1.28, 0.03, 0.03, 0, 0.9 + i * 0.08, -2.6)
  headlights(group, m, 1.2, 1.04, -2.6, 0.1)
  for (const x of [-0.74, 0.74]) box(group, m.tail, 0.28, 0.22, 0.07, x, 1.16, 2.8, 0.02).name = 'taillight'
  box(group, m.steelDark, 1.9, 0.12, 0.16, 0, 0.56, 2.84, 0.02)
  cylinder(group, m.steelDark, 0.05, 0.05, 0.5, 0.7, 0.54, 2.98, 'z', 8)
  for (const side of [-1, 1]) {
    for (const z of [-1.78, 1.78]) {
      const arch = new Mesh(archRing(radius + 0.1), m.paintDark)
      arch.rotation.y = Math.PI / 2
      arch.position.set(side * 1.0, radius, z)
      group.add(arch)
      cylinder(group, m.interior, radius + 0.05, radius + 0.05, 0.08, side * 0.86, radius, z, 'x', 20)
    }
    plate(group, m.rubber, 0.4, 0.4, 0.04, side * 1.0, 0.52, 2.45)
  }

  // Four planted all-terrain wheels, the front pair steering.
  for (const x of [-0.98, 0.98]) {
    for (const z of [-1.78, 1.78]) addWheel(group, corners, m, x, radius, z, radius, 0.4, 'offroad', z < 0)
  }
  return { group, corners, tracks: [], lampY: 1.04, lampZ: -2.62 }
}

function humvee(m: Materials): Built {
  const group = new Group()
  const corners: Corner[] = []
  const radius = 0.56
  // Armoured tub, hood and slab-sided troop cabin, all skinned smoothly.
  skin(
    group,
    m.hullPaint,
    [
      { z: -2.3, yb: 0.64, yt: 1.12, wb: 0.9, wt: 0.84, n: 5 },
      { z: -2.05, yb: 0.58, yt: 1.34, wb: 1.0, wt: 0.94, n: 5 },
      { z: -0.9, yb: 0.58, yt: 1.42, wb: 1.0, wt: 0.96, n: 5 },
      { z: 2.3, yb: 0.58, yt: 1.46, wb: 1.04, wt: 1.0, n: 6 },
      { z: 2.5, yb: 0.64, yt: 1.34, wb: 0.96, wt: 0.92, n: 5 },
      { z: 2.56, yb: 0.64, yt: 1.31, wb: 0.94, wt: 0.9, n: 5 },
      { z: 2.6, yb: 0.64, yt: 1.31, wb: 0.94, wt: 0.9, n: 5 },
    ],
    { ring: 24, camo: 0.6 },
  )
  skin(
    group,
    m.hullPaint,
    [
      { z: -1.0, yb: 1.4, yt: 1.98, wb: 0.96, wt: 0.88, n: 6 },
      { z: -0.9, yb: 1.4, yt: 2.06, wb: 0.99, wt: 0.9, n: 6 },
      { z: 1.65, yb: 1.4, yt: 2.06, wb: 0.99, wt: 0.9, n: 6 },
      { z: 1.76, yb: 1.4, yt: 1.98, wb: 0.96, wt: 0.88, n: 6 },
      { z: 1.82, yb: 1.4, yt: 1.93, wb: 0.94, wt: 0.86, n: 6 },
      { z: 1.86, yb: 1.4, yt: 1.93, wb: 0.94, wt: 0.86, n: 6 },
      { z: 1.9, yb: 1.93, yt: 1.93, wb: 0.86, wt: 0.86, n: 6 },
    ],
    { ring: 24, camo: 0.6 },
  )
  skin(
    group,
    m.hullPaint,
    [
      { z: -2.22, yb: 1.28, yt: 1.46, wb: 0.84, wt: 0.74, n: 5 },
      { z: -1.0, yb: 1.28, yt: 1.6, wb: 0.9, wt: 0.82, n: 5 },
    ],
    { ring: 20, camo: 0.6 },
  )
  box(group, m.paintDark, 1.86, 0.22, 0.2, 0, 1.3, 2.5, 0.04)
  for (const x of [-1.0, 1.0]) {
    box(group, m.trim, 0.07, 0.64, 0.06, x, 1.72, -0.5, 0.01)
    box(group, m.trim, 0.07, 0.64, 0.06, x, 1.72, 0.5, 0.01)
    box(group, m.trim, 0.07, 0.64, 0.06, x, 1.72, 1.4, 0.01)
    box(group, m.glass, 0.04, 0.34, 0.74, x, 1.82, 0.0, 0.01)
    box(group, m.glass, 0.04, 0.34, 0.74, x, 1.82, 0.95, 0.01)
    box(group, m.trim, 0.2, 0.08, 1.6, x * 1.06, 0.62, 0.22, 0.03)
    box(group, m.paintDark, 0.14, 0.14, 2.0, x * 1.06, 1.2, 0.2, 0.03)
  }
  const windshield = box(group, m.glass, 1.56, 0.54, 0.055, 0, 1.8, -1.0, 0.02)
  windshield.rotation.x = 0.14
  box(group, m.trim, 1.72, 0.06, 0.08, 0, 2.08, -1.06, 0.02)
  for (const x of [-0.82, 0, 0.82]) box(group, m.trim, 0.06, 0.56, 0.08, x, 1.8, -1.04, 0.02)
  box(group, m.glass, 1.4, 0.42, 0.055, 0, 1.8, 1.74, 0.02).rotation.x = -0.1

  // Grille, bumpers, brush guard and lamps.
  box(group, m.trim, 1.48, 0.46, 0.1, 0, 1.14, -2.34, 0.02)
  for (let i = 0; i < 5; i++) plate(group, m.steelDark, 1.26, 0.035, 0.04, 0, 0.98 + i * 0.07, -2.4)
  box(group, m.steelDark, 2.08, 0.18, 0.22, 0, 0.7, -2.46, 0.04)
  box(group, m.steelDark, 2.04, 0.16, 0.2, 0, 0.7, 2.58, 0.03)
  for (const x of [-0.76, 0.76]) {
    box(group, m.trim, 0.42, 0.34, 0.1, x, 1.04, -2.4, 0.02)
    sphere(group, m.light, 0.115, x, 1.04, -2.46, new Vector3(1.25, 1, 0.55)).name = 'headlight'
    box(group, m.tail, 0.22, 0.2, 0.06, x, 1.24, 2.54, 0.02)
  }
  for (const x of [-0.78, -0.26, 0.26, 0.78]) {
    box(group, m.steelDark, 0.07, 0.72, 0.07, x, 1.05, -2.58, 0.01).rotation.x = -0.12
  }
  box(group, m.steelDark, 1.75, 0.07, 0.08, 0, 1.4, -2.54, 0.01)
  for (const x of [-0.72, 0.72]) {
    for (const z of [-1.525, 1.525]) {
      const arch = new Mesh(archRing(radius + 0.11), m.paintDark)
      arch.rotation.y = Math.PI / 2
      arch.position.set(Math.sign(x) * 1.1, radius, z)
      group.add(arch)
    }
  }
  // Roof rack, antenna, snorkel and spare wheel.
  for (const x of [-0.8, 0.8]) cylinder(group, m.steelDark, 0.022, 0.022, 2.2, x, 2.2, 0.35, 'z', 8)
  for (let i = 0; i < 6; i++) cylinder(group, m.steelDark, 0.016, 0.016, 1.64, 0, 2.2, -0.55 + i * 0.38, 'x', 6)
  cylinder(group, m.steelDark, 0.03, 0.03, 1.2, -0.76, 2.72, 1.3, 'y', 8)
  cylinder(group, m.steelDark, 0.05, 0.05, 1.2, 1.02, 1.9, -0.92, 'y', 10)
  const spare = wheel(m, 0.52, 0.3, 'offroad')
  spare.group.rotation.y = Math.PI / 2
  spare.group.position.set(0.25, 1.4, 2.62)
  group.add(spare.group)
  // Ring-mounted M2HB.
  cylinder(group, m.steelDark, 0.5, 0.56, 0.12, 0, 2.18, 0.0, 'y', 20)
  cylinder(group, m.steelDark, 0.12, 0.14, 0.32, 0, 2.34, -0.1, 'y', 12)
  box(group, m.trim, 0.26, 0.24, 0.56, 0, 2.5, -0.2, 0.04)
  box(group, m.trim, 0.12, 0.12, 0.45, 0, 2.5, -0.62, 0.03)
  cylinder(group, m.steelDark, 0.038, 0.046, 2.3, 0, 2.5, -1.75, 'z', 12)
  cylinder(group, m.steelDark, 0.07, 0.07, 0.24, 0, 2.5, -2.95, 'z', 10)
  for (const x of [-0.36, 0.36]) box(group, m.steelDark, 0.08, 0.5, 0.5, x, 2.46, -0.2, 0.02)
  box(group, m.steelDark, 0.8, 0.44, 0.06, 0, 2.5, -0.62, 0.02)

  for (const x of [-1.0, 1.0]) {
    for (const z of [-1.525, 1.525]) addWheel(group, corners, m, x, radius, z, radius, 0.42, 'offroad', z < 0)
  }
  return { group, corners, tracks: [], lampY: 1.04, lampZ: -2.46 }
}

type TrackedKit = {
  hull: LoftSection[]
  turret: LoftSection[]
  /** Half distance between the track centre lines. */
  trackX: number
  trackWidth: number
  trackLength: number
  armorX: number
  armorLength: number
  armorUnits: number
  turretBase: number
  barrelY: number
  noseZ: number
  tailZ: number
  glacisTilt: number
  /** Front-right powerpack with the troop compartment behind, as on the Lynx and the Bradley. */
  engineFront?: boolean
}

function trackedBase(m: Materials, kit: TrackedKit) {
  const group = new Group()
  const tracks: TrackRig[] = []
  skin(group, m.hullPaint, kit.hull, { ring: 24, camo: 1 })
  // Side skirts, glacis, vane and tow points.
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < kit.armorUnits; i++) {
      const z = -kit.armorLength / 2 + (i + 0.5) * (kit.armorLength / kit.armorUnits)
      box(group, m.paint, 0.16, 0.42, kit.armorLength / kit.armorUnits - 0.1, side * kit.armorX, 1.15, z, 0.04)
      box(group, m.paintDark, 0.05, 0.08, kit.armorLength / kit.armorUnits - 0.2, side * (kit.armorX + 0.1), 1.35, z, 0.01)
    }
    box(group, m.paintDark, 0.1, 0.36, kit.trackLength - 0.4, side * (kit.trackX + kit.trackWidth / 2 + 0.06), 0.82, 0.05, 0.04)
    sphere(group, m.light, 0.1, side * 0.86, 1.1, kit.noseZ - 0.05, new Vector3(1.2, 1, 0.5)).name = 'headlight'
    box(group, m.tail, 0.2, 0.18, 0.06, side * 0.86, 1.16, kit.tailZ + 0.02, 0.02)
  }
  const glacis = box(group, m.paint, 2.3, 0.5, 0.16, 0, 1.12, kit.noseZ + 0.2, 0.04)
  glacis.rotation.x = -kit.glacisTilt
  box(group, m.paintDark, 2.2, 0.09, 0.42, 0, 0.86, kit.noseZ + 0.05, 0.03)
  for (let i = 0; i < 4; i++) plate(group, m.steelDark, 1.3, 0.03, 0.04, 0, 1.0 + i * 0.06, kit.noseZ - 0.02)
  box(group, m.steelDark, 2.4, 0.18, 0.26, 0, 0.6, kit.noseZ - 0.12, 0.03)
  box(group, m.steelDark, 2.4, 0.16, 0.24, 0, 0.6, kit.tailZ - 0.06, 0.03)
  if (kit.engineFront) {
    // Powerpack deck at the front right with louvres and an exhaust grille; troop hatches aft.
    box(group, m.paintDark, 0.95, 0.06, 1.2, 0.58, kit.turretBase + 0.02, kit.noseZ + 1.55, 0.02)
    for (let i = 0; i < 6; i++) plate(group, m.steelDark, 0.8, 0.025, 0.05, 0.58, kit.turretBase + 0.07, kit.noseZ + 1.1 + i * 0.17)
    box(group, m.paintLight, 0.7, 0.06, 0.6, -0.55, kit.turretBase + 0.02, kit.tailZ - 1.1, 0.03)
    box(group, m.paintLight, 0.7, 0.06, 0.6, 0.55, kit.turretBase + 0.02, kit.tailZ - 1.1, 0.03)
  } else {
    // Rear deck: grille slats and stowage.
    box(group, m.paintDark, 1.8, 0.06, 1.1, 0, kit.turretBase + 0.04, kit.tailZ - 1.2, 0.02)
    for (let i = 0; i < 5; i++) plate(group, m.steelDark, 1.46, 0.025, 0.05, 0, kit.turretBase + 0.1, kit.tailZ - 1.55 + i * 0.16)
  }
  box(group, m.canvas, 0.46, 0.22, 0.62, -0.68, kit.turretBase + 0.12, kit.tailZ - 1.25, 0.04)
  box(group, m.canvas, 0.46, 0.22, 0.62, 0.68, kit.turretBase + 0.12, kit.tailZ - 1.25, 0.04)
  cylinder(group, m.steelDark, 0.09, 0.11, 0.46, kit.trackX - 0.1, 1.28, kit.tailZ - 0.55, 'z', 10)
  box(group, m.paintDark, 1.42, 0.42, 0.08, 0, 1.2, kit.tailZ + 0.02, 0.02)
  // Driver's periscopes.
  for (let i = 0; i < 3; i++) {
    box(group, m.glass, 0.22, 0.12, 0.06, -0.72 + i * 0.3, kit.turretBase, kit.noseZ + 1.6, 0.02)
    box(group, m.steelDark, 0.26, 0.04, 0.12, -0.72 + i * 0.3, kit.turretBase + 0.07, kit.noseZ + 1.6, 0.01)
  }
  for (const side of [-1, 1] as const) {
    tracks.push(trackRig(group, m, side, side * kit.trackX, kit.trackWidth, kit.trackLength, 6))
  }
  // Turret skin; the weapons themselves are added per model.
  skin(group, m.hullPaint, kit.turret, { ring: 18, camo: 1 })
  return { group, tracks }
}

function lynx(m: Materials): Built {
  const { group, tracks } = trackedBase(m, {
    hull: [
      { z: -3.7, yb: 0.64, yt: 0.86, wb: 1.0, wt: 0.94, n: 4 },
      { z: -3.18, yb: 0.55, yt: 1.38, wb: 1.18, wt: 1.04, n: 4.5 },
      { z: -2.45, yb: 0.5, yt: 1.62, wb: 1.34, wt: 1.2, n: 5 },
      { z: -1.7, yb: 0.5, yt: 1.66, wb: 1.4, wt: 1.26, n: 5 },
      { z: 2.65, yb: 0.5, yt: 1.66, wb: 1.4, wt: 1.26, n: 5 },
      { z: 3.5, yb: 0.55, yt: 1.44, wb: 1.2, wt: 1.04, n: 4.5 },
      { z: 3.72, yb: 0.62, yt: 0.96, wb: 1.0, wt: 0.94, n: 4 },
    ],
    turret: [
      { z: -1.42, yb: 1.64, yt: 2.18, wb: 0.88, wt: 0.62, n: 5 },
      { z: -1.02, yb: 1.64, yt: 2.68, wb: 1.0, wt: 0.76, n: 5 },
      { z: 0.78, yb: 1.64, yt: 2.68, wb: 1.0, wt: 0.76, n: 5 },
      { z: 1.18, yb: 1.64, yt: 2.28, wb: 0.92, wt: 0.64, n: 5 },
    ],
    trackX: 1.54,
    trackWidth: 0.48,
    trackLength: 6.7,
    armorX: 1.45,
    armorLength: 5.0,
    armorUnits: 4,
    turretBase: 1.64,
    barrelY: 2.28,
    noseZ: -3.7,
    tailZ: 3.72,
    glacisTilt: 0.38,
    engineFront: true,
  })
  // Flat modular side armour and wedge-shaped cheek panels around the Lance turret.
  for (const side of [-1, 1]) {
    box(group, m.paintLight, 0.1, 0.34, 1.28, side * 0.96, 2.16, -0.02, 0.035)
    for (let i = 0; i < 3; i++) {
      box(group, m.paintDark, 0.045, 0.055, 0.08, side * 1.025, 2.03 + (i % 2) * 0.2, -0.43 + i * 0.38, 0.01)
    }
  }
  box(group, m.paintDark, 1.32, 0.08, 2.1, 0, 1.66, -0.15, 0.02)
  // Compact optical sight and commander hatch on the turret roof.
  box(group, m.paint, 0.32, 0.28, 0.4, -0.62, 2.79, -0.78, 0.04)
  box(group, m.glass, 0.2, 0.12, 0.06, -0.62, 2.82, -1.02, 0.02)
  cylinder(group, m.paintDark, 0.34, 0.38, 0.16, 0.48, 2.77, 0.48, 'y', 12)
  box(group, m.paint, 0.38, 0.12, 0.46, 0.48, 2.88, 0.48, 0.035)
  box(group, m.paint, 0.32, 0.38, 0.9, -0.66, 2.1, -1.28, 0.04)
  box(group, m.paint, 0.32, 0.38, 0.9, 0.66, 2.1, -1.28, 0.04)
  // 30 mm cannon, coaxial machine gun and prominent muzzle brake.
  cylinder(group, m.steelDark, 0.075, 0.09, 3.05, 0, 2.31, -2.72, 'z', 14)
  cylinder(group, m.steelDark, 0.13, 0.13, 0.3, 0, 2.31, -4.28, 'z', 12)
  for (const z of [-4.34, -4.22]) box(group, m.trim, 0.2, 0.035, 0.035, 0, 2.31, z, 0.01)
  cylinder(group, m.steelDark, 0.038, 0.05, 1.18, 0.34, 2.24, -2.34, 'z', 10)
  box(group, m.paint, 0.24, 0.18, 0.26, 0.34, 2.24, -1.72, 0.03)
  // Remote weapon station and paired smoke-grenade launchers.
  box(group, m.paintDark, 0.48, 0.34, 0.62, 0.82, 2.78, 0.16, 0.05)
  for (const y of [2.68, 2.86]) cylinder(group, m.steelDark, 0.075, 0.075, 0.42, 0.82, y, -0.16, 'z', 10)
  box(group, m.glass, 0.16, 0.1, 0.05, 0.82, 2.83, -0.17, 0.02)
  box(group, m.steelDark, 0.24, 0.28, 0.24, -0.36, 2.78, 0.18, 0.03)
  box(group, m.glass, 0.16, 0.12, 0.05, -0.36, 2.8, 0.03, 0.02)
  box(group, m.paintLight, 0.76, 0.07, 0.72, 0.36, 2.75, 0.48, 0.03)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) cylinder(group, m.steelDark, 0.05, 0.06, 0.28, side * 0.9, 2.46, 0.58 + i * 0.16, 'z', 8)
  }
  cylinder(group, m.steelDark, 0.03, 0.03, 0.82, 0.66, 2.9, 0.82, 'y', 8)
  return { group, corners: [], tracks, lampY: 1.13, lampZ: -3.75 }
}

function bradley(m: Materials): Built {
  const { group, tracks } = trackedBase(m, {
    hull: [
      { z: -3.25, yb: 0.64, yt: 0.82, wb: 0.96, wt: 0.9, n: 4 },
      { z: -2.75, yb: 0.55, yt: 1.3, wb: 1.14, wt: 1.0, n: 4.5 },
      { z: -2.1, yb: 0.5, yt: 1.52, wb: 1.3, wt: 1.16, n: 5 },
      { z: -1.55, yb: 0.5, yt: 1.54, wb: 1.34, wt: 1.2, n: 5 },
      { z: 2.45, yb: 0.5, yt: 1.54, wb: 1.34, wt: 1.2, n: 5 },
      { z: 3.08, yb: 0.55, yt: 1.3, wb: 1.14, wt: 1.0, n: 4.5 },
      { z: 3.25, yb: 0.62, yt: 0.86, wb: 0.96, wt: 0.9, n: 4 },
    ],
    turret: [
      { z: -1.3, yb: 1.54, yt: 2.1, wb: 0.84, wt: 0.5, n: 3.4 },
      { z: -0.78, yb: 1.54, yt: 2.62, wb: 1.0, wt: 0.64, n: 3.4 },
      { z: 0.62, yb: 1.54, yt: 2.62, wb: 1.02, wt: 0.68, n: 3.4 },
      { z: 0.92, yb: 1.54, yt: 2.2, wb: 0.94, wt: 0.58, n: 3.4 },
    ],
    trackX: 1.55,
    trackWidth: 0.46,
    trackLength: 6.25,
    armorX: 1.4,
    armorLength: 4.6,
    armorUnits: 3,
    turretBase: 1.54,
    barrelY: 2.2,
    noseZ: -3.25,
    tailZ: 3.25,
    glacisTilt: 0.4,
    engineFront: true,
  })
  box(group, m.paintDark, 1.18, 0.08, 1.9, 0, 1.56, -0.16, 0.02)
  cylinder(group, m.steelDark, 0.07, 0.085, 2.85, 0, 2.2, -2.62, 'z', 14)
  cylinder(group, m.steelDark, 0.11, 0.11, 0.24, 0, 2.2, -3.98, 'z', 12)
  box(group, m.paint, 0.3, 0.28, 0.3, 0, 2.2, -1.2, 0.04)
  cylinder(group, m.steelDark, 0.036, 0.045, 0.95, 0.36, 2.14, -1.95, 'z', 10)
  box(group, m.glass, 0.34, 0.14, 0.05, -0.3, 2.2, -1.15, 0.02)
  // Twin TOW launcher box on the turret's left side, matching the imported
  // Bradley mesh: two 152 mm tube mouths side by side at y=3.059, z=-0.175.
  box(group, m.paintDark, 0.61, 0.41, 1.25, -1.13, 3.09, 0.45, 0.05)
  for (const x of [-1.291, -0.969]) cylinder(group, m.trim, 0.079, 0.079, 1.24, x, 3.059, 0.45, 'z', 14)
  box(group, m.paintLight, 0.7, 0.06, 0.62, 0.34, 2.65, 0.32, 0.03)
  box(group, m.steelDark, 0.22, 0.3, 0.22, -0.36, 2.78, 0.2, 0.03)
  box(group, m.glass, 0.14, 0.1, 0.05, -0.36, 2.8, 0.06, 0.02)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) cylinder(group, m.steelDark, 0.05, 0.06, 0.26, side * 0.86, 2.5, 0.42 + i * 0.15, 'z', 8)
  }
  cylinder(group, m.steelDark, 0.03, 0.03, 1.0, 0.6, 3.0, 0.78, 'y', 8)
  box(group, m.paintDark, 1.7, 0.62, 0.1, 0, 1.12, 3.27, 0.03)
  return { group, corners: [], tracks, lampY: 1.08, lampZ: -3.3 }
}

export function makeLandVehicle(model: LandVehicleModel) {
  const materials = makeMaterials(palette[model], model === 'f150' ? 'auto' : 'armor')
  const built =
    model === 'f150'
      ? pickup(materials)
      : model === 'humvee'
        ? humvee(materials)
        : model === 'lynx-kf41'
          ? lynx(materials)
          : bradley(materials)
  const group = built.group
  group.name = model
  const fallbackMeshes: Array<Mesh | InstancedMesh> = []
  group.traverse((node) => {
    if (node instanceof Mesh || node instanceof InstancedMesh) fallbackMeshes.push(node)
  })
  let importedWheelNodes: Object3D[] = []
  const turretPivots: Group[] = []
  const assetNames: Partial<Record<LandVehicleModel, string>> = {
    humvee: 'russian_gaz_tigr.glb',
    'lynx-kf41': 'kf41_lynx_prototype_armored_warfare.glb',
    'm2-bradley': 'm2_bradley_ifv.glb',
  }
  const assetName = assetNames[model]
  const modelReady = assetName && typeof document !== 'undefined'
    ? new GLTFLoader()
        .loadAsync(new URL(`models/vehicles/${assetName}`, document.baseURI).href)
        .then(({ scene: loaded }) => {
          if (group.userData.disposed) {
            disposeImportedScene(loaded)
            return
          }
          const targetLength = model === 'humvee' ? 5.2 : model === 'lynx-kf41' ? 7.4 : 6.5
          // Sketchfab GLBs contain their axis conversion, but these tracked models
          // face +Z while the simulation's vehicle nose is -Z. Turn only those around.
          loaded.scale.setScalar(0.01)
          if (model === 'lynx-kf41' || model === 'm2-bradley') {
            loaded.rotation.y = Math.PI
          }
          loaded.updateMatrixWorld(true)
          const bounds = new Box3().setFromObject(loaded)
          const size = bounds.getSize(new Vector3())
          const vehicleLength = Math.max(size.x, size.z)
          let renderableMeshes = 0
          loaded.traverse((node) => {
            if (node instanceof Mesh && node.geometry.getAttribute('position')?.count) renderableMeshes++
          })
          if (
            !renderableMeshes ||
            !Number.isFinite(vehicleLength) ||
            vehicleLength < 0.01 ||
            !Number.isFinite(size.y) ||
            size.y < 0.01
          ) {
            throw new Error(`Invalid GLB bounds or empty geometry: ${assetName}`)
          }
          loaded.scale.multiplyScalar(targetLength / vehicleLength)
          loaded.updateMatrixWorld(true)
          const scaledBounds = new Box3().setFromObject(loaded)
          const scaledCenter = scaledBounds.getCenter(new Vector3())
          loaded.position.x -= scaledCenter.x
          loaded.position.y -= scaledBounds.min.y
          loaded.position.z -= scaledCenter.z
          loaded.traverse((node) => {
            if (node instanceof Mesh) {
              node.castShadow = true
              node.receiveShadow = true
              const meshMaterials = Array.isArray(node.material) ? node.material : [node.material]
              for (const material of meshMaterials) {
                material.side = 2
                if ('transparent' in material && material.transparent) {
                  material.transparent = false
                  material.opacity = 1
                  material.depthWrite = true
                  material.needsUpdate = true
                }
              }
            }
          })
          // A real rotating turret: gather the GLB's turret parts under one vertical
          // pivot at the ring centre. The simulation owns the azimuth; update()
          // copies it here so bullets and barrel swing together through a full 360°.
          loaded.updateMatrixWorld(true)
          const addTurretPivot = (nodes: Object3D[], x: number, y: number, z: number) => {
            const pivot = new Group()
            pivot.name = 'land-vehicle-turret'
            pivot.position.copy(loaded.worldToLocal(new Vector3(x, y, z)))
            loaded.add(pivot)
            loaded.updateMatrixWorld(true)
            for (const node of nodes) pivot.attach(node)
            loaded.updateMatrixWorld(true)
            turretPivots.push(pivot)
          }
          if (model === 'humvee') {
            // The roof ring mount and its machine gun were merged into one skinned mesh.
            const gun = loaded.getObjectByName('Material2_9')
            if (gun) addTurretPivot([gun], 0, 2.05, -0.2)
          } else if (model === 'lynx-kf41') {
            // The exporter merged the Lynx into one mesh per material, so collect
            // the turret shell, autocannon, sight, antennas and smoke launchers.
            const skin = loaded.getObjectByName('Object_15')
            if (skin) {
              const ring = new Box3().setFromObject(skin).getCenter(new Vector3())
              const parts = ['Object_3', 'Object_9', 'Object_11', 'Object_14', 'Object_15', 'Object_16', 'Object_18']
                .map((name) => loaded.getObjectByName(name))
                .filter((node): node is Object3D => node !== undefined)
              addTurretPivot(parts, ring.x, ring.y, ring.z)
            }
          } else {
            // The Bradley keeps its turret in a dedicated `turret_lod` group whose
            // origin already sits on the turret ring.
            const turret = loaded.getObjectByName('turret_lod')
            if (turret) {
              const ring = turret.getWorldPosition(new Vector3())
              addTurretPivot([turret], ring.x, ring.y, ring.z)
            }
          }
          const externalModel = new Group()
          externalModel.name = `${model}-glb`
          externalModel.add(loaded)
          group.add(externalModel)
          importedWheelNodes = []
          loaded.traverse((node) => {
            if (/wheel|road.?wheel|roller|idler|sprocket/i.test(node.name)) importedWheelNodes.push(node)
          })
          // Keep procedural running gear when the imported asset has no separately
          // addressable wheel/track parts. Several supplied GLBs merge these into
          // one static mesh, so hiding the fallback would make the vehicle slide.
          const keepFallbackRunningGear = importedWheelNodes.length === 0
          for (const node of fallbackMeshes) {
            let ancestor: Object3D | null = node
            let runningGear = false
            while (ancestor && ancestor !== group) {
              if (ancestor.name === 'procedural-wheel-spin' || ancestor.name === 'procedural-track-belt') {
                runningGear = true
                break
              }
              ancestor = ancestor.parent
            }
            node.visible = keepFallbackRunningGear && runningGear
          }
        })
        .catch((error: unknown) => {
          console.error(`Unable to load land vehicle model: ${assetName}`, error)
        })
    : Promise.resolve()

  // Headlamps: a spot beam reaching into the gloom, dark unless the weather needs it.
  const lamp = new SpotLight(0xfff0cf, 0, 85, 0.5, 0.6, 1.1)
  lamp.position.set(0, built.lampY, built.lampZ)
  lamp.target.position.set(0, built.lampY - 1.6, built.lampZ - 40)
  lamp.castShadow = false
  group.add(lamp, lamp.target)

  const dummy = new Object3D()
  const point: TrackPoint = { z: 0, y: 0, angle: 0 }
  const updateTrack = (rig: TrackRig, distance: number, front: number, rear: number) => {
    const step = rig.path.total / rig.count
    for (let i = 0; i < rig.count; i++) {
      rig.path.at(distance + i * step, point)
      dummy.position.set(0, point.y, point.z)
      dummy.rotation.set(-point.angle, 0, 0)
      dummy.updateMatrix()
      rig.mesh.setMatrixAt(i, dummy.matrix)
    }
    rig.mesh.instanceMatrix.needsUpdate = true
    const length = rig.half * 2
    for (const w of rig.wheels) {
      w.spin.rotation.x = -distance / w.radius
      if (Math.abs(w.z) < 90) {
        const t = Math.max(0, Math.min(1, (w.z + rig.half) / length))
        w.mount.position.y = w.base + 0.25 * (front * (1 - t) + rear * t)
      }
    }
  }

  return {
    group,
    modelReady,
    /** Switches the headlamps on with 0..1 strength; weather and dusk call this. */
    setHeadlights(strength: number) {
      lamp.intensity = 260 * Math.max(0, Math.min(1, strength))
    },
    update(vehicle: LandVehicle, _target?: { x: number; z: number } | null) {
      group.position.copy(vehicle.position)
      group.quaternion.copy(vehicle.attitude)
      // Three's positive Y rotation turns -Z toward -X (left), while the
      // simulation's positive turret yaw turns starboard.
      for (const pivot of turretPivots) pivot.rotation.y = -vehicle.turretYaw
      for (const corner of built.corners) {
        corner.mount.position.y = corner.base + vehicle.wheelUp[corner.index]
        if (corner.steer) corner.mount.rotation.y = -vehicle.steer
        corner.spin.rotation.x = -vehicle.odometer / corner.radius
      }
      if (importedWheelNodes.length) {
        const rotation = -vehicle.odometer / 0.42
        for (const node of importedWheelNodes) node.rotation.x = rotation
      }
      for (const rig of built.tracks) {
        const left = rig.side < 0
        updateTrack(
          rig,
          left ? vehicle.odometerLeft : vehicle.odometerRight,
          vehicle.wheelUp[left ? 0 : 1],
          vehicle.wheelUp[left ? 2 : 3],
        )
      }
    },
  }
}
