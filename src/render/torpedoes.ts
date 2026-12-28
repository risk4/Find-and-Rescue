import {
  Box3,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
  type MeshStandardMaterial,
  type Object3D,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Torpedo } from '../simulation/torpedoes.ts'

export const TORPEDO_MODEL_PATH = 'models/others/mkxii_torpedo.glb'
/** Close to the real 18-inch Mk XII proportions (about 5 m long, 0.45 m across). */
const TORPEDO_LENGTH = 5.1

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

// The sea scene uses custom ocean shaders and no Three.js lights, so imported
// PBR materials would render black. Add an analytic key light and metallic
// highlight in view space instead of flattening the model to an unlit decal.
function addTorpedoShading(root: Object3D) {
  const seen = new Set<MeshStandardMaterial>()
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const materials = Array.isArray(node.material) ? node.material : [node.material]
    for (const material of materials) {
      const standard = material as MeshStandardMaterial
      if (!standard.isMeshStandardMaterial || seen.has(standard)) continue
      seen.add(standard)
      standard.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
          `vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
           vec3 torpedoLight = normalize(vec3(-0.35, 0.62, 0.70));
           float torpedoNdl = max(dot(normal, torpedoLight), 0.0);
           vec3 torpedoView = normalize(vViewPosition);
           float torpedoRim = pow(1.0 - max(dot(normal, torpedoView), 0.0), 3.0);
           vec3 torpedoHalf = normalize(torpedoLight + torpedoView);
           float torpedoPower = mix(96.0, 12.0, roughnessFactor);
           float torpedoSpec = pow(max(dot(normal, torpedoHalf), 0.0), torpedoPower);
           vec3 torpedoLighting = diffuseColor.rgb * (0.28 + 0.85 * torpedoNdl);
           vec3 torpedoHighlight = mix(vec3(0.28), diffuseColor.rgb, metalnessFactor)
             * torpedoSpec * (1.35 - 0.65 * roughnessFactor);
           outgoingLight += torpedoLighting + torpedoHighlight + vec3(0.03, 0.09, 0.12) * torpedoRim;`,
        )
      }
      standard.customProgramCacheKey = () => 'torpedo-metal-shading'
      standard.needsUpdate = true
    }
  })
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
      addTorpedoShading(gltf.scene)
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
    // The wrapper carries the live position/orientation; the normalized model
    // stays a child so setting quaternion on the wrapper never erases its axis fix.
    const marker = new Group()
    if (this.template) {
      marker.add(this.template.clone(true))
    } else {
      const mesh = new Mesh(this.geometry, this.material)
      mesh.scale.set(0.85, 0.85, 4.8)
      marker.add(mesh)
    }
    return marker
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
