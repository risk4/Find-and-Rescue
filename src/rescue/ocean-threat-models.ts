import {
  Box3,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
  type AnimationClip,
  type Material,
  type Object3D,
  type Texture,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { SpecGlossMaterialPlugin } from '../render/gltf-spec-gloss.ts'

export type OceanThreatAsset = 'spinosaurus' | 'pterosaurus'

export type OceanThreatModel = {
  root: Group
  size: Vector3
  clips: AnimationClip[]
}

const cache = new Map<OceanThreatAsset, Promise<OceanThreatModel | null>>()

// Each threat keeps its own GLB under models/ocean-threats. The replacement
// Spinosaurus is authored facing +Z, so it is turned onto the simulation's -Z
// forward axis while the scene is centred.
const threatSources: Record<OceanThreatAsset, { file: string; rotationY: number }> = {
  spinosaurus: { file: 'spinosaurus2.glb', rotationY: Math.PI },
  pterosaurus: { file: 'pterosaurus.glb', rotationY: 0 },
}

// The sea scene renders with custom shader lighting and no Three.js lights, so
// imported PBR materials turn into black silhouettes. Use their diffuse maps
// as unlit textured materials instead.
export function useUnlitAssetMaterials(root: Object3D) {
  const converted = new Map<Material, MeshBasicMaterial>()
  const usedTextures = new Set<Texture>()
  const allTextures = new Set<Texture>()

  const convert = (source: Material): MeshBasicMaterial => {
    const existing = converted.get(source)
    if (existing) return existing
    const standard = source as MeshStandardMaterial
    for (const value of Object.values(source as unknown as Record<string, unknown>)) {
      if (value && typeof value === 'object' && 'isTexture' in value) {
        allTextures.add(value as Texture)
      }
    }
    const map = standard.map ?? null
    if (map) usedTextures.add(map)
    const basic = new MeshBasicMaterial({
      name: source.name,
      color: standard.color ? standard.color.clone() : 0xffffff,
      map,
      opacity: source.opacity,
      transparent: source.transparent,
      alphaTest: source.alphaTest,
      side: source.side,
      depthWrite: source.depthWrite,
      toneMapped: true,
    })
    converted.set(source, basic)
    return basic
  }

  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    node.material = Array.isArray(node.material)
      ? node.material.map(convert)
      : convert(node.material)
  })
  for (const source of converted.keys()) source.dispose()
  for (const texture of allTextures) {
    if (!usedTextures.has(texture)) texture.dispose()
  }
}

function load(asset: OceanThreatAsset): Promise<OceanThreatModel | null> {
  const existing = cache.get(asset)
  if (existing) return existing
  if (typeof document === 'undefined') return Promise.resolve(null)

  const source = threatSources[asset]
  const loader = new GLTFLoader()
  loader.register((parser) => new SpecGlossMaterialPlugin(parser))
  const request = loader
    .loadAsync(new URL(`models/ocean-threats/${source.file}`, document.baseURI).href)
    .then(({ scene, animations }) => {
      useUnlitAssetMaterials(scene)
      scene.updateMatrixWorld(true)
      const bounds = new Box3().setFromObject(scene)
      const size = bounds.getSize(new Vector3())
      if (![size.x, size.y, size.z].every((value) => Number.isFinite(value) && value > 0.01)) {
        throw new Error(`Invalid ocean threat model bounds: ${asset}`)
      }
      const center = bounds.getCenter(new Vector3())
      scene.position.set(-center.x, -bounds.min.y, -center.z)
      scene.rotation.y = source.rotationY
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
