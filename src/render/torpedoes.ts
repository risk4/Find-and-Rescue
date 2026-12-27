import { Box3, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Torpedo } from '../simulation/torpedoes.ts'
import { useUnlitAssetMaterials } from '../rescue/ocean-threat-models.ts'

export const TORPEDO_MODEL_PATH = 'models/others/mkxii_torpedo.glb'
const TORPEDO_LENGTH = 4.5

const forward = new Vector3(0, 0, 1)
const direction = new Vector3()

/**
 * Centers an imported torpedo, puts its long axis on +Z (the simulation's
 * forward direction) and normalises its length to a real torpedo's proportions.
 */
export function orientTorpedo(source: Object3D, targetLength = TORPEDO_LENGTH) {
  source.updateMatrixWorld(true)
  const bounds = new Box3().setFromObject(source)
  const size = bounds.getSize(new Vector3())
  const longest = Math.max(size.x, size.y, size.z)
  if (!Number.isFinite(longest) || longest < 0.01) {
    throw new Error('Invalid torpedo model bounds')
  }
  const center = bounds.getCenter(new Vector3())
  source.position.sub(center)

  const oriented = new Group()
  if (size.x >= size.y && size.x >= size.z) {
    // +X -> +Z
    oriented.rotation.y = -Math.PI / 2
  } else if (size.y > size.x && size.y > size.z) {
    // +Y -> +Z
    oriented.rotation.x = Math.PI / 2
  }
  oriented.scale.setScalar(targetLength / longest)
  oriented.add(source)
  return oriented
}

/** MK XII torpedo models with lightweight fallback markers until the GLB loads. */
export class TorpedoView {
  readonly group = new Group()
  private readonly meshes: Object3D[] = []
  private readonly geometry = new SphereGeometry(0.22, 8, 6)
  private readonly material = new MeshBasicMaterial({ color: 0x72eaff, toneMapped: false })
  private template: Object3D | null = null

  constructor() {
    if (typeof document !== 'undefined') void this.loadModel()
  }

  private async loadModel() {
    try {
      const gltf = await new GLTFLoader().loadAsync(
        new URL(TORPEDO_MODEL_PATH, document.baseURI).href,
      )
      useUnlitAssetMaterials(gltf.scene)
      const model = orientTorpedo(gltf.scene)
      model.name = 'torpedo-glb'
      this.template = model
      for (const mesh of this.meshes) this.group.remove(mesh)
      this.meshes.length = 0
      this.geometry.dispose()
      this.material.dispose()
    } catch (error) {
      console.error(`Unable to load torpedo model: ${TORPEDO_MODEL_PATH}`, error)
    }
  }

  private createMarker(): Object3D {
    if (this.template) return this.template.clone(true)
    const mesh = new Mesh(this.geometry, this.material)
    mesh.scale.set(0.85, 0.85, 4.8)
    return mesh
  }

  update(shots: readonly Torpedo[]) {
    while (this.meshes.length < shots.length) {
      const mesh = this.createMarker()
      this.group.add(mesh)
      this.meshes.push(mesh)
    }
    for (let i = 0; i < this.meshes.length; i++) {
      const mesh = this.meshes[i]
      if (i >= shots.length) { mesh.visible = false; continue }
      const shot = shots[i]
      mesh.visible = true
      mesh.position.set(shot.x, shot.y, shot.z)
      direction.set(shot.vx, shot.vy, shot.vz).normalize()
      mesh.quaternion.setFromUnitVectors(forward, direction)
    }
  }
}
