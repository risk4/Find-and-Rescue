import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js'
import type { LandVehicle, LandVehicleModel } from '../simulation/land-vehicle.ts'
import { groundHeight } from '../simulation/terrain.ts'

const TAU = Math.PI * 2

const palette: Record<LandVehicleModel, number> = {
  f150: 0xb9c2c4,
  humvee: 0x586349,
  bmp3: 0x536146,
  'lynx-kf41': 0x5b6747,
  'm2-bradley': 0x4f5b3e,
}

type Materials = ReturnType<typeof makeMaterials>

function makeMaterials(paintColor: number, finish: 'auto' | 'armor') {
  const base = new Color(paintColor)
  const rough = finish === 'auto' ? 0.3 : 0.72
  const metal = finish === 'auto' ? 0.42 : 0.2
  const paint = new MeshStandardMaterial({ color: base, roughness: rough, metalness: metal })
  const paintLight = new MeshStandardMaterial({
    color: base.clone().lerp(new Color(0xffffff), finish === 'auto' ? 0.2 : 0.13),
    roughness: rough + 0.05,
    metalness: metal * 0.9,
  })
  const paintDark = new MeshStandardMaterial({
    color: base.clone().multiplyScalar(finish === 'auto' ? 0.6 : 0.74),
    roughness: rough + 0.08,
    metalness: metal * 0.8,
  })
  const armor = new MeshStandardMaterial({
    color: base,
    roughness: rough + 0.06,
    metalness: metal * 0.9,
    flatShading: true,
  })
  const trim = new MeshStandardMaterial({ color: 0x171b1d, roughness: 0.82, metalness: 0.16 })
  const rubber = new MeshStandardMaterial({ color: 0x101213, roughness: 0.96, metalness: 0.02 })
  const tread = new MeshStandardMaterial({ color: 0x1a1d1e, roughness: 0.94, metalness: 0.04 })
  const steel = new MeshStandardMaterial({ color: 0x8b9294, roughness: 0.34, metalness: 0.86 })
  const steelDark = new MeshStandardMaterial({ color: 0x3a4143, roughness: 0.5, metalness: 0.72 })
  const glass = new MeshStandardMaterial({ color: 0x152b38, roughness: 0.07, metalness: 0.74 })
  const interior = new MeshStandardMaterial({ color: 0x101415, roughness: 0.94 })
  const light = new MeshStandardMaterial({
    color: 0xffe3a8,
    emissive: 0x6b3f10,
    emissiveIntensity: 1.2,
    roughness: 0.2,
  })
  const tail = new MeshStandardMaterial({
    color: 0x8f1714,
    emissive: 0x3d0504,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  })
  const canvas = new MeshStandardMaterial({ color: 0x3e4438, roughness: 0.92, metalness: 0.02 })
  return {
    paint,
    paintLight,
    paintDark,
    armor,
    trim,
    rubber,
    tread,
    steel,
    steelDark,
    glass,
    interior,
    light,
    tail,
    canvas,
  }
}

function box(
  parent: Group,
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
  parent: Group,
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
  parent: Group,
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
  parent: Group,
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

function roundedRect(halfX: number, halfY: number, radius: number) {
  const r = Math.min(radius, halfX, halfY)
  const shape = new Shape()
  shape.moveTo(-halfX + r, -halfY)
  shape.lineTo(halfX - r, -halfY)
  shape.quadraticCurveTo(halfX, -halfY, halfX, -halfY + r)
  shape.lineTo(halfX, halfY - r)
  shape.quadraticCurveTo(halfX, halfY, halfX - r, halfY)
  shape.lineTo(-halfX + r, halfY)
  shape.quadraticCurveTo(-halfX, halfY, -halfX, halfY - r)
  shape.lineTo(-halfX, -halfY + r)
  shape.quadraticCurveTo(-halfX, -halfY, -halfX + r, -halfY)
  shape.closePath()
  return shape
}

function profile(parent: Group, points: Array<[number, number]>, width: number, material: MeshStandardMaterial) {
  const shape = new Shape()
  points.forEach(([z, y], index) => {
    if (index === 0) shape.moveTo(z, y)
    else shape.lineTo(z, y)
  })
  shape.closePath()
  const geometry = new ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.035,
    bevelSegments: 1,
    curveSegments: 6,
  })
  geometry.translate(0, 0, -width / 2)
  geometry.rotateY(Math.PI / 2)
  const mesh = new Mesh(geometry, material)
  parent.add(mesh)
  return mesh
}

function hull(
  parent: Group,
  points: Array<[number, number, number]>,
  material: MeshStandardMaterial,
) {
  const geometry = new ConvexGeometry(points.map(([x, y, z]) => new Vector3(x, y, z)))
  const mesh = new Mesh(geometry, material)
  parent.add(mesh)
  return mesh
}

function trackBand(material: MeshStandardMaterial, width: number, length: number, height: number, radius: number) {
  const outer = roundedRect(length / 2, height / 2, radius)
  const hole = roundedRect(length / 2 - 0.16, height / 2 - 0.16, Math.max(0.08, radius - 0.12))
  const path = new Path()
  path.curves = hole.curves
  outer.holes.push(path)
  const geometry = new ExtrudeGeometry(outer, {
    depth: width,
    bevelEnabled: false,
    curveSegments: 7,
  })
  geometry.translate(0, 0, -width / 2)
  geometry.rotateY(Math.PI / 2)
  return new Mesh(geometry, material)
}

