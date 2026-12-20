import { DoubleSide, Group, Mesh } from 'three'
import type { Sea } from '../ocean/spectrum.ts'
import type { World } from '../render/world.ts'
import { finishMaterial } from '../helicopter/helicopter.ts'
import { black, bronze, iron, orange, steel, trim, Yard, type Finish } from '../boat/yard.ts'

const flash: Finish = [0xfff4cf, 0.25, 0.1, 20]
const lamp: Finish = [0xff7a2a, 0.25, 0.1, 9]
const deck: Finish = [0x424b50, 0.55, 0.55]
const hazard: Finish = [0xe5a42d, 0.48, 0.18]

// Fixed offshore rescue and drilling installation: jacket legs stand in the sea,
// with a service deck, helipad and a sheltered berth for the response boat.
export function makeBase(world: World, base: { x: number; z: number }) {
  const y = new Yard()

  // Four braced jacket legs transfer the deck loads to the seabed.
  const legs: [number, number][] = [[-6, -5], [6, -5], [-6, 5], [6, 5]]
  for (const [x, z] of legs) {
    y.rod([x * 1.55, -8, z * 1.55], [x, 9.2, z], 0.42, orange, 0.34, 10)
    y.rod([x * 1.55, -8, z * 1.55], [x, 9.2, z], 0.19, steel, 0.16, 8)
    for (const height of [-3, 2, 6]) {
      y.rod([x * (1.55 - (height + 8) / 17), height, z * (1.55 - (height + 8) / 17)],
        [-x * (1.55 - (height + 8) / 17), height + 5.6, -z * (1.55 - (height + 8) / 17)], 0.16, steel, 0.13, 7)
    }
    y.ring([x * 1.48, -5, z * 1.48], 0.58, 0.12, iron, [0, 0, 0])
  }

  // Main production deck, perimeter girders and visible structural cross-bracing.
  y.box([0, 9.3, 0], [25, 0.9, 21], iron, 0.18)
  y.box([0, 9.82, 0], [23.8, 0.16, 19.8], deck, 0.04)
  y.box([0, 9.92, 0], [22.8, 0.08, 18.8], steel, 0.025)
  for (const x of [-11, 11]) {
    y.rod([x, 9.4, -9], [x, 9.4, 9], 0.19, trim, 0.19)
    for (const z of [-7, -3.5, 0, 3.5, 7]) y.box([x * 0.88, 10.02, z], [0.28, 0.1, 1.4], hazard, 0.02)
  }
  for (const z of [-9, 9]) y.rod([-11, 9.45, z], [11, 9.45, z], 0.2, trim)

  // Oil derrick and drill-floor equipment, arranged around a visible mast.
  y.box([-2.5, 10.1, -1.5], [7.4, 0.34, 7], iron, 0.08)
  y.box([-2.5, 10.32, -1.5], [5.8, 0.12, 5.4], black, 0.025)
  for (const [x, z] of [[-5, -4], [0, -4], [-5, 1], [0, 1]] as [number, number][]) {
    y.rod([x, 10.4, z], [x + (x < -2 ? 1.2 : -1.2), 24, z], 0.13, orange, 0.1, 7)
  }
  for (const height of [13, 17, 21]) {
    y.rod([-5 + (height - 10.4) * 0.086, height, -4], [0 - (height - 10.4) * 0.086, height, 1], 0.09, steel, 0.07, 6)
  }
  y.rod([-2.5, 23, -1.5], [-2.5, 31, -1.5], 0.17, trim, 0.12, 8)
  y.rod([-2.5, 31, -1.5], [-2.5, 35, -1.5], 0.13, orange, 0.08, 8)
  y.sphere([-2.5, 35.5, -1.5], [0.46, 0.46, 0.46], flash)
  // Rounded operations cabin with glazed windows, a projecting roof and a clear identity sign.
  y.box([-7.8, 10.12, 5.4], [6.1, 0.28, 4.8], iron, 0.08)
  y.box([-7.8, 11.35, 5.4], [5.7, 2.2, 4.1], orange, 0.22)
  y.box([-7.8, 12.48, 5.4], [6.15, 0.2, 4.55], steel, 0.08)
  for (const z of [3.31, 7.49]) {
    y.box([-7.8, 11.58, z], [4.35, 1.05, 0.07], [0x20313a, 0.2, 0.45], 0.025)
    y.rod([-10.02, 11.58, z - 0.05], [-5.58, 11.58, z - 0.05], 0.045, trim)
  }
  y.box([-7.8, 10.25, 5.4], [5.4, 0.12, 3.65], hazard, 0.06)
  for (let i = 0; i < 3; i++) {
    y.rod([-9.5 + i * 1.5, 12.62, 6.2], [-9.5 + i * 1.5, 13.8, 6.2], 0.07, trim)
    y.sphere([-9.5 + i * 1.5, 13.9, 6.2], [0.14, 0.16, 0.14], lamp)
  }
  for (const x of [-5, 2]) {
    y.sphere([x, 10.7, -7.1], [1.55, 1.15, 1.55], steel)
    y.ring([x, 10.7, -7.1], 1.55, 0.12, iron, [0, 0, 0])
  }

  // Elevated, unobstructed helicopter landing pad with painted H and perimeter lamps.
  y.rod([6, 10, -6], [8.2, 15, -6], 0.28, orange, 0.24)
  y.rod([10, 10, -6], [8.2, 15, -6], 0.28, orange, 0.24)
  y.rod([6, 10, -1], [8.2, 15, -1], 0.28, orange, 0.24)
  y.rod([10, 10, -1], [8.2, 15, -1], 0.28, orange, 0.24)
  y.box([8.2, 15, -3.5], [8.5, 0.52, 8.5], iron, 0.12)
  y.box([8.2, 15.29, -3.5], [8.1, 0.08, 8.1], orange, 0.025)
  y.box([8.2, 15.35, -3.5], [7.6, 0.08, 7.6], deck, 0.02)
  // H markings and landing-circle cues.
  y.box([8.2, 15.405, -3.5], [0.48, 0.025, 2.2], trim, 0.01)
  for (const z of [-4.36, -2.64]) y.box([8.2, 15.405, z], [2.5, 0.025, 0.42], trim, 0.01)
  y.ring([8.2, 15.41, -3.5], 2.85, 0.055, trim, [0, 0, 0])
  for (const [x, z] of [[4.5, -7.2], [11.9, -7.2], [4.5, 0.2], [11.9, 0.2]] as [number, number][]) {
    y.sphere([x, 15.55, z], [0.2, 0.16, 0.2], flash)
    y.rod([x, 15.34, z], [x, 15.52, z], 0.06, hazard)
  }

  // Cantilevered boat landing and a sheltered water-level berth, offset from the legs.
  y.box([0, 4.2, 12.2], [13, 0.46, 13], iron, 0.12)
  y.box([0, 4.47, 12.2], [12, 0.12, 12], deck, 0.04)
  for (const x of [-5.5, 5.5]) {
    y.rod([x, 4.5, 8], [x, -0.2, 8], 0.24, orange, 0.2)
    y.rod([x, 4.5, 16], [x, -0.2, 16], 0.24, orange, 0.2)
    y.rod([x, 3.8, 8], [x, 3.8, 16], 0.16, steel, 0.13)
  }
  y.box([0, 4.8, 16.5], [6, 0.22, 2], hazard, 0.04)
  // Boat-sized slip, guide dolphins and floating fenders.
  for (const x of [-3.8, 3.8]) {
    y.rod([x, 4.4, 9], [x, 0.2, 9], 0.24, orange, 0.19)
    y.rod([x, 4.4, 19], [x, 0.2, 19], 0.24, orange, 0.19)
    y.sphere([x, 0.7, 14], [0.6, 0.8, 0.55], black)
    y.sphere([x, 4.9, 9], [0.18, 0.18, 0.18], flash)
  }
  y.ring([0, 0.2, 20], 4.2, 0.22, orange, [0, 0, 0], Math.PI)

  // Safety rails, ladders, pipes, crane and navigation lights around the installation.
  for (const z of [-9.2, 9.2]) {
    for (const x of [-10, -7, 4, 7, 10]) y.rod([x, 10, z], [x, 11.1, z], 0.055, hazard, 0.055)
    y.rod([-10, 11.1, z], [10, 11.1, z], 0.055, hazard, 0.055)
  }
  for (const x of [-10.8, 10.8]) {
    for (const z of [-7, -3, 1, 5, 8]) y.rod([x, 10, z], [x, 11.1, z], 0.055, hazard, 0.055)
    y.rod([x, 11.1, -7], [x, 11.1, 8], 0.055, hazard, 0.055)
  }
  // Pipe runs and valve wheels provide industrial detail at readable scale.
  for (const z of [-6, -4.8, 3.7]) {
    y.rod([-5, 10.05, z], [5, 10.05, z], 0.13, bronze, 0.13)
    y.ring([1.8, 10.08, z], 0.34, 0.06, orange)
  }
  y.rod([10.5, 10.1, 5], [10.5, 19, 5], 0.15, steel, 0.12)
  y.rod([10.5, 19, 5], [4, 19, 5], 0.13, orange, 0.1)
  y.rod([4, 19, 5], [4, 15.3, 5], 0.09, steel, 0.06)
  y.ring([10.5, 10.5, 5], 1.1, 0.08, hazard, [0, 0, 0], Math.PI)
  y.rod([10, 10, 8.4], [10, 16, 8.4], 0.13, steel, 0.1)
  y.rod([10, 16, 8.4], [10, 16, 7], 0.1, steel, 0.07)
  y.sphere([10, 16.1, 7], [0.38, 0.3, 0.38], lamp)

  const group = new Group()
  const mesh = new Mesh(y.finish(), finishMaterial(world))
  mesh.material.side = DoubleSide
  mesh.frustumCulled = false
  group.add(mesh)
  return {
    group,
    update(sea: Sea, t: number) {
      const h = sea.height(base.x, base.z)
      group.position.set(base.x, h - 0.1, base.z)
      group.rotation.set(0.012 * Math.sin(t * 0.9), 0.003 * Math.sin(t * 0.13), 0.012 * Math.cos(t * 0.8))
    },
  }
}
