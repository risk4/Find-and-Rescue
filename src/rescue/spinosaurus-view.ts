import {
  AnimationMixer,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  type BufferGeometry,
} from 'three'
import { loadOceanThreatModel, scaleOceanThreatModel } from './ocean-threat-models.ts'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { Yard, type Finish } from '../boat/yard.ts'
import { finishMaterial } from '../helicopter/helicopter.ts'
import type { World } from '../render/world.ts'
import type { Sea } from '../ocean/spectrum.ts'
import { clamp, TAU } from '../simulation/math.ts'
import { spinosaurusLift, type Spinosaurus, type Spinosauruses } from './spinosauruses.ts'
import {
  spinosaurusEye,
  spinosaurusSailProfile,
  spinosaurusSections,
  spinosaurusTailPivot,
  spinosaurusTailSections,
  type SpinosaurusSection,
} from './spinosaurus-shape.ts'

const skin: Finish = [0x3d4a3d, 0.5, 0.1, 0.05]
const belly: Finish = [0x98957b, 0.62, 0.04, 0.03]
const sail: Finish = [0xa24a2d, 0.5, 0.08, 0.05]
const sailBone: Finish = [0x512f25, 0.58, 0.04]
const claw: Finish = [0x1b1c1b, 0.48, 0.16]
const tooth: Finish = [0xd8d0b8, 0.45, 0.1]
const dark: Finish = [0x080b0c, 0.7, 0.02]

const RING = 16

// A cross-section that is broad and flat along the flanks, narrows into a
// dorsal ridge, and carries a fuller belly underneath. This keeps the loft
// from reading as a row of inflated ellipsoids.
function sectionPoint(
  section: SpinosaurusSection,
  angle: number,
): [number, number, number] {
  const sine = Math.sin(angle)
  const cosine = Math.cos(angle)
  return [
    cosine * section.width * (1 - 0.12 * Math.max(0, sine)),
    section.y + sine * section.height * (sine < 0 ? 1.04 : 0.98),
    section.z,
  ]
}

function fullLoft(
  yard: Yard,
  sections: SpinosaurusSection[],
  finish: Finish,
  ring: number,
) {
  const rows = sections.map((section) => {
    const row: [number, number, number][] = []
    for (let j = 0; j < ring; j++) {
      row.push(sectionPoint(section, (j / ring) * TAU))
    }
    return row
  })
  yard.loft(rows, finish, true)
}

// The pale underside follows the lower half of the same sections, slightly
// offset so it never z-fights with the main body.
function bellyLoft(
  yard: Yard,
  sections: SpinosaurusSection[],
  finish: Finish,
) {
  const rows = sections.map((section) => {
    const row: [number, number, number][] = []
    for (let j = 0; j < 8; j++) {
      const angle = Math.PI + (j / 7) * Math.PI
      const [x, y, z] = sectionPoint(section, angle)
      row.push([x * 1.015, section.y + (y - section.y) * 1.018, z])
    }
    return row
  })
  yard.loft(rows, finish, false)
}

function bodyGeometry() {
  const yard = new Yard()
  fullLoft(yard, spinosaurusSections, skin, RING)
  bellyLoft(yard, spinosaurusSections, belly)

  // Uneven, backward-sloping neural-spine sail, seated into the dorsal ridge.
  // The tapered outline and bone struts avoid an inflated, toy-like profile.
  yard.extrude(
    spinosaurusSailProfile,
    -0.11,
    0.11,
    (u, v, w) => [w, v, u],
    sail,
  )
  for (const side of [-1, 1]) {
    for (const [z, top] of [
      [-1.7, 1.2],
      [-1.2, 1.92],
      [-0.5, 2.3],
      [0.15, 2.43],
      [0.75, 2.34],
      [1.35, 2.02],
      [1.8, 1.46],
    ] as [number, number][]) {
      yard.rod([side * 0.12, 0.8, z], [side * 0.12, top - 0.04, z], 0.05, sailBone, 0.025, 6)
    }
  }

  // Eyes, brow ridges, nostrils, snout teeth and a dark mouth line.
  for (const side of [-1, 1]) {
    yard.sphere(
      [side * spinosaurusEye.x, spinosaurusEye.y, spinosaurusEye.z],
      [0.06, 0.05, 0.07],
      dark,
    )
    yard.rod(
      [side * 0.24, 1.24, -4.32],
      [side * 0.38, 1.18, -4.05],
      0.035,
      skin,
      0.018,
      5,
    )
    yard.sphere([side * 0.09, 1.1, -5.3], [0.022, 0.016, 0.035], dark)
    for (let i = 0; i < 6; i++) {
      const z = -5.05 + i * 0.14
      yard.rod(
        [side * (0.22 + i * 0.014), 1.0 - i * 0.01, z],
        [side * (0.23 + i * 0.014), 0.86 - i * 0.008, z - 0.025],
        0.02,
        tooth,
        0.005,
        5,
      )
    }
  }
  yard.rod([0, 0.92, -5.2], [0, 0.96, -4.15], 0.022, dark)
  yard.rod([0, 1.12, -5.1], [0, 1.22, -4.2], 0.03, skin, 0.015, 5)

  // Arms held forward, ending in three hooked claws on each hand. The claws
  // break the surface while the shoulders stay submerged.
  for (const side of [-1, 1]) {
    yard.rod([side * 0.72, 0.38, -1.72], [side * 0.98, 0.12, -2.2], 0.16, skin, 0.11, 8)
    yard.rod([side * 0.98, 0.12, -2.2], [side * 1.12, 0.06, -2.55], 0.1, skin, 0.07, 8)
    for (let i = -1; i <= 1; i++) {
      yard.rod(
        [side * 1.12, 0.06, -2.55],
        [side * (1.12 + i * 0.1), 0.0, -2.8 + Math.abs(i) * 0.08],
        0.05,
        claw,
        0.012,
        5,
      )
    }
    // Hips ride low; only the top of each thigh shows above the waterline.
    yard.sphere([side * 0.8, 0.02, 0.9], [0.42, 0.5, 0.64], skin)
  }
  return yard.finish()
}