type Wheel = { group: Group; radius: number }

function wheel(materials: Materials, radius: number, width: number, style: 'alloy' | 'steel' | 'offroad'): Wheel {
  const group = new Group()
  const tire = cylinder(group, materials.rubber, radius - 0.035, radius - 0.035, width, 0, 0, 0, 'x', 22)
  tire.name = 'tire'
  const shoulder = new Mesh(
    new TorusGeometry(radius * 0.74, width * 0.28, 7, 22),
    materials.rubber,
  )
  shoulder.rotation.y = Math.PI / 2
  group.add(shoulder)
  const rimRadius = style === 'offroad' ? radius * 0.52 : radius * 0.58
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
  }
  const cleats = style === 'offroad' ? 16 : 12
  for (let i = 0; i < cleats; i++) {
    const angle = (i / cleats) * TAU
    const cleat = new Mesh(new BoxGeometry(width * 0.84, 0.05, style === 'offroad' ? 0.16 : 0.1), materials.tread)
    cleat.position.set(0, Math.cos(angle) * (radius - 0.028), Math.sin(angle) * (radius - 0.028))
    cleat.rotation.x = angle
    group.add(cleat)
  }
  group.userData.radius = radius
  return { group, radius }
}

type Track = { group: Group; wheels: Group[]; radius: number }

function track(materials: Materials, width: number, length: number, height: number, wheels: number): Track {
  const group = new Group()
  const band = trackBand(materials.tread, width, length, height, height * 0.42)
  group.add(band)
  const wheelGroups: Group[] = []
  const wheelRadius = height * 0.33
  const bottom = -height / 2 + 0.16
  const wheelSpan = length / 2 - height * 0.86
  const spacing = (wheelSpan * 2) / (wheels - 1)
  for (let i = 0; i < wheels; i++) {
    const w = wheel(materials, wheelRadius, width * 0.62, 'steel')
    w.group.position.set(0, bottom + wheelRadius, -wheelSpan + i * spacing)
    w.group.name = 'road-wheel'
    group.add(w.group)
    wheelGroups.push(w.group)
  }
  const idler = wheel(materials, height * 0.3, width * 0.52, 'steel')
  idler.group.position.set(0, bottom + height * 0.3, -length / 2 + height * 0.25)
  group.add(idler.group)
  wheelGroups.push(idler.group)
  const sprocket = wheel(materials, height * 0.3, width * 0.52, 'steel')
  sprocket.group.position.set(0, bottom + height * 0.3, length / 2 - height * 0.25)
  group.add(sprocket.group)
  wheelGroups.push(sprocket.group)
  group.userData.radius = wheelRadius
  return { group, wheels: wheelGroups, radius: wheelRadius }
}

function headlights(parent: Group, materials: Materials, width: number, y: number, z: number, radius = 0.1) {
  for (const x of [-width / 2, width / 2]) {
    const lamp = sphere(parent, materials.light, radius, x, y, z, new Vector3(1.25, 1, 0.55))
    lamp.name = 'headlight'
  }
}

type Spinner = { group: Group; radius: number }

