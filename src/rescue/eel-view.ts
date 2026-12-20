import {
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import type { World } from '../render/world.ts'
import type { Sea } from '../ocean/spectrum.ts'
import { Eels } from './eels.ts'

const TAU = Math.PI * 2

/** Procedural giant-moray silhouette with a tapered, articulated body and recognizable head. */
export function makeEels(_world: World, eels: Eels) {
  const group = new Group()
  const bodyMaterial = new MeshStandardMaterial({
    color: eels.style === 'monster' ? 0x345b42 : 0x75533a,
    roughness: 0.78,
    emissive: eels.style === 'monster' ? 0x102515 : 0x080401,
  })
  const undersideMaterial = new MeshStandardMaterial({ color: 0xc0aa7c, roughness: 0.88 })
  const mouthMaterial = new MeshStandardMaterial({ color: 0x241517, roughness: 0.8 })
  const eyeMaterial = new MeshStandardMaterial({ color: 0xf3bd48, emissive: 0x271500, roughness: 0.28 })
  const pupilMaterial = new MeshStandardMaterial({ color: 0x090a0a, roughness: 0.2 })
  const finMaterial = new MeshStandardMaterial({ color: eels.style === 'monster' ? 0x496b45 : 0x8e6a42, roughness: 0.85, side: DoubleSide })
  const bodyGeometry: BufferGeometry = new SphereGeometry(1, 14, 10)
  const views: { root: Group; body: Mesh[]; id: number; head: Group }[] = []

  const create = (id: number) => {
    const root = new Group()
    const head = new Group()
    const body: Mesh[] = []
    // Eel local forward is -Z. The trunk is thick behind the head and tapers steadily to its tail.
    const count = 17
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1)
      const radius = 0.82 * Math.pow(1 - t, 0.72) + 0.045
      const segment = new Mesh(bodyGeometry, bodyMaterial)
      segment.scale.set(radius, radius * 0.82, 0.9)
      segment.position.z = 1.15 + t * 12.4
      root.add(segment)
      body.push(segment)
    }

    const skull = new Mesh(new SphereGeometry(1, 18, 12), bodyMaterial)
    skull.scale.set(0.72, 0.58, 1.35)
    skull.position.z = -0.05
    head.add(skull)
    // Long, slightly open moray jaws; the lower jaw has a pale underside.
    const jaw = new Mesh(new CylinderGeometry(0.28, 0.43, 1.55, 12), mouthMaterial)
    jaw.rotation.x = Math.PI / 2
    jaw.position.set(0, -0.32, -1.13)
    jaw.scale.set(1, 0.72, 1)
    head.add(jaw)
    const lowerJaw = new Mesh(new CylinderGeometry(0.3, 0.42, 1.48, 12), undersideMaterial)
    lowerJaw.rotation.x = Math.PI / 2
    lowerJaw.position.set(0, -0.55, -1.16)
    lowerJaw.scale.set(1, 0.58, 1)
    head.add(lowerJaw)
    // Two raised eyes and dark slit pupils, visible from the chase camera.
    for (const side of [-1, 1]) {
      const eye = new Mesh(new SphereGeometry(0.13, 12, 8), eyeMaterial)
      eye.position.set(side * 0.54, 0.29, -0.42)
      head.add(eye)
      const pupil = new Mesh(new SphereGeometry(0.065, 10, 8), pupilMaterial)
      pupil.position.set(side * 0.61, 0.29, -0.49)
      head.add(pupil)
    }
    // Continuous low dorsal fin, highest on the rear half and narrowing toward the tail.
    const finPoints: Vector3[] = []
    for (let i = 0; i <= 30; i++) {
      const t = i / 30
      const z = 0.55 + t * 13.2
      const rise = 0.38 * Math.sin(Math.PI * Math.pow(t, 0.82)) * (1 - 0.38 * t)
      finPoints.push(new Vector3(0, rise, z))
    }
    const finCurve = new CatmullRomCurve3(finPoints)
    const finGeometry = new TubeGeometry(finCurve, 48, 0.095, 5, false)
    const fin = new Mesh(finGeometry, finMaterial)
    root.add(fin)

    root.add(head)
    group.add(root)
    views.push({ root, body, id, head })
  }
  for (const eel of eels.eels) create(eel.id)

  return {
    group,
    impact(_x: number, _y: number, _z: number, _killed: boolean) {},
    update(sea: Sea, time: number, _dt: number) {
      while (views.length < eels.eels.length) create(eels.eels[views.length].id)
      for (const eel of eels.eels) {
        const view = views.find((candidate) => candidate.id === eel.id)!
        view.root.visible = eel.state !== 'gone'
        if (!view.root.visible) continue
        view.root.position.set(eel.x, sea.height(eel.x, eel.z) - 0.12, eel.z)
        view.root.rotation.set(0, -eel.heading, eel.state === 'dead' ? 0.72 : 0)
        view.head.rotation.y = eel.state === 'attack' ? Math.sin(time * 7 + eel.id) * 0.08 : 0
        view.body.forEach((segment, index) => {
          const t = index / (view.body.length - 1)
          const wave = time * 2.1 - t * TAU * 1.5 + eel.id * 0.8
          segment.position.x = Math.sin(wave) * (0.08 + t * 0.7)
          segment.position.y = -0.04 + Math.sin(wave - 0.7) * (0.045 + t * 0.16)
          segment.rotation.y = Math.cos(wave) * (0.025 + t * 0.08)
        })
        const flash = eel.hitFlash > 0
        bodyMaterial.emissive.setHex(flash ? 0x8c2520 : eels.style === 'monster' ? 0x102515 : 0x080401)
      }
    },
  }
}
