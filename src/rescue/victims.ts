import { Group, Mesh } from 'three'
import type { World } from '../render/world.ts'
import type { Sea } from '../ocean/spectrum.ts'
import { finishMaterial } from '../helicopter/helicopter.ts'
import { orange, rubber, steel, Yard, type Finish } from '../boat/yard.ts'
import type { Rescue } from './rescue.ts'

const skin: Finish = [0xb98a6c, 0.6, 0.02]
const vest: Finish = [0xff5a14, 0.45, 0.05]
const flash: Finish = [0xfff4cf, 0.25, 0.1, 20]

// A swimmer in a lifejacket holding a ring buoy, with a blinking strobe.
function swimmer() {
  const y = new Yard()
  y.ring([0, 0.02, 0], 0.5, 0.11, orange, [Math.PI / 2, 0, 0])
  y.ring([0, 0.02, 0], 0.5, 0.025, steel, [Math.PI / 2, 0, 0], Math.PI * 0.5)
  y.sphere([0, 0.3, 0], [0.22, 0.14, 0.3], vest)
  y.sphere([0, 0.5, -0.05], [0.12, 0.13, 0.13], skin)
  y.rod([-0.18, 0.28, -0.05], [-0.45, 0.62, -0.1], 0.04, vest)
  y.rod([0.18, 0.28, -0.05], [0.45, 0.62, -0.1], 0.04, vest)
  y.rod([0, 0.6, 0.02], [0, 1.1, 0.02], 0.012, rubber)
  y.sphere([0, 1.13, 0.02], [0.05, 0.05, 0.05], flash)
  return y.finish()
}

export function makeVictims(world: World, rescue: Rescue) {
  const group = new Group()
  const geometry = swimmer()
  const material = finishMaterial(world)
  const meshes = rescue.victims.map(() => {
    const mesh = new Mesh(geometry, material)
    mesh.scale.setScalar(1.7)
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  })
  return {
    group,
    update(sea: Sea, t: number) {
      rescue.victims.forEach((v, i) => {
        const mesh = meshes[i]
        mesh.visible = !v.saved && !v.lost
        if (v.saved || v.lost) return
        mesh.position.set(v.x, sea.height(v.x, v.z) + 0.04, v.z)
        mesh.rotation.set(0.08 * Math.sin(t * 1.3 + i), i * 1.7 + 0.2 * Math.sin(t * 0.4 + i), 0.08 * Math.cos(t * 1.1 + i))
      })
    },
  }
}
