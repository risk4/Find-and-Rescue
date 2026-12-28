import {
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  type BufferGeometry,
} from 'three'
import { Yard, type Finish, type Pt } from '../boat/yard.ts'
import { finishMaterial } from '../helicopter/helicopter.ts'
import type { World } from '../render/world.ts'
import type { Sea } from '../ocean/spectrum.ts'
import { clamp, TAU } from '../simulation/math.ts'
import type { Eel, Eels } from './eels.ts'
import {
  EEL_BODY_LIFT,
  eelBackTop,
  eelBodySections,
  eelDorsalProfile,
  eelEye,
  eelJawPivot,
  eelPectoralPivot,
  eelPectoralProfile,
  eelTailProfile,
  type EelSection,
  type EelStyle,
} from './eel-shape.ts'

const RING = 16

type Palette = {
  skin: Finish
  belly: Finish
  fin: Finish
  crest: Finish
  jaw: Finish
  tooth: Finish
  eye: Finish
  pupil: Finish
}

function paletteFor(style: EelStyle): Palette {
  if (style === 'realistic') {
    // Giant moray: mottled olive-brown hide, pale throat/belly, amber eye.
    return {
      skin: [0x675234, 0.56, 0.08, 0.04],
      belly: [0xb9aa7d, 0.68, 0.04, 0.02],
      fin: [0x7c643c, 0.58, 0.06, 0.03],
      crest: [0x554229, 0.6, 0.05, 0.02],
      jaw: [0x2a1b1b, 0.65, 0.05],
      tooth: [0xdcd5be, 0.42, 0.08],
      eye: [0xebb744, 0.3, 0.1, 0.25],
      pupil: [0x090a0a, 0.72, 0.02],
    }
  }
  // Leviathan: deep abyssal teal-green, bioluminescent dorsal spines & eyes.
  return {
    skin: [0x23443c, 0.46, 0.12, 0.08],
    belly: [0x678377, 0.6, 0.06, 0.04],
    fin: [0x2e5e51, 0.5, 0.1, 0.18],
    crest: [0x4c9e82, 0.42, 0.12, 0.45],
    jaw: [0x1c1317, 0.66, 0.06],
    tooth: [0xd8e0d8, 0.38, 0.12],
    eye: [0x64f0b8, 0.24, 0.1, 1.35],
    pupil: [0x07100c, 0.72, 0.02],
  }
}

// Slightly flattened flanks and a subtle dorsal ridge keep the lofted eel
// muscular rather than looking like a smooth garden hose.
function sectionPoint(section: EelSection, angle: number): Pt {
  const sine = Math.sin(angle)
  const cosine = Math.cos(angle)
  const dorsal = Math.max(0, sine)
  return [
    cosine * section.width * (1 - 0.12 * dorsal),
    section.y + sine * section.height * (sine < 0 ? 1.03 : 1.0),
    section.z,
  ]
}

function addDorsalRibbon(yard: Yard, style: EelStyle, palette: Palette) {
  const profile = eelDorsalProfile(style)
  const half = style === 'realistic' ? 0.048 : 0.058
  const outline: [number, number][] = []
  for (const sample of profile) {
    outline.push([sample.z, eelBackTop(style, sample.z) + sample.rise])
  }
  for (let i = profile.length - 1; i >= 0; i--) {
    const sample = profile[i]
    // Root the bottom edge inside the back so it never floats above the body.
    outline.push([sample.z, eelBackTop(style, sample.z) - 0.14])
  }
  yard.extrude(outline, -half, half, (u, v, w) => [w, v, u], palette.fin)

  if (style === 'monster') {
    // Leviathan spine struts along the dorsal peaks give it an unmistakable
    // jagged silhouette against the sky and water.
    for (let i = 1; i < profile.length; i += 2) {
      const sample = profile[i]
      const baseY = eelBackTop(style, sample.z) - 0.06
      const tipY = eelBackTop(style, sample.z) + sample.rise * 1.06
      yard.rod([0, baseY, sample.z], [0, tipY, sample.z + 0.18], 0.042, palette.crest, 0.01, 6)
    }
  }
}

