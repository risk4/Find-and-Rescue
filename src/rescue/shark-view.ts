import {
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  type BufferGeometry,
} from 'three'
import { Yard, type Finish } from '../boat/yard.ts'
import { finishMaterial } from '../helicopter/helicopter.ts'
import type { World } from '../render/world.ts'
import type { Sea } from '../ocean/spectrum.ts'
import { TAU } from '../simulation/math.ts'
import { sharkLift, type Sharks } from './sharks.ts'
import {
  sharkDorsalProfile,
  sharkEye,
  sharkMouth,
  sharkPectoralProfile,
  sharkSections,
  sharkTailLowerProfile,
  sharkTailUpperProfile,
} from './shark-shape.ts'

const skin: Finish = [0x354952, 0.48, 0.14, 0.08]
const belly: Finish = [0xbfc7bc, 0.62, 0.05, 0.04]
const fin: Finish = [0x41535a, 0.52, 0.09, 0.05]
const dark: Finish = [0x080b0d, 0.7, 0.02]

function bodyGeometry() {
  const yard = new Yard()
  const rows = sharkSections.map((section) => {
    const row: [number, number, number][] = []
    for (let j = 0; j < 14; j++) {
      const angle = (j / 14) * TAU
      row.push([
        Math.cos(angle) * section.width,
        Math.sin(angle) * section.height,
        section.z,
      ])
    }
    return row
  })
  yard.loft(rows, skin, true)

  // A pale lower surface makes the silhouette readable when a shark breaches.
  const bellyRows = sharkSections.map((section) => {
    const row: [number, number, number][] = []
    for (let j = 0; j < 9; j++) {
      const angle = Math.PI + (j / 8) * Math.PI
      row.push([
        Math.cos(angle) * section.width * 1.015,
        Math.sin(angle) * section.height * 1.018,
        section.z,
      ])
    }
    return row
  })
  yard.loft(bellyRows, belly, false)

  // Dorsal fin: (u, v) maps to (z, y) and is thickened across X.
  yard.extrude(
    sharkDorsalProfile,
    -0.055,
    0.055,
    (u, v, w) => [w, v, u],
    fin,
  )

  // Swept pectoral fins.
  for (const side of [-1, 1]) {
    yard.extrude(
      sharkPectoralProfile,
      -0.045,
      0.045,
      (u, v, w) => [side * v, w, u],
      fin,
    )
  }

  // Eyes, mouth and gill slits.
  for (const side of [-1, 1]) {
    yard.sphere(
      [side * sharkEye.x, sharkEye.y, sharkEye.z],
      [0.048, 0.045, 0.05],
      dark,
    )
    for (let i = 0; i < 5; i++) {
      const z = -0.72 + i * 0.13
      yard.rod([side * 0.3, 0.02, z], [side * 0.34, -0.015, z + 0.045], 0.011, dark)
    }
  }
  yard.rod(
    [-sharkMouth.x, sharkMouth.y, sharkMouth.z],
    [sharkMouth.x, sharkMouth.y, sharkMouth.z],
    0.014,
    dark,
  )
  return yard.finish()
}

function tailGeometry() {
  const yard = new Yard()
  // The tail pivots around z = 1.05 in the shark group.
  yard.extrude(
    sharkTailUpperProfile,
    -0.045,
    0.045,
    (u, v, w) => [w, v, u],
    fin,
  )
  yard.extrude(
    sharkTailLowerProfile,
    -0.045,
    0.045,
    (u, v, w) => [w, v, u],
    fin,
  )
  return yard.finish()
}

type Burst = {
  mesh: Mesh<BufferGeometry, MeshBasicMaterial>
  age: number
  life: number
  large: boolean
}

/** Procedural shark bodies, fins and compact blood-hit feedback. */
export function makeSharks(world: World, sharks: Sharks) {
  const group = new Group()
  const body = bodyGeometry()
  const tail = tailGeometry()
  const material = finishMaterial(world)
  material.side = DoubleSide
  const makeView = () => {
    const sharkGroup = new Group()
    const bodyMesh = new Mesh(body, material)
    const tailMesh = new Mesh(tail, material)
    bodyMesh.frustumCulled = false
    tailMesh.frustumCulled = false
    tailMesh.position.z = 1.05
    sharkGroup.add(bodyMesh, tailMesh)
    group.add(sharkGroup)
    return { group: sharkGroup, tail: tailMesh }
  }
  const views = sharks.sharks.map(makeView)
  const burstGeometry = new SphereGeometry(1, 8, 6)
  const bursts: Burst[] = []

  return {
    group,
    impact(x: number, y: number, z: number, large = false) {
      const material = new MeshBasicMaterial({
        color: large ? 0x7f1019 : 0xa51d27,
        toneMapped: false,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      })
      const mesh = new Mesh(burstGeometry, material)
      mesh.position.set(x, y, z)
      mesh.scale.setScalar(0.06)
      mesh.renderOrder = 5
      group.add(mesh)
      bursts.push({ mesh, age: 0, life: large ? 0.8 : 0.45, large })
    },
    update(sea: Sea, time: number, dt: number) {
      while (views.length < sharks.sharks.length) views.push(makeView())
      sharks.sharks.forEach((shark, index) => {
        const view = views[index]
        if (shark.state === 'gone') {
          view.group.visible = false
          return
        }
        view.group.visible = true
        const water = sea.height(shark.x, shark.z)
        let lift = sharkLift(shark)
        let roll = Math.sin(time * 1.8 + shark.id) * 0.045
        let pitch = Math.sin(time * 1.25 + shark.id * 0.7) * 0.025
        if (shark.state === 'dead') {
          roll = 1.05
          pitch = 0.08
        } else if (shark.state === 'flee') {
          lift += Math.sin(time * 3 + shark.id) * 0.05
        } else if (shark.state === 'lunge') {
          pitch = -0.08
        }
        view.group.position.set(shark.x, water + lift, shark.z)
        view.group.rotation.set(pitch, -shark.heading, roll, 'YXZ')
        const tailSpeed =
          shark.state === 'lunge'
            ? 8.5
            : shark.state === 'flee' || shark.state === 'repel'
              ? 6.5
              : 4.6
        // The caudal fin is vertical, so it flaps around the local X axis.
        view.tail.rotation.x = Math.sin(time * tailSpeed + shark.id * 1.7) * 0.25
      })

      for (let i = bursts.length - 1; i >= 0; i--) {
        const burst = bursts[i]
        burst.age += Math.max(0, dt)
        const progress = burst.age / burst.life
        if (progress >= 1) {
          group.remove(burst.mesh)
          burst.mesh.material.dispose()
          bursts.splice(i, 1)
          continue
        }
        const size = (0.12 + progress * (burst.large ? 1.55 : 0.9)) * (burst.large ? 1.1 : 1)
        burst.mesh.scale.set(size, size * 0.72, size)
        burst.mesh.material.opacity = (1 - progress) * 0.78
      }
    },
  }
}