function pickup(materials: Materials) {
  const group = new Group()
  const wheels: Spinner[] = []
  // Chassis and rocker panels keep the tall pickup from reading as a slab.
  plate(group, materials.trim, 0.16, 0.16, 4.7, -0.62, 0.55, 0)
  plate(group, materials.trim, 0.16, 0.16, 4.7, 0.62, 0.55, 0)
  box(group, materials.paintDark, 1.9, 0.24, 4.5, 0, 0.7, 0, 0.05)
  box(group, materials.paint, 1.98, 0.28, 0.34, 0, 0.62, -2.62, 0.06)
  box(group, materials.steelDark, 1.72, 0.18, 0.2, 0, 0.57, -2.78, 0.04)
  box(group, materials.paint, 1.96, 0.25, 0.28, 0, 0.64, 2.72, 0.05)
  box(group, materials.steelDark, 1.45, 0.13, 0.18, 0, 0.57, 2.86, 0.03)

  // Hood, fenders and the wide pickup bed.
  box(group, materials.paint, 1.9, 0.2, 1.42, 0, 1.13, -1.7, 0.13)
  box(group, materials.paintLight, 1.68, 0.08, 1.05, 0, 1.26, -1.84, 0.09)
  for (const x of [-0.88, 0.88]) {
    box(group, materials.paint, 0.24, 0.38, 1.22, x, 0.98, -1.62, 0.08)
    box(group, materials.paint, 0.16, 0.24, 1.65, x, 0.93, 0.62, 0.05)
  }
  box(group, materials.paint, 1.92, 0.44, 1.9, 0, 1.18, 0.24, 0.1)
  box(group, materials.paint, 1.8, 0.56, 1.38, 0, 1.72, 0.18, 0.16)
  box(group, materials.paintLight, 1.58, 0.08, 1.18, 0, 2.03, 0.22, 0.06)

  // Raked windshield, backlight and dark side glass.
  const windshield = box(group, materials.glass, 1.58, 0.62, 0.07, 0, 1.69, -0.55, 0.03)
  windshield.rotation.x = 0.3
  const rearGlass = box(group, materials.glass, 1.5, 0.52, 0.06, 0, 1.7, 0.88, 0.03)
  rearGlass.rotation.x = -0.22
  for (const x of [-0.91, 0.91]) {
    box(group, materials.glass, 0.035, 0.44, 0.56, x, 1.73, -0.15, 0.01)
    box(group, materials.glass, 0.035, 0.42, 0.5, x, 1.73, 0.54, 0.01)
    box(group, materials.trim, 0.055, 0.7, 0.06, x, 1.66, 0.2, 0)
    box(group, materials.trim, 0.055, 0.7, 0.06, x, 1.66, -0.53, 0)
  }
  box(group, materials.trim, 1.7, 0.06, 0.08, 0, 1.38, -0.55, 0.02)

  // Bed walls, floor and tailgate.
  box(group, materials.paint, 0.14, 0.58, 1.9, -0.9, 1.3, 1.86, 0.05)
  box(group, materials.paint, 0.14, 0.58, 1.9, 0.9, 1.3, 1.86, 0.05)
  box(group, materials.paint, 1.94, 0.46, 0.16, 0, 1.28, 2.7, 0.05)
  box(group, materials.interior, 1.64, 0.08, 1.72, 0, 1.03, 1.86, 0.02)
  box(group, materials.paintDark, 0.1, 0.5, 0.06, -0.9, 1.32, 2.72, 0.02)
  box(group, materials.paintDark, 0.1, 0.5, 0.06, 0.9, 1.32, 2.72, 0.02)
  // Grille, bumpers, lamps and mirrors.
  box(group, materials.trim, 1.42, 0.34, 0.08, 0, 1.02, -2.5, 0.02)
  for (let i = 0; i < 4; i++) plate(group, materials.steel, 1.28, 0.035, 0.035, 0, 0.9 + i * 0.08, -2.55)
  box(group, materials.steelDark, 1.95, 0.12, 0.16, 0, 0.48, -2.75, 0.02)
  headlights(group, materials, 1.22, 1.03, -2.51, 0.105)
  for (const x of [-0.74, 0.74]) {
    const tail = box(group, materials.tail, 0.28, 0.22, 0.07, x, 1.16, 2.8, 0.02)
    tail.name = 'taillight'
  }
  box(group, materials.steel, 0.42, 0.16, 0.03, 0, 0.64, -2.88, 0)
  for (const side of [-1, 1]) {
    box(group, materials.trim, 0.16, 0.1, 0.08, side * 1.02, 1.55, -0.52, 0.02)
    box(group, materials.steel, 0.04, 0.04, 0.25, side * 1.11, 1.55, -0.46, 0)
    box(group, materials.glass, 0.08, 0.16, 0.14, side * 1.08, 1.57, -0.42, 0.02)
    box(group, materials.paintDark, 0.12, 0.12, 0.09, side * 0.9, 1.39, -0.18, 0.01)
    box(group, materials.steelDark, 0.16, 0.05, 1.6, side * 1.01, 0.5, 0.24, 0.02)
  }
  box(group, materials.steelDark, 0.1, 0.1, 0.32, 0.88, 0.44, 2.86, 0.02)
  for (let i = 0; i < 3; i++) {
    box(group, materials.light, 0.18, 0.05, 0.1, -0.3 + i * 0.3, 2.06, 0.3, 0.01)
  }

  // Four planted wheels with visible arches.
  for (const x of [-0.98, 0.98]) {
    for (const z of [-1.78, 1.78]) {
      const w = wheel(materials, 0.5, 0.34, 'alloy')
      w.group.position.set(x, 0.5, z)
      group.add(w.group)
      wheels.push({ group: w.group, radius: w.radius })
      const arch = new Mesh(new TorusGeometry(0.59, 0.075, 6, 16, Math.PI), materials.paintDark)
      arch.rotation.y = Math.PI / 2
      arch.position.set(Math.sign(x) * 1.17, 0.55, z)
      group.add(arch)
    }
  }
  return { group, wheels }
}

