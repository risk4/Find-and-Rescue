import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  type BufferGeometry,
  type Material,
} from 'three'
import type { ForestThreat, ForestThreatKind } from '../simulation/forest-threats.ts'

const unitBox = new BoxGeometry(1, 1, 1)
const unitSphere = new SphereGeometry(1, 10, 8)
const unitCone = new ConeGeometry(1, 1, 8)
const unitCylinder = new CylinderGeometry(1, 1, 1, 8)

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
  group: Group
  legs: Object3D[]
  arms: Object3D[]
  rate: number
  amplitude: number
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

function makeWolf() {
  const group = new Group()
  const legs: Object3D[] = []
  part(group, unitBox, materials.wolf, 0.58, 0.55, 1.4, 0, 0.98, 0.05)
  part(group, unitBox, materials.wolfDark, 0.64, 0.64, 0.52, 0, 1.02, -0.42)
  part(group, unitBox, materials.wolf, 0.42, 0.4, 0.5, 0, 1.08, -0.95)
  part(group, unitBox, materials.wolfDark, 0.24, 0.2, 0.38, 0, 1.02, -1.3)
  part(group, unitCone, materials.wolfDark, 0.12, 0.24, 0.1, -0.15, 1.38, -0.86)
  part(group, unitCone, materials.wolfDark, 0.12, 0.24, 0.1, 0.15, 1.38, -0.86)
  part(group, unitBox, materials.wolfDark, 0.13, 0.13, 0.58, 0, 1.0, 0.9, 0.28)
  part(group, unitBox, materials.eye, 0.045, 0.045, 0.045, -0.13, 1.15, -1.2)
  part(group, unitBox, materials.eye, 0.045, 0.045, 0.045, 0.13, 1.15, -1.2)
  for (const [x, z] of [
    [-0.24, -0.46],
    [0.24, -0.46],
    [-0.24, 0.5],
    [0.24, 0.5],
  ]) {
    legs.push(leg(group, x, 0.8, z, 0.16, 0.72, 0.18, materials.wolfDark))
  }
  return { group, legs, arms: [] as Object3D[], rate: 9.5, amplitude: 0.62 }
}

function makeBear() {
  const group = new Group()
  const legs: Object3D[] = []
  part(group, unitBox, materials.bear, 1.05, 1.0, 1.9, 0, 1.18, 0.05)
  part(group, unitSphere, materials.bear, 0.62, 0.5, 0.62, 0, 1.62, -0.5)
  part(group, unitBox, materials.bear, 0.66, 0.58, 0.56, 0, 1.28, -1.12)
  part(group, unitBox, materials.bearSnout, 0.36, 0.28, 0.36, 0, 1.16, -1.5)
  part(group, unitSphere, materials.bear, 0.15, 0.15, 0.1, -0.25, 1.58, -1.05)
  part(group, unitSphere, materials.bear, 0.15, 0.15, 0.1, 0.25, 1.58, -1.05)
  part(group, unitSphere, materials.bear, 0.14, 0.14, 0.14, 0, 1.28, -1.72)
  part(group, unitBox, materials.eye, 0.055, 0.05, 0.05, -0.2, 1.38, -1.38)
  part(group, unitBox, materials.eye, 0.055, 0.05, 0.05, 0.2, 1.38, -1.38)
  for (const [x, z] of [
    [-0.38, -0.62],
    [0.38, -0.62],
    [-0.38, 0.66],
    [0.38, 0.66],
  ]) {
    legs.push(leg(group, x, 0.88, z, 0.34, 0.82, 0.4, materials.bear))
  }
  return { group, legs, arms: [] as Object3D[], rate: 7.2, amplitude: 0.5 }
}

function makeTiger() {
  const group = new Group()
  const legs: Object3D[] = []
  part(group, unitBox, materials.tiger, 0.72, 0.66, 1.85, 0, 1.08, 0.05)
  part(group, unitBox, materials.tiger, 0.76, 0.72, 0.56, 0, 1.12, -0.62)
  part(group, unitBox, materials.tiger, 0.5, 0.46, 0.55, 0, 1.2, -1.2)
  part(group, unitBox, materials.stripe, 0.3, 0.22, 0.32, 0, 1.12, -1.52)
  part(group, unitCone, materials.stripe, 0.13, 0.22, 0.1, -0.17, 1.5, -1.1)
  part(group, unitCone, materials.stripe, 0.13, 0.22, 0.1, 0.17, 1.5, -1.1)
  for (let i = 0; i < 6; i++) {
    part(group, unitBox, materials.stripe, 0.76, 0.12, 0.12, 0, 1.34, -0.5 + i * 0.28, 0, 0, 0.03)
    part(group, unitBox, materials.stripe, 0.1, 0.5, 0.14, -0.36, 1.0, -0.4 + i * 0.27)
    part(group, unitBox, materials.stripe, 0.1, 0.42, 0.14, 0.36, 1.0, -0.4 + i * 0.27)
  }
  part(group, unitBox, materials.tiger, 0.14, 0.14, 0.96, 0, 1.18, 1.22, -0.28)
  part(group, unitBox, materials.stripe, 0.15, 0.15, 0.16, 0, 1.32, 1.62)
  for (const [x, z] of [
    [-0.3, -0.62],
    [0.3, -0.62],
    [-0.3, 0.68],
    [0.3, 0.68],
  ]) {
    legs.push(leg(group, x, 0.86, z, 0.21, 0.8, 0.25, materials.tiger))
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
        const built = build(threat.kind)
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
      entry.legs.forEach((leg, index) => {
        const offset = swing[index % 4] * Math.PI * 0.5
        leg.rotation.x = Math.sin(stride + offset) * amp
      })
      entry.arms.forEach((arm, index) => {
        const base = threat.kind === 'zombie' ? -1.28 : 0
        arm.rotation.x = base + (moving ? Math.sin(stride * 0.5 + index * Math.PI) * 0.14 : Math.sin(time * 5) * 0.08)
      })
      const bounce = moving ? Math.abs(Math.sin(stride)) * (threat.kind === 'giant' ? 0.12 : 0.05) : 0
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

  return { group, update, clear, impact }
}
