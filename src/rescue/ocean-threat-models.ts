import {
  Box3,
  Group,
  Mesh,
  Vector3,
  type AnimationClip,
  type Object3D,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export type OceanThreatAsset = 'spinosaurus' | 'pterosaurus'

export type OceanThreatModel = {
  root: Group
  size: Vector3
  clips: AnimationClip[]
}

const cache = new Map<OceanThreatAsset, Promise<OceanThreatModel | null>>()

function load(asset: OceanThreatAsset): Promise<OceanThreatModel | null> {
  const existing = cache.get(asset)
  if (existing) return existing
  if (typeof document === 'undefined') return Promise.resolve(null)

  const request = new GLTFLoader()
    .loadAsync(new URL(`models/ocean-threats/${asset}.glb`, document.baseURI).href)
    .then(({ scene, animations }) => {
      scene.updateMatrixWorld(true)
      const bounds = new Box3().setFromObject(scene)
      const size = bounds.getSize(new Vector3())
      if (![size.x, size.y, size.z].every((value) => Number.isFinite(value) && value > 0.01)) {
        throw new Error(`Invalid ocean threat model bounds: ${asset}`)
      }
      const center = bounds.getCenter(new Vector3())
      scene.position.set(-center.x, -bounds.min.y, -center.z)
      scene.updateMatrixWorld(true)
      const orientedBounds = new Box3().setFromObject(scene)
      scene.position.y -= orientedBounds.min.y
      scene.traverse((node: Object3D) => {
        if (!(node instanceof Mesh)) return
        node.castShadow = true
        node.receiveShadow = true
        node.frustumCulled = false
      })
      const root = new Group()
      root.add(scene)
      return { root, size, clips: animations }
    })
    .catch((error: unknown) => {
      console.error(`Unable to load ocean threat model: ${asset}`, error)
      return null
    })
  cache.set(asset, request)
  return request
}

export function loadOceanThreatModel(asset: OceanThreatAsset) {
  return load(asset)
}

export function scaleOceanThreatModel(model: OceanThreatModel, targetLength: number) {
  const longest = Math.max(model.size.x, model.size.z)
  const scale = targetLength / longest
  model.root.scale.setScalar(scale)
  model.root.updateMatrixWorld(true)
  return scale
}