function humvee(materials: Materials) {
  const group = new Group()
  const wheels: Spinner[] = []
  // Armoured lower tub and the tall, slab-sided troop cabin.
  hull(
    group,
    [
      [-1.08, 0.55, -2.15], [1.08, 0.55, -2.15],
      [-1.08, 1.25, -2.15], [1.08, 1.25, -2.15],
      [-1.1, 1.42, 2.25], [1.1, 1.42, 2.25],
      [-1.02, 0.55, 2.25], [1.02, 0.55, 2.25],
    ],
    materials.armor,
  )
  box(group, materials.paint, 1.86, 0.32, 1.24, 0, 1.46, -1.55, 0.08)
  box(group, materials.paintLight, 1.7, 0.06, 0.96, 0, 1.64, -1.65, 0.05)
  box(group, materials.paint, 1.92, 0.62, 2.25, 0, 1.62, 0.36, 0.08)
  box(group, materials.paint, 1.98, 0.12, 2.58, 0, 2.03, 0.32, 0.05)
  box(group, materials.paintDark, 1.82, 0.24, 0.22, 0, 1.3, 2.45, 0.04)
  for (const x of [-0.98, 0.98]) {
    box(group, materials.trim, 0.07, 0.64, 0.06, x, 1.61, -0.62, 0.01)
    box(group, materials.trim, 0.07, 0.64, 0.06, x, 1.61, 0.44, 0.01)
    box(group, materials.trim, 0.07, 0.64, 0.06, x, 1.61, 1.38, 0.01)
    box(group, materials.glass, 0.035, 0.34, 0.74, x, 1.77, -0.08, 0.01)
    box(group, materials.glass, 0.035, 0.34, 0.74, x, 1.77, 0.92, 0.01)
    box(group, materials.steelDark, 0.06, 0.06, 0.24, x * 1.04, 1.55, 0.25, 0.01)
    box(group, materials.trim, 0.2, 0.08, 1.6, x * 1.06, 0.61, 0.22, 0.03)
    box(group, materials.paintDark, 0.14, 0.16, 2.2, x * 1.11, 1.2, 0.32, 0.03)
  }

  // Near-vertical split windshield with heavy frame.
  const windshield = box(group, materials.glass, 1.56, 0.54, 0.055, 0, 1.76, -0.96, 0.02)
  windshield.rotation.x = 0.12
  box(group, materials.trim, 1.72, 0.06, 0.08, 0, 2.02, -1.02, 0.02)
  box(group, materials.trim, 1.72, 0.06, 0.08, 0, 1.51, -1.02, 0.02)
  for (const x of [-0.82, 0, 0.82]) box(group, materials.trim, 0.06, 0.56, 0.08, x, 1.76, -1.0, 0.02)
  const rear = box(group, materials.glass, 1.4, 0.42, 0.055, 0, 1.76, 1.52, 0.02)
  rear.rotation.x = -0.1

  // Grille, bumper, brush guard and lights.
  box(group, materials.trim, 1.48, 0.46, 0.1, 0, 1.14, -2.22, 0.02)
  for (let i = 0; i < 5; i++) plate(group, materials.steelDark, 1.26, 0.035, 0.04, 0, 0.98 + i * 0.07, -2.27)
  box(group, materials.steelDark, 2.08, 0.18, 0.22, 0, 0.66, -2.36, 0.04)
  box(group, materials.steelDark, 2.04, 0.16, 0.2, 0, 0.66, 2.45, 0.03)
  for (const x of [-0.76, 0.76]) {
    box(group, materials.trim, 0.42, 0.34, 0.1, x, 1.04, -2.28, 0.02)
    sphere(group, materials.light, 0.115, x, 1.04, -2.34, new Vector3(1.25, 1, 0.55))
    box(group, materials.tail, 0.22, 0.2, 0.06, x, 1.24, 2.47, 0.02)
  }
  for (const x of [-0.78, -0.26, 0.26, 0.78]) {
    const bar = box(group, materials.steelDark, 0.07, 0.72, 0.07, x, 1.05, -2.48, 0.01)
    bar.rotation.x = -0.12
  }
  box(group, materials.steelDark, 1.75, 0.07, 0.08, 0, 1.4, -2.44, 0.01)
  for (const x of [-0.8, 0.8]) {
    box(group, materials.trim, 0.18, 0.1, 0.1, x, 1.62, -0.98, 0.02)
    box(group, materials.steel, 0.035, 0.035, 0.28, x * 1.13, 1.62, -0.9, 0.01)
    box(group, materials.glass, 0.07, 0.16, 0.14, x * 1.11, 1.64, -0.86, 0.02)
  }
  for (const x of [-0.72, 0.72]) {
    const arch = new Mesh(new TorusGeometry(0.67, 0.085, 6, 18, Math.PI), materials.paintDark)
    arch.rotation.y = Math.PI / 2
    arch.position.set(Math.sign(x) * 1.24, 0.6, -1.55)
    group.add(arch)
    const rearArch = arch.clone()
    rearArch.position.z = 1.5
    group.add(rearArch)
  }

  // Roof rack, hatch, antenna and spare wheel.
  box(group, materials.trim, 1.82, 0.06, 2.2, 0, 2.12, 0.32, 0.02)
  for (const x of [-0.8, 0.8]) box(group, materials.steelDark, 0.06, 0.1, 2.05, x, 2.17, 0.3, 0.01)
  cylinder(group, materials.steelDark, 0.035, 0.035, 1.2, -0.72, 2.62, 0.92, 'y', 8)
  box(group, materials.steelDark, 0.06, 0.08, 0.06, -0.72, 3.2, 0.92, 0)
  const spare = wheel(materials, 0.5, 0.28, 'offroad')
  spare.group.rotation.y = Math.PI / 2
  spare.group.position.set(0.18, 1.2, 2.55)
  group.add(spare.group)

  // Ring-mounted M2HB.
  cylinder(group, materials.steelDark, 0.5, 0.56, 0.12, 0, 2.12, -0.34, 'y', 20)
  cylinder(group, materials.steelDark, 0.12, 0.14, 0.32, 0, 2.28, -0.34, 'y', 12)
  box(group, materials.trim, 0.26, 0.24, 0.56, 0, 2.45, -0.42, 0.04)
  box(group, materials.trim, 0.12, 0.12, 0.45, 0, 2.5, -0.83, 0.03)
  cylinder(group, materials.steelDark, 0.038, 0.046, 2.3, 0, 2.5, -1.95, 'z', 12)
  cylinder(group, materials.steelDark, 0.07, 0.07, 0.24, 0, 2.5, -3.0, 'z', 10)
  for (const x of [-0.36, 0.36]) {
    box(group, materials.steelDark, 0.08, 0.5, 0.5, x, 2.46, -0.42, 0.02)
  }

  for (const x of [-1.0, 1.0]) {
    for (const z of [-1.55, 1.5]) {
      const w = wheel(materials, 0.55, 0.4, 'offroad')
      w.group.position.set(x, 0.55, z)
      group.add(w.group)
      wheels.push({ group: w.group, radius: w.radius })
    }
  }
  return { group, wheels }
}

