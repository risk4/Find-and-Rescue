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
import { clamp, TAU } from '../simulation/math.ts'
import type { Pterosaur, Pterosaurs } from './pterosaurs.ts'
import {
  PTEROSAUR_WING_FLAP,
  PTEROSAUR_WING_PIVOT,
  pterosaurCrestProfile,
  pterosaurEye,
  pterosaurKeelProfile,
  pterosaurSections,
  pterosaurWingProfile,
  type PterosaurSection,
} from './pterosaur-shape.ts'

const hide: Finish = [0x4a4b42, 0.64, 0.08, 0.025]
const underbelly: Finish = [0x958873, 0.69, 0.025, 0.015]
const membrane: Finish = [0x704b40, 0.58, 0.035, 0.025]
const beak: Finish = [0xb99b6c, 0.42, 0.14, 0.04]
const crest: Finish = [0x9c3c26, 0.46, 0.09, 0.06]
const tooth: Finish = [0xd9d0b8, 0.45, 0.1]
const dark: Finish = [0x0b0d0f, 0.68, 0.02]

const RING = 18

// A narrow, ridge-backed cross-section above and a deeper, slimmer keel
// below. The flattened flanks keep the torso from reading as a row of balls.
function sectionPoint(
  section: PterosaurSection,
  angle: number,
): [number, number, number] {
  const sine = Math.sin(angle)
  const cosine = Math.cos(angle)
  const dorsal = Math.max(0, sine)
  const ventral = Math.max(0, -sine)
  return [
    cosine * section.width * (1 - 0.16 * dorsal - 0.12 * ventral),
    sine * section.height * (sine >= 0 ? 1 : 1.22),
    section.z,
  ]
}

