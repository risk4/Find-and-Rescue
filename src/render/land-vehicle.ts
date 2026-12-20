import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three'
import type { LandVehicle, LandVehicleModel } from '../simulation/land-vehicle.ts'
import { groundHeight } from '../simulation/terrain.ts'

const palette: Record<LandVehicleModel, number> = {
  f150: 0xb9c2c4,
  humvee: 0x586349,
  bmp3: 0x536146,
  'lynx-kf41': 0x5b6747,
  'm2-bradley': 0x4f5b3e,
}

export function makeLandVehicle(model: LandVehicleModel) {
  const group = new Group()
  const paint = new MeshStandardMaterial({ color: palette[model], roughness: 0.82, metalness: 0.16 })
  const glass = new MeshStandardMaterial({ color: 0x294453, roughness: 0.28, metalness: 0.12 })
  const rubber = new MeshStandardMaterial({ color: 0x171a18, roughness: 0.95 })
  const bodyLength = model === 'f150' ? 4.9 : 5.8
  const width = model === 'f150' ? 2.05 : 2.8
  const body = new Mesh(new BoxGeometry(width, 1.05, bodyLength), paint)
  body.position.y = 1.05
  group.add(body)
  const cabin = new Mesh(new BoxGeometry(width * 0.78, 0.8, bodyLength * 0.42), glass)
  cabin.position.set(0, 1.88, -0.05)
  group.add(cabin)
  if (model === 'f150') {
    const bed = new Mesh(new BoxGeometry(width * 0.82, 0.35, 1.35), paint)
    bed.position.set(0, 1.64, 1.45)
    group.add(bed)
  } else {
    const turret = new Mesh(new CylinderGeometry(0.7, 0.92, 0.45, 10), paint)
    turret.position.set(0, 1.85, -0.2)
    group.add(turret)
    const barrel = new Mesh(new CylinderGeometry(0.08, 0.11, 2.1, 8), paint)
    barrel.rotation.x = Math.PI / 2
    barrel.position.set(0, 2.02, -1.38)
    group.add(barrel)
  }
  const wheelGeometry = new CylinderGeometry(0.48, 0.48, 0.34, 12)
  for (const x of [-width * 0.53, width * 0.53]) {
    for (const z of [-bodyLength * 0.32, bodyLength * 0.32]) {
      const wheel = new Mesh(wheelGeometry, rubber)
      wheel.rotation.z = Math.PI / 2
      wheel.position.set(x, 0.56, z)
      group.add(wheel)
    }
  }
  const lamps = new Mesh(new SphereGeometry(0.12, 8, 6), new MeshStandardMaterial({ color: 0xffd68a, emissive: 0x5a3510 }))
  for (const x of [-width * 0.34, width * 0.34]) {
    const lamp = lamps.clone()
    lamp.position.set(x, 1.18, -bodyLength / 2 - 0.02)
    group.add(lamp)
  }
  return {
    group,
    update(vehicle: LandVehicle) {
      const { heading } = vehicle
      const { x, z } = vehicle.position
      const y = groundHeight(x, z)
      // Sample the trail ahead, behind and to both sides so the truck follows
      // the rolling forest floor instead of hovering on a flat plane.
      const fx = Math.sin(heading) * 2.2
      const fz = -Math.cos(heading) * 2.2
      const rx = Math.cos(heading) * width * 0.5
      const rz = Math.sin(heading) * width * 0.5
      const pitch = Math.atan2(groundHeight(x + fx, z + fz) - groundHeight(x - fx, z - fz), 4.4)
      const roll = Math.atan2(groundHeight(x + rx, z + rz) - groundHeight(x - rx, z - rz), width)
      group.position.set(x, y, z)
      group.rotation.set(pitch, -heading, roll, 'YXZ')
    },
  }
}