function bmp3(materials: Materials) {
  const group = new Group()
  const wheels: Spinner[] = []
  profile(
    group,
    [
      [-3.35, 0.5], [-2.7, 0.82], [-2.15, 1.28], [-1.75, 1.48],
      [2.7, 1.52], [3.3, 1.28], [3.42, 0.82], [2.95, 0.5],
    ],
    2.5,
    materials.armor,
  )
  for (const x of [-1.31, 1.31]) {
    box(group, materials.paintDark, 0.09, 0.46, 5.55, Math.sign(x) * 1.6, 0.95, 0.05, 0.04)
    box(group, materials.paint, 0.1, 0.18, 1.6, x, 1.32, -1.6, 0.03)
  }
  // Sloped glacis, trim vane and front wave deflector.
  const glacis = box(group, materials.paint, 2.3, 0.5, 0.16, 0, 1.12, -3.16, 0.04)
  glacis.rotation.x = -0.42
  box(group, materials.paintDark, 2.15, 0.09, 0.42, 0, 0.86, -3.3, 0.03)
  for (let i = 0; i < 5; i++) {
    const y = 1.02 + i * 0.06
    plate(group, materials.steelDark, 1.3, 0.03, 0.04, 0, y, -3.16 - 0.447 * (y - 1.12) - 0.09)
  }
  box(group, materials.steelDark, 2.34, 0.18, 0.26, 0, 0.58, -3.45, 0.03)
  box(group, materials.steelDark, 2.34, 0.16, 0.24, 0, 0.58, 3.4, 0.03)
  for (const x of [-0.82, 0.82]) {
    sphere(group, materials.light, 0.1, x, 1.08, -3.2, new Vector3(1.2, 1, 0.5))
    box(group, materials.tail, 0.2, 0.18, 0.06, x, 1.12, 3.42, 0.02)
  }
  // Driver's periscopes and front hatches.
  for (let i = 0; i < 3; i++) {
    box(group, materials.glass, 0.22, 0.12, 0.06, -0.72 + i * 0.3, 1.5, -1.76, 0.02)
    box(group, materials.steelDark, 0.26, 0.04, 0.12, -0.72 + i * 0.3, 1.57, -1.76, 0.01)
  }
  box(group, materials.paintLight, 0.86, 0.06, 0.54, -0.58, 1.5, -1.42, 0.04)
  box(group, materials.paintLight, 0.86, 0.06, 0.54, 0.58, 1.5, -1.42, 0.04)

  // Low, angular BMP-3 turret with the 100 mm and 30 mm barrels.
  hull(
    group,
    [
      [-0.92, 1.5, -1.22], [0.92, 1.5, -1.22], [-0.92, 1.5, 0.92], [0.92, 1.5, 0.92],
      [-0.7, 2.02, -0.92], [0.7, 2.02, -0.92], [-0.7, 2.02, 0.68], [0.7, 2.02, 0.68],
    ],
    materials.armor,
  )
  box(group, materials.paintDark, 1.16, 0.08, 1.72, 0, 1.52, -0.16, 0.02)
  box(group, materials.paint, 0.46, 0.3, 0.44, 0, 2.05, -1.12, 0.05)
  cylinder(group, materials.steelDark, 0.14, 0.16, 2.6, 0, 2.05, -2.4, 'z', 14)
  cylinder(group, materials.steelDark, 0.075, 0.075, 0.48, 0, 2.05, -3.92, 'z', 12)
  cylinder(group, materials.steelDark, 0.045, 0.055, 1.7, 0.34, 2.12, -2.6, 'z', 10)
  box(group, materials.paint, 0.24, 0.2, 0.28, 0.34, 2.12, -1.6, 0.03)
  box(group, materials.trim, 0.3, 0.26, 0.35, 0, 2.12, 0.05, 0.04)
  box(group, materials.glass, 0.38, 0.16, 0.06, -0.28, 2.08, -1.0, 0.02)
  box(group, materials.glass, 0.18, 0.12, 0.05, 0.4, 2.08, -0.92, 0.02)
  for (const x of [-0.82, 0.82]) {
    for (let i = 0; i < 3; i++) {
      cylinder(group, materials.steelDark, 0.055, 0.055, 0.3, x, 1.82 + i * 0.02, 0.38 + i * 0.16, 'z', 8)
    }
  }
  box(group, materials.paintLight, 0.6, 0.07, 0.58, -0.28, 2.06, 0.42, 0.03)

  // Engine deck, exhaust, stowage and rear doors.
  box(group, materials.paintDark, 1.8, 0.06, 1.1, 0, 1.55, 2.2, 0.02)
  for (let i = 0; i < 5; i++) plate(group, materials.steelDark, 1.46, 0.025, 0.05, 0, 1.6, 1.82 + i * 0.16)
  cylinder(group, materials.steelDark, 0.09, 0.11, 0.46, 1.33, 1.28, 2.8, 'z', 10)
  box(group, materials.canvas, 0.46, 0.22, 0.62, -0.68, 1.65, 2.12, 0.04)
  box(group, materials.canvas, 0.46, 0.22, 0.62, 0.68, 1.65, 2.12, 0.04)
  box(group, materials.paintDark, 1.42, 0.42, 0.08, 0, 1.2, 3.44, 0.02)
  box(group, materials.steelDark, 0.04, 0.06, 0.16, 0, 1.28, 3.49, 0.01)

  for (const x of [-1.35, 1.35]) {
    const t = track(materials, 0.42, 6.3, 0.95, 6)
    t.group.position.set(x, 0.48, 0.02)
    group.add(t.group)
    for (const w of t.wheels) wheels.push({ group: w, radius: t.radius })
  }
  return { group, wheels }
}

