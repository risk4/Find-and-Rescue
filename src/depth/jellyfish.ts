import { AdditiveBlending, DoubleSide, InstancedMesh, Object3D, ShaderMaterial } from 'three'
import { randomStream, TAU } from '../simulation/math.ts'
import type { World } from '../render/world.ts'
import { Surface } from './mesh.ts'
import refraction from './refraction.glsl?raw'
import vertex from './jellyfish.vert.glsl?raw'
import fragment from './jellyfish.frag.glsl?raw'

// Shared mesh, one draw. Bell, oral arms and the fine marginal tentacles
// have independent motion. Colours and pulse phases vary per individual.
export function makeJellyfish(world: World, compact: boolean) {
  const rand = randomStream(37562)
  const form = new Surface()
  form.patch(compact ? 9 : 14, 40, 0, (u, v) => {
    const a = v * TAU
    const r = Math.sin(1.79 * u) * (1 + 0.028 * Math.cos(10 * a) * u)
    return [
      r * Math.cos(a),
      0.76 * Math.cos(u * 1.79) + 0.081 * u ** 4 * Math.sin(10 * a),
      r * Math.sin(a),
    ]
  })
  for (let j = 0; j < 16; j++) {
    const thick = j % 4 === 0
    const a = (j * TAU) / 16
    const len = thick ? 2.73 : 2.18 + rand() * 2.57
    form.patch(compact ? 9 : 16, 1, thick ? 1 : 2, (u, v) => {
      const radius = thick ? 0.32 + 0.12 * Math.cos(u * 17 + a) : 0.91 - u * 0.48
      const edge = (v - 0.5) * (thick ? 0.38 + 0.16 * Math.cos(u * 29 + a) : 0.067) * (1 - u ** 4)
      const turn = a + 0.38 * Math.sin(u * 4.7 + a) + 0.76 * u
      return [
        radius * Math.cos(a) + edge * Math.cos(turn),
        -0.081 - len * u,
        radius * Math.sin(a) + edge * Math.sin(turn),
      ]
    })
  }
  const mesh = new InstancedMesh(
    form.geometry(),
    new ShaderMaterial({
      uniforms: { uHull: world.uHull, uTime: world.uTime },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      vertexShader: refraction + vertex,
      fragmentShader: fragment,
    }),
    compact ? 83 : 117,
  )
  const body = new Object3D()
  // Loose pockets in a warm current, with a few larger bells near its edge.
  for (let i = 0; i < mesh.count; i++) {
    const k = i % 7
    const a = rand() * TAU,
      r = Math.sqrt(rand())
    const x = 13 * Math.sin(k * 2.33) + 16 * Math.cos(a) * r
    const z = (k - 3) * 13.5 + 15 * Math.sin(a) * r
    body.position.set(x, 1.9 - 6.4 * rand(), z)
    body.rotation.set(-0.19 + rand() * 0.78, (rand() - 0.5) * 0.95, 0.39 + 0.43 * rand())
    body.scale.setScalar(0.23 + rand() ** 1.67 * 1.19)
    body.updateMatrix()
    mesh.setMatrixAt(i, body.matrix)
  }
  mesh.frustumCulled = false
  return mesh
}
