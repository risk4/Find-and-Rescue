import { Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three'
import type { Torpedo } from '../simulation/torpedoes.ts'

const forward = new Vector3(0, 0, 1)
const direction = new Vector3()

/** Small emissive torpedo markers; the live count is bounded by firing cadence. */
export class TorpedoView {
  readonly group = new Group()
  private readonly meshes: Mesh[] = []
  private readonly geometry = new SphereGeometry(0.22, 8, 6)
  private readonly material = new MeshBasicMaterial({ color: 0x72eaff, toneMapped: false })

  update(shots: readonly Torpedo[]) {
    while (this.meshes.length < shots.length) {
      const mesh = new Mesh(this.geometry, this.material)
      mesh.scale.set(0.85, 0.85, 4.8)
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