function lynx(materials: Materials) {
  const group = new Group()
  const wheels: Spinner[] = []
  profile(
    group,
    [
      [-3.7, 0.5], [-3.18, 0.86], [-2.45, 1.4], [-1.7, 1.62],
      [2.65, 1.62], [3.5, 1.42], [3.72, 0.9], [3.05, 0.5],
    ],
    2.86,
    materials.armor,
  )
  // Modular side armour and the sharply wedged front glacis.
  for (const x of [-1.45, 1.45]) {
    for (let i = 0; i < 4; i++) {
      box(group, materials.paint, 0.16, 0.42, 1.22, x, 1.18, -2.15 + i * 1.25, 0.04)
      box(group, materials.paintDark, 0.05, 0.08, 1.1, x * 1.09, 1.38, -2.15 + i * 1.25, 0.01)
    }
    box(group, materials.paintDark, 0.1, 0.38, 6.25, Math.sign(x) * 1.82, 0.85, 0.1, 0.04)
  }
  const glacis = box(group, materials.paint, 2.62, 0.58, 0.16, 0, 1.12, -3.48, 0.04)
  glacis.rotation.x = -0.38
  box(group, materials.paintDark, 2.5, 0.1, 0.52, 0, 0.79, -3.55, 0.03)
  for (let i = 0; i < 4; i++) {
    const y = 1.0 + i * 0.07
    plate(group, materials.steelDark, 1.3, 0.035, 0.05, 0, y, -3.48 - 0.4 * (y - 1.12) - 0.11)
  }
  box(group, materials.steelDark, 2.6, 0.18, 0.28, 0, 0.59, -3.78, 0.03)
  box(group, materials.steelDark, 2.6, 0.16, 0.25, 0, 0.59, 3.72, 0.03)
  for (const x of [-0.94, 0.94]) {
    sphere(group, materials.light, 0.1, x, 1.13, -3.55, new Vector3(1.2, 1, 0.5))
    box(group, materials.tail, 0.2, 0.18, 0.06, x, 1.22, 3.72, 0.02)
  }
  box(group, materials.glass, 0.48, 0.16, 0.06, -0.44, 1.54, -2.55, 0.02)
  box(group, materials.glass, 0.22, 0.12, 0.05, 0.42, 1.54, -2.55, 0.02)
  box(group, materials.steelDark, 0.06, 0.3, 0.12, 0, 1.25, -3.7, 0.01)

  // Large unmanned turret with angular cheeks and a long MK30-2 barrel.
  hull(
    group,
    [
      [-1.05, 1.62, -1.5], [1.05, 1.62, -1.5], [-1.05, 1.62, 1.12], [1.05, 1.62, 1.12],
      [-0.72, 2.58, -0.92], [0.72, 2.58, -0.92], [-0.72, 2.58, 0.78], [0.72, 2.58, 0.78],
    ],
    materials.armor,
  )
  box(group, materials.paintDark, 1.32, 0.08, 2.1, 0, 1.64, -0.15, 0.02)
  box(group, materials.paint, 0.32, 0.38, 0.9, -0.66, 2.1, -1.28, 0.04)
  box(group, materials.paint, 0.32, 0.38, 0.9, 0.66, 2.1, -1.28, 0.04)
  cylinder(group, materials.steelDark, 0.075, 0.09, 3.0, 0, 2.28, -2.75, 'z', 14)
  cylinder(group, materials.steelDark, 0.12, 0.12, 0.32, 0, 2.28, -4.18, 'z', 12)
  cylinder(group, materials.steelDark, 0.038, 0.05, 1.2, 0.34, 2.22, -2.35, 'z', 10)
  box(group, materials.paint, 0.24, 0.18, 0.26, 0.34, 2.22, -1.72, 0.03)
  // Spike launcher on the right cheek.
  box(group, materials.paintDark, 0.48, 0.42, 0.76, 0.86, 2.18, -0.26, 0.05)
  for (const y of [2.08, 2.3]) {
    cylinder(group, materials.trim, 0.09, 0.09, 0.46, 0.86, y, -0.7, 'z', 12)
  }
  // Panoramic sight, hatch and smoke dischargers.
  box(group, materials.steelDark, 0.24, 0.32, 0.24, -0.36, 2.75, 0.18, 0.03)
  box(group, materials.glass, 0.16, 0.12, 0.05, -0.36, 2.78, 0.03, 0.02)
  box(group, materials.paintLight, 0.76, 0.07, 0.72, 0.36, 2.62, 0.48, 0.03)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      cylinder(group, materials.steelDark, 0.05, 0.06, 0.28, side * 0.9, 2.42, 0.58 + i * 0.16, 'z', 8)
    }
  }
  cylinder(group, materials.steelDark, 0.03, 0.03, 1.1, 0.66, 2.9, 0.82, 'y', 8)

  // Rear powerpack, stowage baskets and troop roof hatches.
  box(group, materials.paintDark, 2.1, 0.06, 1.2, 0, 1.66, 2.45, 0.02)
  for (let i = 0; i < 5; i++) plate(group, materials.steelDark, 1.72, 0.025, 0.06, 0, 1.72, 2.0 + i * 0.18)
  box(group, materials.paintLight, 0.9, 0.06, 0.68, -0.5, 1.68, 0.95, 0.03)
  box(group, materials.paintLight, 0.9, 0.06, 0.68, 0.5, 1.68, 0.95, 0.03)
  for (const x of [-0.55, 0.55]) {
    box(group, materials.paintDark, 0.46, 0.06, 0.46, x, 1.69, 1.2, 0.02)
  }
  box(group, materials.canvas, 0.5, 0.22, 0.7, -0.72, 1.75, 2.5, 0.04)
  box(group, materials.canvas, 0.5, 0.22, 0.7, 0.72, 1.75, 2.5, 0.04)

  for (const x of [-1.54, 1.54]) {
    const t = track(materials, 0.48, 6.7, 1.0, 6)
    t.group.position.set(x, 0.505, 0.02)
    group.add(t.group)
    for (const w of t.wheels) wheels.push({ group: w, radius: t.radius })
  }
  return { group, wheels }
}