function buildBodyGeometry(style: EelStyle) {
  const palette = paletteFor(style)
  const yard = new Yard()
  const sections = eelBodySections(style)

  const rows = sections.map((section) => {
    const row: Pt[] = []
    for (let j = 0; j < RING; j++) {
      row.push(sectionPoint(section, (j / RING) * TAU))
    }
    return row
  })
  yard.loft(rows, palette.skin, true)

  // Pale underside along the lower half of the trunk.
  const bellyRows = sections.map((section) => {
    const row: Pt[] = []
    for (let j = 0; j < 8; j++) {
      const angle = Math.PI + (j / 7) * Math.PI
      const [x, y, z] = sectionPoint(section, angle)
      row.push([x * 1.016, section.y + (y - section.y) * 1.018, z])
    }
    return row
  })
  yard.loft(bellyRows, palette.belly, false)

  // Dorsal fin + tail paddle.
  addDorsalRibbon(yard, style, palette)
  yard.extrude(
    eelTailProfile(style),
    -0.036,
    0.036,
    (u, v, w) => [w, v, u],
    palette.fin,
  )

  // Swept pectoral fins behind the gill opening.
  const pectoral = eelPectoralProfile(style)
  for (const side of [-1, 1]) {
    yard.extrude(
      pectoral,
      -0.032,
      0.032,
      (u, v, w) => [side * (eelPectoralPivot.x * 0.5 + v), eelPectoralPivot.y + w, u],
      palette.fin,
    )
  }

  // Head details: brow ridges, nostrils, eyes, gill slits and upper teeth.
  for (const side of [-1, 1]) {
    yard.sphere(
      [side * eelEye.x, eelEye.y, eelEye.z],
      style === 'monster' ? [0.09, 0.085, 0.1] : [0.075, 0.075, 0.085],
      palette.eye,
    )
    yard.sphere(
      [side * (eelEye.x + 0.05), eelEye.y, eelEye.z - 0.05],
      [0.038, 0.052, 0.038],
      palette.pupil,
    )
    yard.rod(
      [side * 0.25, 0.44, -1.85],
      [side * 0.36, 0.41, -1.35],
      0.045,
      palette.skin,
      0.024,
      6,
    )
    // Moray tubular nostrils; leviathan gets swept sensory horns.
    if (style === 'realistic') {
      yard.rod([side * 0.11, 0.28, -2.18], [side * 0.14, 0.36, -2.26], 0.028, palette.skin, 0.022, 6)
    } else {
      yard.rod([side * 0.22, 0.42, -1.3], [side * 0.52, 0.72, -0.45], 0.055, palette.crest, 0.012, 6)
    }
    // Gill slit behind the head.
    yard.rod([side * 0.52, 0.14, -0.58], [side * 0.54, -0.04, -0.44], 0.022, palette.jaw, 0.016, 5)
    // Upper teeth curving slightly backward along the snout.
    const toothCount = style === 'monster' ? 6 : 5
    for (let i = 0; i < toothCount; i++) {
      const z = -2.1 + i * 0.18
      const spread = 0.12 + i * 0.038
      yard.rod(
        [side * spread, 0.06, z],
        [side * (spread * 0.94), -0.09, z + 0.04],
        0.024,
        palette.tooth,
        0.005,
        5,
      )
    }
  }

  // Dark mouth roof so an open jaw has real depth.
  yard.rod([0, 0.06, -2.1], [0, 0.02, -0.95], 0.14, palette.jaw, 0.09, 6)

  const geometry = yard.finish()
  const pos = geometry.getAttribute('position')
  const rest = new Float32Array(pos.array.length)
  rest.set(pos.array as Float32Array)
  return { geometry, rest }
}

function buildJawGeometry(style: EelStyle) {
  const palette = paletteFor(style)
  const yard = new Yard()
  // Jaw coordinates are relative to eelJawPivot (0, -0.18, -0.8), pointing -Z.
  yard.rod([0, 0.02, 0], [0, 0.0, -1.25], 0.36, palette.belly, 0.12, 10)
  yard.rod([0, 0.06, -0.06], [0, 0.04, -1.16], 0.25, palette.jaw, 0.08, 8)
  for (const side of [-1, 1]) {
    const toothCount = style === 'monster' ? 5 : 4
    for (let i = 0; i < toothCount; i++) {
      const z = -1.12 + i * 0.21
      const spread = 0.11 + i * 0.036
      yard.rod(
        [side * spread, 0.06, z],
        [side * (spread * 0.95), 0.18, z + 0.04],
        0.021,
        palette.tooth,
        0.004,
        5,
      )
    }
  }
  return yard.finish()
}

// Deform the continuous body mesh along a travelling lateral & subtle vertical
// swimming wave. The head stays anchored near z <= -1.2 while amplitude grows
// smoothly toward the tail, giving both moray and leviathan an unbroken S-curve.
function applySwimWave(
  geometry: BufferGeometry,
  rest: Float32Array,
  time: number,
  eel: Eel,
) {
  const pos = geometry.getAttribute('position')
  const array = pos.array as Float32Array
  const speed = eel.state === 'dead' ? 0 : eel.speed
  const rate = eel.state === 'attack' ? 4.4 : 2.1 + speed * 0.16
  const phase = time * rate + eel.id * 1.15
  const ampScale = eel.state === 'dead' ? 0.15 : eel.state === 'attack' ? 1.15 : 1.0
  for (let i = 0; i < array.length; i += 3) {
    const rx = rest[i]
    const ry = rest[i + 1]
    const rz = rest[i + 2]
    const t = clamp((rz + 1.2) / 15.2, 0, 1)
    const envelope = t * t * (0.2 + 0.8 * t) * ampScale
    const wave = phase - t * TAU * 1.45
    array[i] = rx + Math.sin(wave) * (0.12 + 0.95 * envelope)
    array[i + 1] = ry + Math.sin(wave * 0.85 - 0.6) * (0.04 + 0.12 * envelope)
    array[i + 2] = rz
  }
  pos.needsUpdate = true
}

