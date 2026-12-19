import {
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
} from 'three'
import { MAX_CASINGS, type SpentCasing } from '../simulation/guns.ts'

// One instanced draw keeps the small brass cartridges readable without
// burdening the scene with hundreds of individual meshes.
export class Casings {
  readonly group = new Group()
  private readonly mesh: InstancedMesh
  private readonly dummy = new Object3D()

  constructor() {
    const material = new MeshBasicMaterial({
      color: 0xd6a13c,
      toneMapped: false,
    })
    // Slightly beyond the real cartridge dimensions so the 7.62 mm case is
    // still legible at the normal chase-camera distance.
    material.color.setRGB(1.62, 1.02, 0.22)
    this.mesh = new InstancedMesh(new CylinderGeometry(0.82, 1, 1, 8, 1), material, MAX_CASINGS)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    this.group.add(this.mesh)
  }

  clear() {
    this.mesh.count = 0
  }

  update(casings: SpentCasing[]) {
    const count = Math.min(MAX_CASINGS, casings.length)
    const offset = casings.length - count
    for (let i = 0; i < count; i++) {
      const casing = casings[offset + i]
      this.dummy.position.set(casing.x, casing.y, casing.z)
      this.dummy.rotation.set(
        casing.phaseX + casing.age * casing.spinX,
        casing.phaseY + casing.age * casing.spinY,
        casing.phaseZ + casing.age * casing.spinZ,
      )
      this.dummy.scale.set(casing.radius, casing.length, casing.radius)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.mesh.count = count
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