function bradley(materials: Materials) {
  const group = new Group()
  const wheels: Spinner[] = []
  profile(
    group,
    [
      [-3.25, 0.5], [-2.75, 0.88], [-2.1, 1.32], [-1.55, 1.52],
      [2.45, 1.54], [3.08, 1.3], [3.25, 0.82], [2.75, 0.5],
    ],
    2.66,
    materials.armor,
  )
  // Sloped front, side armour and the rear troop ramp.
  const glacis = box(group, materials.paint, 2.38, 0.56, 0.15, 0, 1.08, -3.05, 0.04)
  glacis.rotation.x = -0.4
  box(group, materials.paintDark, 2.28, 0.09, 0.42, 0, 0.79, -3.15, 0.03)
  for (let i = 0; i < 4; i++) {
    const y = 0.98 + i * 0.07
    plate(group, materials.steelDark, 1.3, 0.035, 0.05, 0, y, -3.05 - 0.423 * (y - 1.08) - 0.11)
  }
  box(group, materials.steelDark, 2.44, 0.18, 0.26, 0, 0.59, -3.38, 0.03)
  box(group, materials.steelDark, 2.44, 0.16, 0.24, 0, 0.59, 3.3, 0.03)
  for (const x of [-0.86, 0.86]) {
    sphere(group, materials.light, 0.095, x, 1.08, -3.2, new Vector3(1.2, 1, 0.5))
    box(group, materials.tail, 0.2, 0.18, 0.06, x, 1.17, 3.28, 0.02)
  }
  for (const x of [-1.4, 1.4]) {
    for (let i = 0; i < 3; i++) {
      box(group, materials.paint, 0.16, 0.4, 1.32, x, 1.12, -1.8 + i * 1.42, 0.04)
      box(group, materials.paintDark, 0.05, 0.07, 1.18, x * 1.08, 1.32, -1.8 + i * 1.42, 0.01)
    }
    box(group, materials.paintDark, 0.11, 0.35, 5.65, Math.sign(x) * 1.8, 0.8, 0.0, 0.04)
  }
  box(group, materials.paintDark, 1.7, 0.62, 0.1, 0, 1.12, 3.27, 0.03)
  for (const x of [-0.42, 0.42]) box(group, materials.steelDark, 0.05, 0.08, 0.16, x, 1.34, 3.33, 0.01)

  // Bradley turret, offset TOW launcher and 25 mm Bushmaster.
  hull(
    group,
    [
      [-1.02, 1.54, -1.3], [1.02, 1.54, -1.3], [-1.02, 1.54, 0.92], [1.02, 1.54, 0.92],
      [-0.7, 2.42, -0.78], [0.7, 2.42, -0.78], [-0.7, 2.42, 0.62], [0.7, 2.42, 0.62],
    ],
    materials.armor,
  )
  box(group, materials.paintDark, 1.18, 0.08, 1.9, 0, 1.56, -0.16, 0.02)
  cylinder(group, materials.steelDark, 0.07, 0.085, 2.85, 0, 2.2, -2.62, 'z', 14)
  cylinder(group, materials.steelDark, 0.11, 0.11, 0.24, 0, 2.2, -3.98, 'z', 12)
  box(group, materials.paint, 0.3, 0.28, 0.3, 0, 2.2, -1.2, 0.04)
  cylinder(group, materials.steelDark, 0.036, 0.045, 0.95, 0.36, 2.14, -1.95, 'z', 10)
  box(group, materials.glass, 0.34, 0.14, 0.05, -0.3, 2.2, -1.15, 0.02)
  // TOW box launcher on the left cheek.
  box(group, materials.paintDark, 0.44, 0.46, 0.9, -0.88, 2.16, -0.28, 0.05)
  for (const y of [2.06, 2.28]) {
    cylinder(group, materials.trim, 0.1, 0.1, 0.36, -0.88, y, -0.74, 'z', 12)
  }
  box(group, materials.paintLight, 0.7, 0.06, 0.62, 0.34, 2.45, 0.32, 0.03)
  box(group, materials.steelDark, 0.22, 0.26, 0.22, -0.36, 2.54, 0.2, 0.03)
  box(group, materials.glass, 0.14, 0.1, 0.05, -0.36, 2.57, 0.06, 0.02)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      cylinder(group, materials.steelDark, 0.05, 0.06, 0.26, side * 0.86, 2.32, 0.42 + i * 0.15, 'z', 8)
    }
  }
  cylinder(group, materials.steelDark, 0.03, 0.03, 1.0, 0.6, 2.75, 0.78, 'y', 8)

  // Rear roof hatches and stowage.
  box(group, materials.paintDark, 1.8, 0.06, 0.9, 0, 1.57, 2.3, 0.02)
  for (let i = 0; i < 4; i++) plate(group, materials.steelDark, 1.4, 0.025, 0.06, 0, 1.62, 2.05 + i * 0.18)
  box(group, materials.canvas, 0.44, 0.2, 0.6, -0.7, 1.65, 2.4, 0.04)
  box(group, materials.canvas, 0.44, 0.2, 0.6, 0.7, 1.65, 2.4, 0.04)

  for (const x of [-1.55, 1.55]) {
    const t = track(materials, 0.46, 6.25, 0.94, 6)
    t.group.position.set(x, 0.475, 0.02)
    group.add(t.group)
    for (const w of t.wheels) wheels.push({ group: w, radius: t.radius })
  }
  return { group, wheels }
}

