import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three'
import common from '../render/common.glsl?raw'
import sky from './sky.glsl?raw'
import type { World } from '../render/world.ts'

export function makeSky(world: World) {
  const mesh = new Mesh(
    new SphereGeometry(50, 32, 16),
    new ShaderMaterial({
      uniforms: world,
      side: BackSide,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
      varying vec3 vRay;
      void main() {
        vRay = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
      }`,
      fragmentShader: common + sky,
    }),
  )
  mesh.renderOrder = -10
  mesh.frustumCulled = false
  return mesh
}
