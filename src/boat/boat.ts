import { fittings } from './details.ts'
import { hullShadows } from './shadows.ts'
import shadows from './shadow.glsl?raw'
import { Group, Matrix3, Mesh, ShaderMaterial, type WebGLRenderer } from 'three'
import type { Vessel } from '../simulation/vessel.ts'
import type { World } from '../render/world.ts'
import common from '../render/common.glsl?raw'
import finish from './finish.glsl?raw'
import { Yard } from './yard.ts'
import { hull } from './hull.ts'
import { cabin, rigging, rotatingRadar, wiperBlade } from './cabin.ts'
import { rbs3 } from './rbs3.ts'
import type { BoatModelId } from '../simulation/models.ts'

export function makeBoat(world: World, model: BoatModelId = 'rescue') {
  const yard = new Yard()
  if (model === 'rescue') {
    hull(yard)
    cabin(yard)
    fittings(yard)
    rigging(yard)
  } else {
    rbs3(yard)
  }
  const geometry = yard.finish()
  const lighting = hullShadows(geometry, model)
  const toHull = new Matrix3()
  const material = new ShaderMaterial({
    uniforms: { ...world, ...lighting.uniforms, toHull: { value: toHull } },
    vertexShader: `
      uniform mat3 toHull;
      uniform vec3 uHull;
      attribute vec3 albedo, surface;
      varying vec3 vTint, vFinish, vNormal, vWorld, vLocal, vAxis;
      void main() {
        vTint=albedo; vFinish=surface;
        vNormal=mat3(modelMatrix)*normal;
        vWorld=(modelMatrix*vec4(position,1.)).xyz;
        vLocal=toHull*(vWorld-uHull);
        vAxis=toHull*vNormal;
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader: common + shadows + finish,
  })
  const group = new Group()
  const cabinMesh = new Mesh(geometry, material)
  const radar = new Mesh(rotatingRadar(), material)
  if (model === 'rescue') radar.position.set(0, 6.98, 1.054)
  else radar.position.set(0, 2.56, 0.3)
  const wipers =
    model === 'rescue'
      ? [-0.882, 0, 0.882].map((x) => {
          const wiper = new Mesh(wiperBlade(), material)
          wiper.position.set(x, 2.762, -3.329)
          return wiper
        })
      : []
  group.add(cabinMesh, radar, ...wipers)
  return {
    group,
    update(vessel: Vessel, t: number, renderer: WebGLRenderer) {
      lighting.render(renderer, world, vessel)
      group.position.copy(vessel.position)
      group.quaternion.copy(vessel.attitude)
      group.updateMatrix()
      toHull.setFromMatrix4(group.matrix).transpose()
      radar.rotation.y = t * 1.65
      for (const wiper of wipers) {
        wiper.rotation.z = 0.383 * Math.cos(t * 4.24 + wiper.position.x * 0.18)
      }
    },
  }
}