function tailGeometry() {
  const yard = new Yard()
  fullLoft(yard, spinosaurusTailSections, skin, 14)
  bellyLoft(yard, spinosaurusTailSections, belly)
  // A low ridge along the paddle tail catches the light when it breaks the surface.
  yard.rod([0, 0.68, 0.25], [0, 0.06, 3.1], 0.03, skin, 0.012, 5)
  return yard.finish()
}

type Burst = {
  mesh: Mesh<BufferGeometry, MeshBasicMaterial>
  age: number
  life: number
  large: boolean
}

type View = {
  group: Group
  procedural: Group
  imported: Group | null
  mixer: AnimationMixer | null
  tail: Mesh
  id: number
  pitch: number
  roll: number
  lastHeading: number
  wakeTimer: number
  wakeSide: boolean
}

/** Procedural Spinosaurus bodies, swaying tails and impact feedback. */
export function makeSpinosauruses(world: World, spinosauruses: Spinosauruses) {
  const group = new Group()
  const bodyGeometryShared = bodyGeometry()
  const tailGeometryShared = tailGeometry()
  const material = finishMaterial(world)
  material.side = DoubleSide
  const makeView = (spinosaurus: Spinosaurus): View => {
    const spinosaurusGroup = new Group()
    const procedural = new Group()
    const body = new Mesh(bodyGeometryShared, material)
    const tail = new Mesh(tailGeometryShared, material)
    body.frustumCulled = false
    tail.frustumCulled = false
    tail.position.z = spinosaurusTailPivot
    procedural.add(body, tail)
    spinosaurusGroup.add(procedural)
    group.add(spinosaurusGroup)
    return {
      group: spinosaurusGroup,
      procedural,
      imported: null,
      mixer: null,
      tail,
      id: spinosaurus.id,
      pitch: 0,
      roll: 0,
      lastHeading: spinosaurus.heading,
      wakeTimer: 0.35 + spinosaurus.id * 0.19,
      wakeSide: true,
    }
  }
  const views: View[] = spinosauruses.spinosauruses.map(makeView)
  const modelReady = loadOceanThreatModel('spinosaurus').then((model) => {
    if (!model) return
    const modelScale = scaleOceanThreatModel(model, 13.5)
    // The low-slung model stands belly-deep in the water: sink the legs, belly
    // and lower tail so the surface cuts across the torso while the back, sail,
    // neck and head stay visible as it swims.
    const swimDepth = model.size.y * modelScale * 0.24
    for (const view of views) {
      const imported = cloneSkinned(model.root) as Group
      imported.position.y = -swimDepth
      const mixer = model.clips.length ? new AnimationMixer(imported) : null
      const clip = model.clips.find((entry) => entry.name.toLowerCase().includes('armature')) ?? model.clips[0]
      if (mixer && clip) mixer.clipAction(clip).play()
      view.group.add(imported)
      view.imported = imported
      view.mixer = mixer
      view.procedural.visible = false
    }
    return model
  })
  const burstGeometry = new SphereGeometry(1, 8, 6)
  const bursts: Burst[] = []

  return {
    group,
    modelReady,
    impact(x: number, y: number, z: number, large = false) {
      const burstMaterial = new MeshBasicMaterial({
        color: large ? 0x7f1019 : 0xa51d27,
        toneMapped: false,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      })
      const mesh = new Mesh(burstGeometry, burstMaterial)
      mesh.position.set(x, y, z)
      mesh.scale.setScalar(0.08)
      mesh.renderOrder = 5
      group.add(mesh)
      bursts.push({ mesh, age: 0, life: large ? 0.85 : 0.48, large })
    },
    update(
      sea: Sea,
      time: number,
      dt: number,
      splash?: (x: number, y: number, z: number, width: number) => void,
    ) {
      while (views.length < spinosauruses.spinosauruses.length) {
        views.push(makeView(spinosauruses.spinosauruses[views.length]))
      }
      spinosauruses.spinosauruses.forEach((spinosaurus, index) => {
        const view = views[index]
        if (spinosaurus.state === 'gone') {
          view.group.visible = false
          return
        }
        view.group.visible = true
        const { x, z, heading, state } = spinosaurus
        const water = spinosaurus.heave + spinosaurusLift(spinosaurus)
        if (dt > 0) {
          // Sample the wave slope along and across the body so pitch and roll
          // follow the sea rather than bobbing on an independent sine wave.
          const sample = 3.2
          const fx = Math.sin(heading)
          const fz = -Math.cos(heading)
          const sx = Math.cos(heading)
          const sz = Math.sin(heading)
          const wavePitch = Math.atan2(
            sea.height(x + fx * sample, z + fz * sample) -
              sea.height(x - fx * sample, z - fz * sample),
            sample * 2,
          )
          const waveRoll = Math.atan2(
            sea.height(x + sx * sample, z + sz * sample) -
              sea.height(x - sx * sample, z - sz * sample),
            sample * 2,
          )
          // Bank slightly into a turn; a large swimmer leans rather than skids.
          const turn =
            Math.atan2(
              Math.sin(heading - view.lastHeading),
              Math.cos(heading - view.lastHeading),
            ) / Math.max(dt, 0.001)
          const bank = clamp(-turn * 0.05, -0.14, 0.14)
          const settle = 1 - Math.exp(-6 * dt)
          view.pitch += (wavePitch - view.pitch) * settle
          view.roll += (waveRoll + bank - view.roll) * settle
        }
        view.lastHeading = heading

        const speed = state === 'dead' ? 0 : spinosaurus.speed
        const beat = time * (2.4 + speed * 0.18) + view.id * 1.4
        const sway =
          state === 'dead'
            ? 0
            : (0.16 + Math.min(0.18, speed * 0.012)) * Math.sin(beat)
        view.tail.rotation.y = sway
        const bodyYaw = state === 'dead' ? 0 : Math.sin(beat - 0.6) * 0.02

        let pitch = view.pitch
        let roll = view.roll
        if (state === 'charge') pitch -= 0.05
        if (state === 'dead') {
          pitch = 0.1
          roll = 0.95
        }
        view.group.position.set(x, water, z)
        view.group.rotation.set(pitch, -heading + bodyYaw, roll, 'YXZ')
        view.mixer?.update(dt)
        if (view.imported && state === 'dead') view.imported.rotation.z = Math.min(Math.PI / 2, Math.max(0, spinosaurus.deadTime * 0.4))

        if (splash && dt > 0 && (state === 'swim' || state === 'charge')) {
          view.wakeTimer -= dt
          if (view.wakeTimer <= 0) {
            view.wakeTimer = state === 'charge' ? 0.24 : 0.44
            view.wakeSide = !view.wakeSide
            // Alternate small bow and tail splashes to sell the swimming body.
            const reach = view.wakeSide ? 2.9 : -3.4
            const px = x + Math.sin(heading) * reach
            const pz = z - Math.cos(heading) * reach
            splash(px, sea.height(px, pz), pz, state === 'charge' ? 0.1 : 0.06)
          }
        }
      })

      for (let i = bursts.length - 1; i >= 0; i--) {
        const burst = bursts[i]
        burst.age += Math.max(0, dt)
        const progress = burst.age / burst.life
        if (progress >= 1) {
          group.remove(burst.mesh)
          burst.mesh.material.dispose()
          bursts.splice(i, 1)
          continue
        }
        const size = (0.14 + progress * (burst.large ? 1.7 : 0.95)) * (burst.large ? 1.1 : 1)
        burst.mesh.scale.set(size, size * 0.72, size)
        burst.mesh.material.opacity = (1 - progress) * 0.78
      }
    },
  }
}
