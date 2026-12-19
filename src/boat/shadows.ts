import {
  DepthTexture,
  NearestFilter,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Vector3,
  WebGLRenderTarget,
  type BufferGeometry,
  type Camera,
  type WebGLRenderer,
} from 'three'
import type { Vessel } from '../simulation/vessel.ts'
import type { BoatModelId } from '../simulation/models.ts'
import type { World } from '../render/world.ts'

function shadowCamera(camera: Camera, size: number) {
  const depth = new DepthTexture(size, size)
  depth.minFilter = depth.magFilter = NearestFilter
  const target = new WebGLRenderTarget(size, size, { depthTexture: depth })
  const transform = new Matrix4()
  function render(renderer: WebGLRenderer, mesh: Mesh) {
    camera.updateMatrixWorld()
    transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    renderer.setRenderTarget(target)
    renderer.render(mesh, camera)
  }
  return { camera, transform, depth, render }
}

function deckCamera(s: number, model: BoatModelId) {
  const lens = new PerspectiveCamera(139, 1, 0.24, 8)
  if (model === 'rbs3') {
    lens.position.set(0.92 * s, 2.48, 0.32)
    lens.lookAt(0.34 * s, 1.34, 1.62)
  } else {
    lens.position.set(1.36 * s, 2.51, 4.62)
    lens.lookAt(0.44 * s, 1.32, 4.01)
  }
  return shadowCamera(lens, 512)
}

// Work in hull space. Two static depth maps model the deck lights without
// re-rendering them when the craft heaves or yaws.
export function hullShadows(geometry: BufferGeometry, model: BoatModelId = 'rescue') {
  const hull = new Mesh(geometry, new MeshDepthMaterial())
  const left = deckCamera(-1, model),
    right = deckCamera(1, model)
  const sky = shadowCamera(new OrthographicCamera(-8, 8, 8, -8, 0.1, 46), 1024)
  const inverse = new Matrix4()
  const direction = new Vector3()
  const uniforms = {
    portMatrix: { value: left.transform },
    stbdMatrix: { value: right.transform },
    portDepth: { value: left.depth },
    stbdDepth: { value: right.depth },
    skyMatrix: { value: sky.transform },
    skyDepth: { value: sky.depth },
  }
  let startup = true
  return {
    uniforms,
    render(renderer: WebGLRenderer, world: World, boat: Vessel) {
      if (startup) {
        left.render(renderer, hull)
        right.render(renderer, hull)
        startup = false
      }
      inverse.makeRotationFromQuaternion(boat.attitude).transpose()
      direction.copy(world.uLight.value).transformDirection(inverse)
      sky.camera.position.copy(direction).multiplyScalar(22)
      sky.camera.position.y += 2.3
      sky.camera.lookAt(0, 2.3, 0)
      sky.render(renderer, hull)
    },
  }
}