export function makeLandVehicle(model: LandVehicleModel) {
  const materials = makeMaterials(palette[model], model === 'f150' ? 'auto' : 'armor')
  const built =
    model === 'f150'
      ? pickup(materials)
      : model === 'humvee'
        ? humvee(materials)
        : model === 'bmp3'
          ? bmp3(materials)
          : model === 'lynx-kf41'
            ? lynx(materials)
            : bradley(materials)
  const group = built.group
  group.name = model
  const last = new Vector3(Number.NaN, 0, Number.NaN)
  let spin = 0
  const footprint =
    model === 'f150'
      ? { width: 2.08, length: 4.6 }
      : model === 'humvee'
        ? { width: 2.24, length: 4.3 }
        : model === 'bmp3'
          ? { width: 3.3, length: 6.0 }
          : model === 'lynx-kf41'
            ? { width: 3.5, length: 6.5 }
            : { width: 3.2, length: 6.0 }
  return {
    group,
    update(vehicle: LandVehicle) {
      const { heading } = vehicle
      const { x, z } = vehicle.position
      if (Number.isFinite(last.x)) {
        const moved = Math.hypot(x - last.x, z - last.z)
        if (moved < 2) spin += moved
      }
      last.set(x, 0, z)
      const y = groundHeight(x, z)
      // Sample the trail ahead, behind and to both sides so the vehicle follows
      // the rolling forest floor instead of hovering on a flat plane.
      const fx = Math.sin(heading) * footprint.length * 0.45
      const fz = -Math.cos(heading) * footprint.length * 0.45
      const rx = Math.cos(heading) * footprint.width * 0.5
      const rz = Math.sin(heading) * footprint.width * 0.5
      const pitch = Math.atan2(
        groundHeight(x + fx, z + fz) - groundHeight(x - fx, z - fz),
        footprint.length * 0.9,
      )
      const roll = Math.atan2(
        groundHeight(x + rx, z + rz) - groundHeight(x - rx, z - rz),
        footprint.width,
      )
      group.position.set(x, y, z)
      group.rotation.set(pitch, -heading, roll, 'YXZ')
      for (const w of built.wheels) w.group.rotation.x = -spin / w.radius
    },
  }
}