type Burst = {
  mesh: Mesh<BufferGeometry, MeshBasicMaterial>
  age: number
  life: number
  large: boolean
}

type View = {
  root: Group
  body: Mesh
  jaw: Mesh
  geometry: BufferGeometry
  rest: Float32Array
  id: number
  pitch: number
  roll: number
  lastHeading: number
}

/**
 * Procedural giant eels (moray for 'realistic', bioluminescent leviathan for
 * 'monster') using the shared ocean `finishMaterial`, continuous lofted bodies
 * deformed by a travelling swimming wave, articulated jaws and impact bursts.
 */
export function makeEels(world: World, eels: Eels) {
  const group = new Group()
  const material = finishMaterial(world)
  material.side = DoubleSide
  const jawGeometryShared = buildJawGeometry(eels.style)
  const views: View[] = []

  const create = (eel: Eel) => {
    const { geometry, rest } = buildBodyGeometry(eels.style)
    const root = new Group()
    const body = new Mesh(geometry, material)
    const jaw = new Mesh(jawGeometryShared, material)
    body.frustumCulled = false
    jaw.frustumCulled = false
    jaw.position.set(eelJawPivot.x, eelJawPivot.y, eelJawPivot.z)
    root.add(body, jaw)
    group.add(root)
    views.push({
      root,
      body,
      jaw,
      geometry,
      rest,
      id: eel.id,
      pitch: 0,
      roll: 0,
      lastHeading: eel.heading,
    })
  }
  for (const eel of eels.eels) create(eel)

  const burstGeometry = new SphereGeometry(1, 8, 6)
  const bursts: Burst[] = []

  return {
    group,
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
    update(sea: Sea, time: number, dt: number) {
      while (views.length < eels.eels.length) create(eels.eels[views.length])
      for (const eel of eels.eels) {
        const view = views.find((candidate) => candidate.id === eel.id)!
        view.root.visible = eel.state !== 'gone'
        if (!view.root.visible) continue

        const water = sea.height(eel.x, eel.z)
        const deadSink = eel.state === 'dead' ? -Math.min(1.8, eel.deadTime * 0.4) : 0
        view.root.position.set(eel.x, water + EEL_BODY_LIFT + deadSink, eel.z)

        if (dt > 0) {
          const sample = 3.0
          const fx = Math.sin(eel.heading)
          const fz = -Math.cos(eel.heading)
          const wavePitch = Math.atan2(
            sea.height(eel.x + fx * sample, eel.z + fz * sample) -
              sea.height(eel.x - fx * sample, eel.z - fz * sample),
            sample * 2,
          )
          const turn =
            Math.atan2(
              Math.sin(eel.heading - view.lastHeading),
              Math.cos(eel.heading - view.lastHeading),
            ) / Math.max(dt, 0.001)
          const bank = clamp(-turn * 0.06, -0.18, 0.18)
          const settle = 1 - Math.exp(-6 * dt)
          view.pitch += (wavePitch - view.pitch) * settle
          view.roll += (bank - view.roll) * settle
        }
        view.lastHeading = eel.heading

        const pitch = eel.state === 'dead' ? 0.08 : view.pitch
        const roll = eel.state === 'dead' ? 0.85 : view.roll
        view.root.rotation.set(pitch, -eel.heading, roll, 'YXZ')

        // Morays snap their jaws while lunging; leviathans gape wider.
        const bite =
          eel.state === 'attack'
            ? (eels.style === 'monster' ? 0.28 : 0.2) +
              Math.sin(time * 9 + eel.id) * 0.14
            : 0.06 + Math.sin(time * 1.8 + eel.id) * 0.03
        view.jaw.rotation.x = -Math.max(0.02, bite)

        applySwimWave(view.geometry, view.rest, time, eel)
      }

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
        const size = (0.14 + progress * (burst.large ? 1.65 : 0.9)) * (burst.large ? 1.1 : 1)
        burst.mesh.scale.set(size, size * 0.72, size)
        burst.mesh.material.opacity = (1 - progress) * 0.78
      }
    },
  }
}
