import {
  AdditiveBlending,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three'
import type { TowMissile } from '../simulation/land-vehicle.ts'

const forward = new Vector3(0, 0, 1)
const direction = new Vector3()

/**
 * BGM-71 TOW missiles in flight: a slim tube with a bright warhead nose and an
 * additive exhaust glow. Pooled meshes keep launches allocation-free.
 */
export class TowMissileView {
  readonly group = new Group()
  private readonly markers: Object3D[] = []
  private readonly bodyGeometry: CylinderGeometry
  private readonly noseGeometry: ConeGeometry
  private readonly glowGeometry: SphereGeometry
  private readonly bodyMaterial = new MeshBasicMaterial({ color: 0x4c5a44 })
  private readonly noseMaterial = new MeshBasicMaterial({ color: 0x8c3a2a })
  private readonly glowMaterial: MeshBasicMaterial

  constructor() {
    this.bodyGeometry = new CylinderGeometry(0.085, 0.085, 1.3, 8)
    this.bodyGeometry.rotateX(Math.PI / 2)
    this.noseGeometry = new ConeGeometry(0.085, 0.28, 8)
    this.noseGeometry.rotateX(Math.PI / 2)
    this.glowGeometry = new SphereGeometry(0.2, 8, 6)
    this.glowMaterial = new MeshBasicMaterial({
      color: 0xffb45c,
      toneMapped: false,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    this.glowMaterial.color.setRGB(3.2, 1.9, 0.7)
  }

  private createMarker(): Object3D {
    const marker = new Group()
    const body = new Mesh(this.bodyGeometry, this.bodyMaterial)
    marker.add(body)
    const nose = new Mesh(this.noseGeometry, this.noseMaterial)
    nose.position.z = 0.79
    marker.add(nose)
    const glow = new Mesh(this.glowGeometry, this.glowMaterial)
    glow.position.z = -0.92
    marker.add(glow)
    return marker
  }

  update(shots: readonly TowMissile[]) {
    while (this.markers.length < shots.length) {
      const marker = this.createMarker()
      this.group.add(marker)
      this.markers.push(marker)
    }
    for (let i = 0; i < this.markers.length; i++) {
      const marker = this.markers[i]
      if (i >= shots.length) {
        marker.visible = false
        continue
      }
      const shot = shots[i]
      marker.visible = true
      marker.position.set(shot.x, shot.y, shot.z)
      direction.set(shot.vx, shot.vy, shot.vz)
      if (direction.lengthSq() > 1e-6) {
        direction.normalize()
        marker.quaternion.setFromUnitVectors(forward, direction)
      }
    }
  }
}
