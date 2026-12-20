import { Group, Mesh, MeshBasicMaterial, SphereGeometry, type Quaternion, type Vector3 } from 'three'

type SmokeSource = {
  damage: number
  kind: string
  position: Vector3
  attitude: Quaternion
}

/** Small drifting dark plume shown once a craft has sustained visible damage. */
export class DamageSmoke {
  readonly group = new Group()
  private readonly puffs: Mesh[] = []
  private readonly geometry = new SphereGeometry(0.28, 8, 6)
  private readonly material = new MeshBasicMaterial({ color: 0x343638, transparent: true, opacity: 0.44, depthWrite: false })
  private time = 0

  constructor() {
    for (let i = 0; i < 8; i++) {
      const puff = new Mesh(this.geometry, this.material)
      puff.visible = false
      this.group.add(puff)
      this.puffs.push(puff)
    }
  }

  update(craft: SmokeSource, time: number, dt: number) {
    const visible = 'damage' in craft && craft.damage > 0.3
    this.group.visible = visible
    if (!visible) return
    this.time += dt
    const isHeli = craft.kind === 'helicopter'
    const isLand = craft.kind === 'land-vehicle'
    const originY = isHeli ? 1.7 : 1.35
    const originZ = isHeli ? 0.8 : isLand ? -1.35 : 1.1
    this.group.position.copy(craft.position)
    this.group.quaternion.copy(craft.attitude)
    this.puffs.forEach((puff, index) => {
      const phase = ((this.time * 0.72 + index / this.puffs.length) % 1 + 1) % 1
      const size = 0.35 + phase * 1.55
      puff.visible = true
      puff.position.set(
        Math.sin(time * 1.4 + index * 2.1) * (0.18 + phase * 0.3),
        originY + phase * 1.9,
        originZ + Math.cos(time + index) * 0.12,
      )
      puff.scale.set(size, size * 0.84, size)
      puff.material = this.material
      this.material.opacity = 0.38 * (1 - phase * 0.55)
    })
  }
}
