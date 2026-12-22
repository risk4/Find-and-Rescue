import {
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
  type Texture,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MAX_CASINGS, type SpentCasing } from '../simulation/guns.ts'

const CASING_MODEL_PATH = 'models/others/bullet_casing.glb'
const WELD_SCALE = 1e5

function positionKey(x: number, y: number, z: number) {
  return `${Math.round(x * WELD_SCALE)},${Math.round(y * WELD_SCALE)},${Math.round(z * WELD_SCALE)}`
}

function principalAxis(points: number[]): Vector3 {
  const count = points.length / 3
  let cx = 0
  let cy = 0
  let cz = 0
  for (let i = 0; i < points.length; i += 3) {
    cx += points[i]
    cy += points[i + 1]
    cz += points[i + 2]
  }
  cx /= count
  cy /= count
  cz /= count

  const covariance = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  for (let i = 0; i < points.length; i += 3) {
    const dx = points[i] - cx
    const dy = points[i + 1] - cy
    const dz = points[i + 2] - cz
    covariance[0][0] += dx * dx
    covariance[0][1] += dx * dy
    covariance[0][2] += dx * dz
    covariance[1][1] += dy * dy
    covariance[1][2] += dy * dz
    covariance[2][2] += dz * dz
  }
  covariance[1][0] = covariance[0][1]
  covariance[2][0] = covariance[0][2]
  covariance[2][1] = covariance[1][2]

  // Jacobi eigen decomposition of the symmetric covariance matrix.
  const vectors = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  for (let sweep = 0; sweep < 40; sweep++) {
    let p = 0
    let q = 1
    let largest = 0
    for (let i = 0; i < 3; i++) {
      for (let j = i + 1; j < 3; j++) {
        const value = Math.abs(covariance[i][j])
        if (value > largest) {
          largest = value
          p = i
          q = j
        }
      }
    }
    if (largest < 1e-15) break
    const theta = (covariance[q][q] - covariance[p][p]) / (2 * covariance[p][q])
    const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1))
    const c = 1 / Math.sqrt(t * t + 1)
    const s = t * c
    const app = covariance[p][p]
    const aqq = covariance[q][q]
    const apq = covariance[p][q]
    covariance[p][p] = app - t * apq
    covariance[q][q] = aqq + t * apq
    covariance[p][q] = covariance[q][p] = 0
    for (let k = 0; k < 3; k++) {
      if (k !== p && k !== q) {
        const akp = covariance[k][p]
        const akq = covariance[k][q]
        covariance[k][p] = covariance[p][k] = c * akp - s * akq
        covariance[k][q] = covariance[q][k] = s * akp + c * akq
      }
    }
    for (let k = 0; k < 3; k++) {
      const vkp = vectors[k][p]
      const vkq = vectors[k][q]
      vectors[k][p] = c * vkp - s * vkq
      vectors[k][q] = s * vkp + c * vkq
    }
  }
  let main = 0
  for (let i = 1; i < 3; i++) {
    if (Math.abs(covariance[i][i]) > Math.abs(covariance[main][main])) main = i
  }
  return new Vector3(vectors[0][main], vectors[1][main], vectors[2][main]).normalize()
}

/**
 * The supplied GLB is a small display pile of identical casings. Pick one
 * connected casing, align its long axis with +Y, and normalise it to the same
 * unit radius/height convention as the procedural cylinder so instance scaling
 * keeps the existing physics dimensions.
 */