function fullLoft(
  yard: Yard,
  sections: PterosaurSection[],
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

// Pale underside follows the lower half of the same sections, offset slightly
// so it never z-fights with the body hide.
function bellyLoft(
  yard: Yard,
  sections: PterosaurSection[],
  finish: Finish,
) {
  const rows = sections.map((section) => {
    const row: [number, number, number][] = []
    for (let j = 0; j < 8; j++) {
      const angle = Math.PI + (j / 7) * Math.PI
      const [x, y, z] = sectionPoint(section, angle)
      row.push([x * 1.018, y * 1.02, z])
    }
    return row
  })
  yard.loft(rows, finish, false)
}

function bodyGeometry() {
  const yard = new Yard()
  fullLoft(yard, pterosaurSections, hide, RING)
  bellyLoft(yard, pterosaurSections, underbelly)

  // Deep keeled breastbone gives the chest its soaring profile.
  yard.extrude(
    pterosaurKeelProfile,
    -0.055,
    0.055,
    (u, v, w) => [w, v, u],
    underbelly,
  )

  // Long tapered two-part beak and a small dark mouth seam.
  yard.rod([0, 0.035, -1.86], [0, 0.005, -2.86], 0.09, beak, 0.018, 8)
  yard.rod([0, -0.055, -1.84], [0, -0.03, -2.72], 0.062, beak, 0.012, 8)
  yard.rod([0, -0.01, -1.94], [0, -0.018, -2.6], 0.012, dark, 0.006, 5)

  // Backward-swept head crest, thickened into a blade with visible ribs.
  yard.extrude(
    pterosaurCrestProfile,
    -0.045,
    0.045,
    (u, v, w) => [w, v, u],
    crest,
  )
  for (const side of [-1, 1]) {
    yard.rod([side * 0.047, 0.2, -1.75], [side * 0.047, 0.9, -1.72], 0.018, crest, 0.008, 5)
    yard.rod([side * 0.047, 0.3, -1.25], [side * 0.047, 1.1, -1.25], 0.02, crest, 0.009, 5)
    yard.rod([side * 0.047, 0.24, -0.82], [side * 0.047, 0.93, -0.78], 0.018, crest, 0.008, 5)
  }

  // Eyes with brow ridges, nostrils and needle teeth along the beak seam.
  for (const side of [-1, 1]) {
    yard.sphere(
      [side * pterosaurEye.x, pterosaurEye.y, pterosaurEye.z],
      [0.048, 0.044, 0.052],
      dark,
    )
    yard.rod(
      [side * 0.1, 0.125, -1.92],
      [side * 0.14, 0.105, -1.72],
      0.026,
      hide,
      0.012,
      5,
    )
    yard.sphere([side * 0.055, 0.08, -2.1], [0.018, 0.016, 0.026], dark)
    for (let i = 0; i < 4; i++) {
      const z = -2.06 - i * 0.17
      const reach = 0.072 - i * 0.013
      yard.rod(
        [side * reach, -0.025 - i * 0.004, z],
        [side * (reach + 0.012), -0.105 - i * 0.006, z - 0.025],
        0.016,
        tooth,
        0.004,
        5,
      )
    }
  }

  // Trailing hind legs and small hooked feet tucked under the short tail.
  for (const side of [-1, 1]) {
    yard.rod([side * 0.1, -0.1, 0.5], [side * 0.16, -0.2, 1.15], 0.05, hide, 0.035, 6)
    yard.rod([side * 0.16, -0.2, 1.15], [side * 0.17, -0.14, 1.62], 0.034, hide, 0.022, 6)
    for (let i = -1; i <= 1; i++) {
      yard.rod(
        [side * 0.17, -0.14, 1.62],
        [side * (0.17 + i * 0.04), -0.18, 1.82 + Math.abs(i) * 0.04],
        0.016,
        dark,
        0.005,
        5,
      )
    }
  }
  return yard.finish()
}

function wingGeometry() {
  const yard = new Yard()
  // Wing coordinates are relative to the shoulder pivot; right wing only and
  // the left wing mirrors it with scale.x = -1.
  yard.extrude(
    pterosaurWingProfile,
    -0.018,
    0.018,
    (u, v, w) => [u, w, v],
    membrane,
  )
  // Leading-edge arm and elongated wing finger taper out to the tip.
  const leading: [number, number][] = [
    [0, -0.82],
    [0.65, -0.96],
    [1.55, -1.04],
    [2.55, -0.89],
    [3.65, -0.58],
    [4.65, -0.1],
    [5.2, 0.1],
  ]
  for (let i = 0; i < leading.length - 1; i++) {
    const a = leading[i]
    const b = leading[i + 1]
    const radius = 0.06 - (i / (leading.length - 1)) * 0.04
    yard.rod(
      [a[0], 0.012, a[1]],
      [b[0], 0.012, b[1]],
      radius,
      hide,
      Math.max(0.014, radius * 0.55),
      6,
    )
  }
  // Three long, swept wing fingers tension the membrane. Their subtly arched
  // profiles follow the aerodynamic camber rather than sitting on a flat plate.
  yard.rod([1.55, 0.018, -1.04], [3.75, 0.075, 0.33], 0.022, hide, 0.006, 6)
  yard.rod([1.55, 0.018, -1.04], [2.65, 0.085, 0.48], 0.019, hide, 0.005, 6)
  yard.rod([1.55, 0.018, -1.04], [1.65, 0.07, 0.68], 0.016, hide, 0.004, 6)
  // Strong leading-edge spar and shoulder yoke anchor the membrane to the sternum.
  yard.rod([0, 0.018, -0.82], [0, 0.018, 0.78], 0.042, hide, 0.032, 7)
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
  action: import('three').AnimationAction | null
  rightWing: Mesh
  leftWing: Mesh
  id: number
  pitch: number
  bank: number
  lastHeading: number
  flapPhase: number
}

const angleDelta = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** Procedural pterosaur bodies, flapping membrane wings and impact feedback. */
export function makePterosaurs(world: World, pterosaurs: Pterosaurs) {
  const group = new Group()
  const bodyGeometryShared = bodyGeometry()
  const wingGeometryShared = wingGeometry()
  const material = finishMaterial(world)
  material.side = DoubleSide
  const makeView = (pterosaur: Pterosaur): View => {
    const pterosaurGroup = new Group()
    const procedural = new Group()
    const body = new Mesh(bodyGeometryShared, material)
    const rightWing = new Mesh(wingGeometryShared, material)
    const leftWing = new Mesh(wingGeometryShared, material)
    body.frustumCulled = false
    rightWing.frustumCulled = false
    leftWing.frustumCulled = false
    rightWing.position.set(
      PTEROSAUR_WING_PIVOT.x,
      PTEROSAUR_WING_PIVOT.y,
      PTEROSAUR_WING_PIVOT.z,
    )
    leftWing.position.set(
      -PTEROSAUR_WING_PIVOT.x,
      PTEROSAUR_WING_PIVOT.y,
      PTEROSAUR_WING_PIVOT.z,
    )
    leftWing.scale.x = -1
    procedural.add(body, rightWing, leftWing)
    pterosaurGroup.add(procedural)
    group.add(pterosaurGroup)
    return {
      group: pterosaurGroup,
      procedural,
      imported: null,
      mixer: null,
      action: null,
      rightWing,
      leftWing,
      id: pterosaur.id,
      pitch: 0,
      bank: 0,
      lastHeading: pterosaur.heading,
      flapPhase: pterosaur.id * 1.3,
    }
  }
  const views: View[] = pterosaurs.pterosaurs.map(makeView)
  const modelReady = loadOceanThreatModel('pterosaurus').then((model) => {
    if (!model) return
    const targetLength = 21
    scaleOceanThreatModel(model, targetLength)
    model.root.rotation.y = Math.PI / 2
    model.root.scale.y = targetLength / model.size.x
    for (const view of views) {
      const imported = cloneSkinned(model.root) as Group
      const mixer = model.clips.length ? new AnimationMixer(imported) : null
      const clip = model.clips.find((entry) => entry.name.toLowerCase().includes('flying')) ?? model.clips[0]
      const action = mixer && clip ? mixer.clipAction(clip) : null
      action?.play()
      view.group.add(imported)
      view.imported = imported
      view.mixer = mixer
      view.action = action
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
        color: large ? 0x8f3b23 : 0xb85e32,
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
      bursts.push({ mesh, age: 0, life: large ? 0.85 : 0.45, large })
    },
    update(time: number, dt: number) {
      while (views.length < pterosaurs.pterosaurs.length) {
        views.push(makeView(pterosaurs.pterosaurs[views.length]))
      }
      pterosaurs.pterosaurs.forEach((pterosaur, index) => {
        const view = views[index]
        if (pterosaur.state === 'gone') {
          view.group.visible = false
          return
        }
        view.group.visible = true
        const falling = pterosaur.state === 'falling'
        const climb = pterosaur.vy
        const horizontal = Math.hypot(pterosaur.vx, pterosaur.vz)

        // Pitch follows the real flight path (climb angle) rather than a
        // fixed bob, so a stooping bird points its beak along the dive.
        const pathPitch = falling
          ? -0.62
          : clamp(
              Math.atan2(climb, Math.max(horizontal, 4)),
              -0.72,
              0.5,
            )
        // Bank into turns from the actual turn rate, like a soaring flyer.
        const turnRate =
          dt > 0
            ? angleDelta(view.lastHeading, pterosaur.heading) / dt
            : 0
        view.lastHeading = pterosaur.heading
        const turnBank = clamp(-turnRate * 0.32, -0.62, 0.62)
        const windBank = Math.sin(time * 0.9 + view.id * 2.1) * 0.04
        const settle = dt > 0 ? 1 - Math.exp(-5.5 * dt) : 1
        view.pitch += (pathPitch - view.pitch) * settle
        view.bank += (turnBank + windBank - view.bank) * settle

        const state = pterosaur.state
        if (dt > 0) {
          const flapRate = falling
            ? 5.2
            : state === 'dive'
              ? 1.35
              : state === 'strike'
                ? 5.4
                : state === 'retreat'
                  ? 4.5
                  : 2.5
          view.flapPhase += dt * flapRate
        }

        let pitch = view.pitch
        let bank = view.bank
        if (falling) {
          pitch = -0.62
          bank = view.bank + pterosaur.deadTime * 2.6
        }
        view.group.position.set(pterosaur.x, pterosaur.y, pterosaur.z)
        view.group.rotation.set(pitch, -pterosaur.heading, bank, 'YXZ')
        view.mixer?.update(dt)
        if (view.imported) {
          if (view.mixer && view.action) {
            view.action.time = view.flapPhase % Math.max(0.01, view.action.getClip().duration)
            view.mixer.update(dt)
          }
        }

        // Wing posture: lift on a climb, bursts of flapping alternating with
        // glides while roaming, swept-back wings in a dive and a hard beat in
        // a strike or retreat.
        let amplitude = 0.16
        let dihedral = 0.035
        let sweep = 0
        if (falling) {
          amplitude = 0.7
          dihedral = 0.015
          sweep = 0.28
        } else if (state === 'dive') {
          amplitude = 0.09
          dihedral = -0.055
          sweep = 0.42 + Math.min(0.18, Math.max(0, -climb) * 0.008)
        } else if (state === 'strike') {
          amplitude = 0.72
          dihedral = 0.025
          sweep = 0.1
        } else if (state === 'retreat') {
          amplitude = 0.78
          dihedral = 0.03
          sweep = 0.03
        } else {
          const cycle = 0.5 + 0.5 * Math.sin(time * 0.62 + view.id * 1.9)
          const glide = cycle * cycle * (3 - 2 * cycle)
          const lift = clamp(climb * 0.015, -0.04, 0.04)
          amplitude = 0.16 + 0.62 * glide + Math.max(0, lift) * 0.25
          dihedral = 0.035 + lift
        }
        const flap =
          Math.sin(view.flapPhase) * PTEROSAUR_WING_FLAP * amplitude + dihedral
        view.rightWing.rotation.z = flap
        view.leftWing.rotation.z = -flap
        view.rightWing.rotation.y = -sweep
        view.leftWing.rotation.y = sweep
        const wingPitch =
          clamp(-climb * 0.018, -0.12, 0.12) + (state === 'dive' ? -0.1 : 0)
        view.rightWing.rotation.x = wingPitch
        view.leftWing.rotation.x = wingPitch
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
        const size =
          (0.12 + progress * (burst.large ? 1.35 : 0.8)) *
          (burst.large ? 1.1 : 1)
        burst.mesh.scale.set(size, size * 0.78, size)
        burst.mesh.material.opacity = (1 - progress) * 0.78
      }
    },
  }
}