export function extractCasingGeometry(source: BufferGeometry): BufferGeometry {
  const position = source.getAttribute('position')
  if (!position) throw new Error('Bullet casing geometry is missing positions')
  const sourceNormal = source.getAttribute('normal')
  const sourceUv = source.getAttribute('uv')
  const index = source.getIndex()
  const triangleCount = Math.floor((index ? index.count : position.count) / 3)
  if (triangleCount <= 0) throw new Error('Bullet casing geometry is empty')
  const vertexAt = (slot: number) => (index ? index.getX(slot) : slot)

  // Position welding reconnects rings split by exporter UV seams.
  const welded = new Map<string, number>()
  const weldIds = new Int32Array(position.count)
  for (let i = 0; i < position.count; i++) {
    const key = positionKey(position.getX(i), position.getY(i), position.getZ(i))
    let id = welded.get(key)
    if (id === undefined) {
      id = welded.size
      welded.set(key, id)
    }
    weldIds[i] = id
  }
  const parent = new Int32Array(welded.size)
  for (let i = 0; i < parent.length; i++) parent[i] = i
  const find = (id: number) => {
    let root = id
    while (parent[root] !== root) root = parent[root]
    while (parent[id] !== id) {
      const next = parent[id]
      parent[id] = root
      id = next
    }
    return root
  }
  const union = (a: number, b: number) => {
    const rootA = find(a)
    const rootB = find(b)
    if (rootA !== rootB) parent[rootA] = rootB
  }
  for (let t = 0; t < triangleCount; t++) {
    const a = weldIds[vertexAt(t * 3)]
    const b = weldIds[vertexAt(t * 3 + 1)]
    const c = weldIds[vertexAt(t * 3 + 2)]
    union(a, b)
    union(a, c)
  }

  const triangleRoots = new Int32Array(triangleCount)
  const counts = new Map<number, number>()
  let winner = -1
  let best = 0
  for (let t = 0; t < triangleCount; t++) {
    const root = find(weldIds[vertexAt(t * 3)])
    triangleRoots[t] = root
    const count = (counts.get(root) ?? 0) + 1
    counts.set(root, count)
    if (count > best) {
      best = count
      winner = root
    }
  }

  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const remap = new Map<number, number>()
  const localIndex = (vertex: number) => {
    let mapped = remap.get(vertex)
    if (mapped === undefined) {
      mapped = remap.size
      remap.set(vertex, mapped)
      positions.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex))
      if (sourceNormal) {
        normals.push(sourceNormal.getX(vertex), sourceNormal.getY(vertex), sourceNormal.getZ(vertex))
      }
      if (sourceUv) uvs.push(sourceUv.getX(vertex), sourceUv.getY(vertex))
    }
    return mapped
  }
  for (let t = 0; t < triangleCount; t++) {
    if (triangleRoots[t] !== winner) continue
    indices.push(
      localIndex(vertexAt(t * 3)),
      localIndex(vertexAt(t * 3 + 1)),
      localIndex(vertexAt(t * 3 + 2)),
    )
  }

  const axis = principalAxis(positions)
  const rotation = new Quaternion().setFromUnitVectors(axis, new Vector3(0, 1, 0))
  const point = new Vector3()
  const normal = new Vector3()
  const min = new Vector3(Infinity, Infinity, Infinity)
  const max = new Vector3(-Infinity, -Infinity, -Infinity)
  for (let i = 0; i < positions.length; i += 3) {
    point.set(positions[i], positions[i + 1], positions[i + 2]).applyQuaternion(rotation)
    positions[i] = point.x
    positions[i + 1] = point.y
    positions[i + 2] = point.z
    min.min(point)
    max.max(point)
    if (sourceNormal) {
      normal.set(normals[i], normals[i + 1], normals[i + 2]).applyQuaternion(rotation)
      normals[i] = normal.x
      normals[i + 1] = normal.y
      normals[i + 2] = normal.z
    }
  }
  const centerX = (min.x + max.x) / 2
  const centerY = (min.y + max.y) / 2
  const centerZ = (min.z + max.z) / 2
  const height = Math.max(max.y - min.y, 1e-6)
  let radius = 0
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] - centerX
    const z = positions[i + 2] - centerZ
    radius = Math.max(radius, Math.hypot(x, z))
  }
  radius = Math.max(radius, 1e-6)
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (positions[i] - centerX) / radius
    positions[i + 1] = (positions[i + 1] - centerY) / height
    positions[i + 2] = (positions[i + 2] - centerZ) / radius
    if (sourceNormal) {
      // Inverse-transpose of the non-uniform normalisation above.
      normal
        .set(normals[i] * radius, normals[i + 1] * height, normals[i + 2] * radius)
        .normalize()
      normals[i] = normal.x
      normals[i + 1] = normal.y
      normals[i + 2] = normal.z
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  if (sourceUv) geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  if (sourceNormal) {
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  } else {
    geometry.computeVertexNormals()
  }
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function makeCasingMaterial(map: Texture | null) {
  // The sea scene is composed from custom shaders and has no three.js lights.
  // A small analytic diffuse term (active only when the parent scene is unlit)
  // keeps the metal readable there without giving it an emissive glow.
  const unlitShade = { value: 0 }
  const material = new MeshStandardMaterial({
    color: map ? 0xb8ad92 : 0x96824f,
    map,
    roughness: 0.52,
    metalness: 0.35,
    side: DoubleSide,
  })
  material.userData.unlitShade = unlitShade
  material.onBeforeCompile = (shader) => {
    shader.uniforms.casingUnlitShade = unlitShade
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float casingUnlitShade;')
      .replace(
        'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
        `vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
         float casingFacing = max(dot(normal, normalize(vec3(-0.35, 0.55, 0.75))), 0.0);
         float casingRim = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 2.0);
         outgoingLight += diffuseColor.rgb * casingUnlitShade * (0.52 + 0.7 * casingFacing + 0.14 * casingRim);`,
      )
  }
  material.customProgramCacheKey = () => 'casing-brass-shade'
  return material
}

// One instanced draw keeps the small brass cartridges readable without
// burdening the scene with hundreds of individual meshes.
export class Casings {
  readonly group = new Group()
  private readonly mesh: InstancedMesh
  private readonly dummy = new Object3D()
  private sceneLit: boolean | null = null

  constructor() {
    this.mesh = new InstancedMesh(
      new CylinderGeometry(0.82, 1, 1, 8, 1),
      makeCasingMaterial(null),
      MAX_CASINGS,
    )
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    this.group.add(this.mesh)
    if (typeof document !== 'undefined') void this.loadModel()
  }

  private async loadModel() {
    try {
      const gltf = await new GLTFLoader().loadAsync(
        new URL(CASING_MODEL_PATH, document.baseURI).href,
      )
      gltf.scene.updateMatrixWorld(true)
      const meshes: Mesh[] = []
      gltf.scene.traverse((node) => {
        if (node instanceof Mesh) meshes.push(node)
      })
      const mesh = meshes[0]
      if (!mesh) throw new Error('Bullet casing model has no mesh')
      const baked = mesh.geometry.clone()
      baked.applyMatrix4(mesh.matrixWorld)
      const geometry = extractCasingGeometry(baked)
      baked.dispose()
      const sourceMaterial = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
      const map = 'map' in sourceMaterial ? ((sourceMaterial as MeshStandardMaterial).map ?? null) : null
      const material = makeCasingMaterial(map)
      this.applyLighting(material)
      const previousGeometry = this.mesh.geometry
      const previousMaterial = this.mesh.material as MeshStandardMaterial
      this.mesh.geometry = geometry
      this.mesh.material = material
      previousGeometry.dispose()
      previousMaterial.dispose()
      sourceMaterial.dispose()
    } catch (error) {
      console.error(`Unable to load bullet casing model: ${CASING_MODEL_PATH}`, error)
    }
  }

  clear() {
    this.mesh.count = 0
  }

  private applyLighting(material: MeshStandardMaterial) {
    if (this.sceneLit === null) return
    const shade = material.userData.unlitShade as { value: number } | undefined
    if (shade) shade.value = this.sceneLit ? 0 : 1
  }

  private syncLighting() {
    const scene = this.group.parent
    if (!scene) return
    if (this.sceneLit === null) {
      let lit = false
      scene.traverse((node) => {
        if ((node as { isLight?: boolean }).isLight) lit = true
      })
      this.sceneLit = lit
    }
    this.applyLighting(this.mesh.material as MeshStandardMaterial)
  }

  update(casings: SpentCasing[]) {
    this.syncLighting()
    const count = Math.min(MAX_CASINGS, casings.length)
    const offset = casings.length - count
    for (let i = 0; i < count; i++) {
      const casing = casings[offset + i]
      this.dummy.position.set(casing.x, casing.y, casing.z)
      this.dummy.rotation.set(casing.phaseX, casing.phaseY, casing.phaseZ)
      this.dummy.scale.set(casing.radius, casing.length, casing.radius)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.mesh.count = count
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
