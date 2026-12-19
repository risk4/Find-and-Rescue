import { clamp, TAU } from '../simulation/math.ts'
import type { HelicopterSpec } from '../simulation/models.ts'
import {
  black,
  iron,
  orange,
  rubber,
  steel,
  trim,
  Yard,
  type Finish,
  type Pt,
} from '../boat/yard.ts'

// Procedural airframes for the armed / patrol helicopter models. The rescue
// helicopter keeps its original parts in model.ts and stays untouched.

const mhLight: Finish = [0xd7dddc, 0.37, 0.24]
const mhDark: Finish = [0x24313d, 0.42, 0.25]
const mhOrange: Finish = [0xe35a1d, 0.38, 0.16]
const mhBlade: Finish = [0x262b2f, 0.44, 0.3]
const mhTip: Finish = [0xd9b22c, 0.36, 0.28]
const olive: Finish = [0x343f36, 0.6, 0.24]
const oliveDark: Finish = [0x232b25, 0.6, 0.26]
const kaBody: Finish = [0x30373c, 0.48, 0.3]
const kaDark: Finish = [0x1f2529, 0.5, 0.3]
const kaPanel: Finish = [0x475158, 0.45, 0.32]
const kaBlade: Finish = [0x23282c, 0.45, 0.3]
const kaTip: Finish = [0xc9cfd0, 0.34, 0.32]
const gunMetal: Finish = [0x24292d, 0.36, 0.62]
const glass = (brightness: number): Finish => [0x142131, 0.12, 0.34, -brightness]
const lamp: Finish = [0xfff8df, 0.22, 0.13, 11]
const navRed: Finish = [0xff0c05, 0.28, 0.4, 6]
const navGreen: Finish = [0x00ffc0, 0.28, 0.32, 5]
const strobe: Finish = [0xff1208, 0.3, 0.3, 20]

type Section = { z: number; hw: number; bottom: number; top: number }

function spline(a: number[], b: number[], c: number[], d: number[], t: number) {
  return a.map(
    (_, k) =>
      0.5 *
      (2 * b[k] +
        (-a[k] + c[k]) * t +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
        (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t * t * t),
  )
}

// Catmull-Rom profile sampled at any z, mirroring model.ts so the airframes
// have the same smooth skin behaviour as the rescue helicopter.
function profileOf(stations: Section[]) {
  const dense: Section[] = []
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[Math.max(0, i - 1)],
      b = stations[i],
      c = stations[i + 1],
      d = stations[Math.min(stations.length - 1, i + 2)]
    for (let s = 0; s < 7; s++) {
      const [z, hw, bottom, top] = spline(
        [a.z, a.hw, a.bottom, a.top],
        [b.z, b.hw, b.bottom, b.top],
        [c.z, c.hw, c.bottom, c.top],
        [d.z, d.hw, d.bottom, d.top],
        s / 7,
      )
      dense.push({ z, hw: Math.max(0.02, hw), bottom, top: Math.max(top, bottom + 0.04) })
    }
  }
  dense.push(stations[stations.length - 1])
  const at = (z: number): Section => {
    const zz = clamp(z, dense[0].z, dense[dense.length - 1].z)
    let i = 1
    while (i < dense.length - 1 && dense[i].z < zz) i++
    const a = dense[i - 1],
      b = dense[i]
    const f = (zz - a.z) / Math.max(1e-6, b.z - a.z)
    const mix = (p: number, q: number) => p + (q - p) * f
    return { z: zz, hw: mix(a.hw, b.hw), bottom: mix(a.bottom, b.bottom), top: mix(a.top, b.top) }
  }
  return { dense, at }
}

const deg = (d: number) => (d * Math.PI) / 180
const power = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e

// Rounded-square section. Angle 0 = starboard, 90 = roof, 180 = port, 270 = keel.
function ring(sec: Section, angle: number, inflate = 0, exponent = 2 / 2.6): Pt {
  const hh = (sec.top - sec.bottom) / 2
  const x = sec.hw * power(Math.cos(angle), exponent)
  const dy = hh * power(Math.sin(angle), exponent)
  const len = Math.hypot(x, dy) || 1
  return [x + (x / len) * inflate, (sec.top + sec.bottom) / 2 + dy + (dy / len) * inflate, sec.z]
}

function patch(
  y: Yard,
  prof: ReturnType<typeof profileOf>,
  z0: number,
  z1: number,
  a0: number,
  a1: number,
  inflate: number,
  f: Finish,
  along = 12,
  around = 10,
) {
  const rows: Pt[][] = []
  for (let i = 0; i <= along; i++) {
    const sec = prof.at(z0 + ((z1 - z0) * i) / along)
    const row: Pt[] = []
    for (let j = 0; j <= around; j++) row.push(ring(sec, deg(a0 + ((a1 - a0) * j) / around), inflate))
    rows.push(row)
  }
  y.loft(rows, f)
}

function windowPatch(
  y: Yard,
  prof: ReturnType<typeof profileOf>,
  z0: number,
  z1: number,
  a0: number,
  a1: number,
  glow: number,
  inflate = 0.014,
) {
  patch(y, prof, z0 - 0.055, z1 + 0.055, a0 - 3.5, a1 + 3.5, inflate - 0.004, iron)
  patch(y, prof, z0, z1, a0, a1, inflate, glass(glow))
}

function skin(y: Yard, prof: ReturnType<typeof profileOf>, f: Finish, a0 = 0, a1 = 360) {
  const first = prof.dense[0].z,
    last = prof.dense[prof.dense.length - 1].z
  patch(y, prof, first, last, a0, a1, 0, f, Math.min(26, prof.dense.length), 24)
}

function wheel(y: Yard, x: number, yc: number, z: number, radius: number, width = 0.14) {
  y.sphere([x, yc, z], [width, radius, radius], rubber)
  y.rod([x - width * 0.72, yc, z], [x + width * 0.72, yc, z], radius * 0.48, steel, radius * 0.44, 14)
  y.sphere([x, yc, z], [width * 1.08, radius * 0.34, radius * 0.34], trim)
}

// A compact rescue hoist for the armed models so the shared SAR winch still
// has a visible anchor point. The drum sits just inboard of the cable exit.
function hoistArm(y: Yard, spec: HelicopterSpec, outer: Finish) {
  const w = spec.winch
  const side = w.x >= 0 ? 1 : -1
  y.rod([w.x - side * 0.32, w.y + 0.22, w.z], [w.x, w.y + 0.05, w.z], 0.04, steel)
  y.rod([w.x - side * 0.26, w.y - 0.1, w.z], [w.x - side * 0.02, w.y, w.z], 0.028, steel)
  y.box([w.x - side * 0.26, w.y + 0.22, w.z], [0.34, 0.22, 0.3], outer, 0.045)
  y.rod(
    [w.x - side * 0.42, w.y + 0.22, w.z - 0.16],
    [w.x - side * 0.42, w.y + 0.22, w.z + 0.16],
    0.09,
    iron,
    0.09,
    12,
  )
  y.sphere([w.x, w.y, w.z], [0.055, 0.055, 0.055], steel)
}

function fillPod(y: Yard, x: number, yc: number, zFront: number, zBack: number, radius: number, body: Finish, band: Finish, tubes: number) {
  // Rocket pod: a tube with a dark recessed face and a ring of launch tubes.
  y.rod([x, yc, zBack], [x, yc, zFront], radius, body, radius * 0.98, 18)
  const face = zFront - 0.005
  y.rod([x, yc, face + 0.015], [x, yc, face - 0.02], radius * 0.9, black, radius * 0.86, 18)
  const bands = Math.max(1, Math.round((zBack - zFront) * 0.55))
  for (let i = 0; i < bands; i++) {
    const z = zFront + ((i + 0.7) * (zBack - zFront)) / (bands + 0.4)
    y.rod([x, yc, z - 0.07], [x, yc, z + 0.07], radius * 1.03, band, radius * 1.03, 18)
  }
  for (let i = 0; i < tubes; i++) {
    const r = radius * 0.56 * Math.sqrt((i + 0.5) / tubes)
    const a = i * 2.39996
    y.sphere(
      [x + Math.cos(a) * r, yc + Math.sin(a) * r, face - 0.026],
      [0.034, 0.034, 0.018],
      i % 3 === 0 ? steel : gunMetal,
    )
  }
}

function missileRack(
  y: Yard,
  x: number,
  yc: number,
  zc: number,
  width: number,
  height: number,
  length: number,
  rows: number,
  cols: number,
  body: Finish,
  rail: Finish,
) {
  const zBack = zc + length / 2,
    zFront = zc - length / 2
  // Central body and rails.
  y.box([x, yc, zc], [width * 0.52, height * 0.82, length * 0.9], body, 0.04)
  y.box([x, yc, zBack + 0.08], [width, height, 0.22], rail, 0.04)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const mx = x + ((c / Math.max(1, cols - 1)) - 0.5) * width * 0.72
      const my = yc + ((r / Math.max(1, rows - 1)) - 0.5) * height * 0.7
      y.rod([mx, my, zBack + 0.12], [mx, my, zFront - 0.08], 0.068, gunMetal, 0.06, 10)
      y.sphere([mx, my, zFront - 0.11], [0.058, 0.058, 0.09], black)
      y.sphere([mx, my, zFront - 0.17], [0.036, 0.036, 0.05], steel)
    }
  }
  y.box([x, yc, zBack + 0.24], [width * 0.72, height * 0.88, 0.06], body, 0.03)
}

// --- MH-60R / Coast Guard Seahawk -----------------------------------------

const mhStations: Section[] = [
  { z: -5.16, hw: 0.1, bottom: 1.3, top: 1.6 },
  { z: -4.95, hw: 0.35, bottom: 1.1, top: 1.88 },
  { z: -4.55, hw: 0.68, bottom: 0.9, top: 2.22 },
  { z: -3.95, hw: 0.95, bottom: 0.78, top: 2.56 },
  { z: -3.1, hw: 1.08, bottom: 0.72, top: 2.9 },
  { z: -1.8, hw: 1.14, bottom: 0.7, top: 3.07 },
  { z: -0.3, hw: 1.16, bottom: 0.7, top: 3.15 },
  { z: 0.8, hw: 1.12, bottom: 0.74, top: 3.15 },
  { z: 1.7, hw: 0.98, bottom: 0.82, top: 3.05 },
  { z: 2.5, hw: 0.72, bottom: 1.06, top: 2.92 },
  { z: 3.3, hw: 0.5, bottom: 1.44, top: 2.75 },
  { z: 4.4, hw: 0.36, bottom: 1.8, top: 2.64 },
  { z: 6.0, hw: 0.3, bottom: 2.05, top: 2.58 },
  { z: 7.8, hw: 0.24, bottom: 2.2, top: 2.54 },
  { z: 8.9, hw: 0.17, bottom: 2.32, top: 2.52 },
  { z: 9.25, hw: 0.04, bottom: 2.38, top: 2.5 },
]

function mh60(y: Yard, spec: HelicopterSpec) {
  const prof = profileOf(mhStations)
  skin(y, prof, mhLight)
  // Dark belly, orange rescue bands along the fuselage and tail boom.
  patch(y, prof, -4.75, 9.18, 198, 342, 0.008, mhDark)
  for (const [a0, a1] of [
    [-14, 12],
    [168, 194],
  ])
    patch(y, prof, -4.4, 9.05, a0, a1, 0.012, mhOrange, 24, 4)
  // Nose radome and cockpit glazing.
  patch(y, prof, -5.17, -4.72, 0, 360, 0.014, mhDark, 6, 20)
  windowPatch(y, prof, -4.52, -3.52, 38, 142, 0.85)
  for (const s of [0, 1]) {
    const a0 = s ? 146 : 6,
      a1 = s ? 174 : 34
    windowPatch(y, prof, -3.9, -2.65, a0, a1, 0.72, 0.016)
    windowPatch(y, prof, -0.8, 0.55, a0, a1, 0.46, 0.012)
    windowPatch(y, prof, 0.9, 1.75, a0 + 1, a1 - 1, 0.34, 0.012)
  }
  // Sliding cabin door seams on both sides.
  for (const s of [-1, 1]) {
    y.rod([s * 1.12, 0.98, -1.05], [s * 1.12, 2.45, -1.05], 0.014, iron)
    y.rod([s * 1.1, 0.98, 0.82], [s * 1.1, 2.45, 0.82], 0.014, iron)
    y.box([s * 1.16, 1.25, 1.5], [0.025, 0.74, 1.25], mhOrange, 0.02)
    y.rod([s * 1.12, 2.08, -1.0], [s * 1.12, 2.08, 0.8], 0.03, steel)
    for (const z of [-0.82, 0.62]) y.rod([s * 1.12, 2.03, z], [s * 1.12, 2.2, z], 0.025, steel)
  }
  // Nose radome, EO/IR turret, searchlight, probe and wire cutters.
  y.sphere([0, 1.45, -5.05], [0.46, 0.33, 0.48], mhDark)
  y.sphere([0, 0.82, -4.36], [0.26, 0.25, 0.26], gunMetal)
  y.sphere([0, 0.79, -4.59], [0.14, 0.14, 0.06], glass(0.4))
  y.rod([0.14, 1.42, -5.02], [0.14, 1.38, -5.95], 0.026, steel, 0.016)
  y.rod([-0.36, 1.98, -4.3], [-0.32, 2.68, -4.22], 0.014, iron)
  y.rod([0.4, 1.92, -4.25], [0.34, 2.62, -4.18], 0.012, iron)
  const ls = spec.lights.search
  y.box([ls[0], ls[1] + 0.04, ls[2]], [0.2, 0.2, 0.22], iron, 0.045)
  y.sphere([ls[0], ls[1], ls[2] - 0.1], [0.095, 0.095, 0.055], lamp)
  // Main gear sponsons and wheels, plus the tail wheel.
  for (const s of [-1, 1]) {
    y.box([s * 1.2, 1.02, 0.28], [0.42, 0.5, 1.45], mhLight, 0.12)
    y.box([s * 1.27, 0.7, 0.42], [0.24, 0.42, 0.62], mhDark, 0.08)
    y.rod([s * 1.26, 0.74, 0.42], [s * 1.32, 0.42, 0.42], 0.07, steel)
    wheel(y, s * 1.34, 0.36, 0.42, 0.36, 0.15)
    y.sphere([s * 1.08, 1.55, -1.05], [0.075, 0.075, 0.075], s > 0 ? navGreen : navRed)
    y.box([s * 0.72, 0.87, -3.05], [0.19, 0.06, 0.24], iron, 0.02)
    y.box([s * 0.72, 0.85, -3.07], [0.14, 0.03, 0.18], lamp, 0.01)
  }
  y.rod([0, 2.28, 8.72], [0, 0.5, 8.66], 0.065, iron)
  y.box([0, 0.43, 8.66], [0.24, 0.16, 0.34], iron, 0.03)
  wheel(y, 0, 0.35, 8.66, 0.34, 0.13)
  y.box([0, 2.36, 8.72], [0.3, 0.48, 0.34], mhDark, 0.06)
  // Engine fairing, intakes, exhausts and rotor mast.
  y.sphere([0, 3.24, 1.06], [0.72, 0.36, 1.68], mhLight)
  y.sphere([0, 3.31, -0.42], [0.52, 0.22, 0.8], mhLight)
  y.box([0, 3.38, 0.35], [0.5, 0.16, 0.5], black, 0.06)
  for (const s of [-1, 1]) {
    y.rod([s * 0.42, 3.16, 2.35], [s * 0.42, 3.26, 3.02], 0.135, iron, 0.11, 12)
    y.rod([s * 0.42, 3.26, 3.02], [s * 0.42, 3.3, 3.13], 0.105, black, 0.1, 12)
    y.box([s * 0.46, 3.34, -0.55], [0.3, 0.14, 0.5], black, 0.05)
    // Antenna blade and pitot details.
    y.box([s * 0.36, 3.58, 2.0], [0.04, 0.32, 0.32], mhDark, 0.02, [-0.32, 0, 0])
    y.rod([s * 0.8, 2.72, 3.45], [s * 0.92, 2.92, 3.52], 0.012, steel)
  }
  y.rod([0, 3.16, spec.hub.z], [0, spec.hub.y - 0.1, spec.hub.z], 0.18, mhDark, 0.15, 14)
  y.rod([0, 3.62, spec.hub.z], [0, 3.76, spec.hub.z], 0.26, steel, 0.22, 16)
  // Tail pylon with the port-side tail rotor gearbox, stabilator and lights.
  y.extrude(
    [
      [8.15, 2.5],
      [8.62, 4.92],
      [9.25, 5.2],
      [9.62, 4.56],
      [9.56, 2.52],
    ],
    -0.07,
    0.07,
    (z, h, x) => [x, h, z],
    mhLight,
  )
  y.extrude(
    [
      [8.42, 3.05],
      [8.72, 4.6],
      [9.23, 4.76],
      [9.38, 4.2],
      [9.34, 3.05],
    ],
    -0.076,
    0.076,
    (z, h, x) => [x, h, z],
    mhOrange,
  )
  y.rod([-0.06, spec.tailHub.y, spec.tailHub.z], [spec.tailHub.x + 0.16, spec.tailHub.y, spec.tailHub.z], 0.13, iron, 0.09, 14)
  y.box([0, 2.63, 8.86], [2.88, 0.07, 0.56], mhLight, 0.035)
  y.box([0, 2.67, 9.06], [2.96, 0.045, 0.18], mhDark, 0.02)
  for (const s of [-1, 1]) {
    y.box([s * 1.38, 2.67, 8.62], [0.05, 0.32, 0.3], mhOrange, 0.02)
    y.sphere([s * 1.44, 2.67, 8.62], [0.055, 0.055, 0.055], s > 0 ? navGreen : navRed)
  }
  y.sphere([0, 4.95, 9.18], [0.08, 0.06, 0.08], strobe)
  y.sphere([0, 2.42, 9.2], [0.06, 0.06, 0.06], lamp)
  // Sonobuoy launchers, antennas and rescue hoist.
  for (const s of [-1, 1]) y.box([s * 0.36, 1.86, 3.15], [0.16, 0.24, 0.72], mhDark, 0.04)
  y.rod([0, 2.48, 7.75], [0, 2.95, 7.98], 0.012, steel)
  y.rod([0, 2.56, 6.4], [0, 3.15, 6.5], 0.01, steel)
  hoistArm(y, spec, mhOrange)
  // Weapons: stub wings, 2 × 2 Hellfire launchers and a Mk 54 torpedo.
  for (const s of [-1, 1]) {
    y.box([s * 1.5, 1.84, -0.62], [0.86, 0.17, 0.74], mhLight, 0.06)
    y.box([s * 1.78, 1.54, -0.62], [0.17, 0.5, 0.5], mhDark, 0.04)
    y.box([s * 1.94, 1.27, -0.58], [0.36, 0.46, 0.9], mhDark, 0.06)
    for (const dy of [-0.105, 0.105])
      for (const dx of [-0.08, 0.08]) {
        y.rod([s * 1.94 + dx, 1.27 + dy, 0.02], [s * 1.94 + dx, 1.27 + dy, -1.18], 0.064, gunMetal, 0.055, 10)
        y.sphere([s * 1.94 + dx, 1.27 + dy, -1.21], [0.055, 0.055, 0.055], black)
        y.sphere([s * 1.94 + dx, 1.27 + dy, -1.27], [0.036, 0.036, 0.045], steel)
      }
  }
  // Mk 54 torpedo on the port outboard station.
  y.rod([-2.38, 1.25, 1.05], [-2.38, 1.25, -1.42], 0.16, gunMetal, 0.15, 14)
  y.sphere([-2.38, 1.25, -1.46], [0.148, 0.148, 0.24], gunMetal)
  y.sphere([-2.38, 1.25, 1.08], [0.135, 0.135, 0.12], iron)
  y.box([-2.38, 1.36, 0.92], [0.42, 0.045, 0.28], steel, 0.02)
  y.box([-2.38, 1.12, 0.92], [0.42, 0.045, 0.28], steel, 0.02)
  y.rod([-2.25, 1.25, 0.55], [-2.02, 1.25, 0.55], 0.03, iron)
  // Cabin door-mounted M240 on the starboard side.
  y.rod([1.14, 1.45, 0.12], [1.3, 1.92, 0.12], 0.035, steel)
  y.box([1.3, 1.96, 0.08], [0.16, 0.18, 0.76], black, 0.035)
  y.rod([1.3, 1.98, -0.3], [1.3, 1.98, -0.92], 0.03, iron, 0.026, 8)
  y.rod([1.3, 1.98, -0.92], [1.3, 1.98, -1.02], 0.042, black, 0.036, 8)
  y.box([1.44, 1.84, 0.02], [0.16, 0.22, 0.28], oliveDark, 0.03)
  // Flare dispensers, tie-downs and extra marking panels.
  for (const s of [-1, 1]) {
    y.box([s * 0.56, 1.4, 2.72], [0.12, 0.2, 0.62], mhDark, 0.03)
    y.box([s * 0.86, 1.35, 0.98], [0.03, 0.42, 0.62], mhOrange, 0.025)
  }
  y.box([0, 1.94, -4.95], [0.4, 0.18, 0.2], mhDark, 0.04)
  y.rod([0, 0.92, 1.25], [0, 0.88, 1.38], 0.02, steel)
  y.sphere([0, 0.82, 1.4], [0.09, 0.05, 0.09], strobe)
}

// --- AH-64 Apache ----------------------------------------------------------

const apacheTailStations: Section[] = [
  { z: 1.75, hw: 0.64, bottom: 1.62, top: 2.74 },
  { z: 2.8, hw: 0.47, bottom: 1.9, top: 2.66 },
  { z: 4.0, hw: 0.36, bottom: 2.12, top: 2.6 },
  { z: 5.8, hw: 0.3, bottom: 2.21, top: 2.56 },
  { z: 7.4, hw: 0.26, bottom: 2.27, top: 2.53 },
  { z: 8.5, hw: 0.2, bottom: 2.35, top: 2.5 },
]

function apache(y: Yard, spec: HelicopterSpec) {
  const prof = profileOf(apacheTailStations)
  // Forward tandem fuselage and stepped canopy.
  y.box([0, 1.72, -4.0], [0.86, 1.02, 1.34], olive, 0.27)
  y.box([0, 1.68, -3.0], [0.94, 1.22, 1.16], olive, 0.25)
  y.box([0, 1.98, -1.86], [1.0, 1.48, 1.2], olive, 0.25)
  y.box([0, 2.22, -0.55], [1.0, 1.28, 1.5], olive, 0.24)
  // Nose sensor turret (TADS/PNVS) and avionics bay.
  y.sphere([0, 1.34, -4.92], [0.37, 0.36, 0.5], gunMetal)
  y.rod([0, 1.46, -5.15], [0, 1.46, -5.36], 0.16, iron, 0.14, 16)
  y.sphere([0, 1.48, -5.38], [0.115, 0.115, 0.045], glass(0.42))
  y.sphere([0, 1.06, -5.05], [0.23, 0.21, 0.27], oliveDark)
  y.sphere([-0.03, 1.05, -5.26], [0.09, 0.09, 0.045], glass(0.25))
  y.box([0, 1.82, -4.52], [0.5, 0.16, 0.26], oliveDark, 0.04)
  // Front (gunner) cockpit glazing.
  y.box([0, 2.33, -3.88], [0.66, 0.6, 0.055], glass(0.55), 0.035, [0.46, 0, 0])
  y.box([0, 2.61, -3.2], [0.66, 0.045, 0.98], glass(0.35), 0.035, [0, 0, 0])
  for (const s of [-1, 1]) {
    y.box([s * 0.46, 2.33, -3.24], [0.035, 0.55, 1.02], glass(0.44), 0.03, [0, 0, 0])
    y.rod([s * 0.49, 2.06, -3.92], [s * 0.49, 2.06, -2.6], 0.025, oliveDark)
    y.rod([s * 0.49, 2.64, -3.86], [s * 0.49, 2.64, -2.6], 0.03, oliveDark)
    y.rod([s * 0.49, 2.06, -2.66], [s * 0.49, 2.6, -2.66], 0.032, oliveDark)
    // Rear (pilot) cockpit glazing.
    y.box([s * 0.51, 2.62, -2.04], [0.035, 0.58, 1.05], glass(0.4), 0.03, [0, 0, 0])
    y.rod([s * 0.54, 2.3, -2.64], [s * 0.54, 2.3, -1.42], 0.028, oliveDark)
    y.rod([s * 0.54, 2.95, -2.6], [s * 0.54, 2.95, -1.42], 0.032, oliveDark)
    y.rod([s * 0.54, 2.3, -1.45], [s * 0.54, 2.9, -1.45], 0.032, oliveDark)
  }
  y.box([0, 2.68, -2.56], [0.7, 0.52, 0.06], glass(0.46), 0.035, [0.34, 0, 0])
  y.box([0, 3.02, -2.02], [0.66, 0.045, 0.98], glass(0.32), 0.035)
  y.box([0, 2.24, -2.63], [0.82, 0.08, 0.14], oliveDark, 0.03)
  // Chain gun under the nose.
  y.sphere([0, 1.0, -2.92], [0.3, 0.28, 0.36], gunMetal)
  y.rod([0, 0.88, -3.12], [0, 0.88, -4.1], 0.047, black, 0.045, 10)
  y.rod([0, 0.88, -4.08], [0, 0.88, -4.18], 0.065, iron, 0.055, 10)
  y.box([0.24, 1.08, -2.55], [0.18, 0.24, 0.34], oliveDark, 0.04)
  y.wire(
    [
      [0.2, 1.02, -2.62],
      [0.14, 0.95, -2.86],
      [0.04, 0.94, -2.98],
    ],
    0.03,
    steel,
    12,
    false,
    6,
  )
  // Engine nacelles, intakes and Black-Hole exhausts.
  for (const s of [-1, 1]) {
    y.box([s * 0.82, 2.4, 0.22], [0.72, 0.62, 2.08], olive, 0.15)
    y.box([s * 0.82, 2.44, -0.84], [0.5, 0.42, 0.14], black, 0.06)
    y.rod([s * 0.84, 2.45, 1.15], [s * 0.94, 2.52, 1.84], 0.14, iron, 0.12, 12)
    y.rod([s * 0.94, 2.52, 1.84], [s * 0.98, 2.54, 1.94], 0.11, black, 0.1, 12)
    y.box([s * 0.38, 3.0, 1.35], [0.035, 0.34, 0.34], oliveDark, 0.02, [-0.32, 0, 0])
    // Longbow cheek avionics boxes at the rear of the fuselage.
    y.box([s * 0.55, 2.02, 1.28], [0.24, 0.46, 0.72], oliveDark, 0.08)
  }
  y.box([0, 2.58, 0.12], [0.72, 0.74, 2.16], olive, 0.2)
  y.rod([0, 2.92, spec.hub.z], [0, spec.hub.y - 0.08, spec.hub.z], 0.19, oliveDark, 0.15, 14)
  y.rod([0, 3.0, spec.hub.z], [0, 3.12, spec.hub.z], 0.26, steel, 0.22, 16)
  // Longbow fire-control radar above the rotor hub.
  y.rod([0, spec.hub.y + 0.1, spec.hub.z], [0, 3.62, spec.hub.z], 0.13, oliveDark)
  y.rod([0, 3.62, spec.hub.z], [0, 3.94, spec.hub.z], 0.6, oliveDark, 0.55, 22)
  y.sphere([0, 3.97, spec.hub.z], [0.52, 0.12, 0.52], olive)
  y.rod([0, 3.56, spec.hub.z], [0, 3.62, spec.hub.z], 0.64, steel, 0.64, 22)
  // Tail boom, stabilator, vertical fin and tail rotor gearbox.
  skin(y, prof, olive)
  y.box([0, 2.34, 8.28], [3.46, 0.07, 0.66], olive, 0.035)
  y.box([0, 2.31, 8.58], [0.12, 0.24, 0.5], oliveDark, 0.025)
  y.extrude(
    [
      [7.72, 2.42],
      [8.16, 4.08],
      [8.88, 4.38],
      [9.08, 3.5],
      [9.04, 2.46],
    ],
    -0.055,
    0.055,
    (z, h, x) => [x, h, z],
    olive,
  )
  y.box([0, 3.38, 8.62], [0.12, 0.66, 0.32], oliveDark, 0.03, [0.15, 0, 0])
  y.rod([-0.06, spec.tailHub.y, spec.tailHub.z], [spec.tailHub.x + 0.14, spec.tailHub.y, spec.tailHub.z], 0.115, iron, 0.085, 14)
  y.sphere([0, 4.31, 8.86], [0.075, 0.06, 0.075], strobe)
  y.sphere([0, 2.55, 9.06], [0.055, 0.055, 0.055], lamp)
  // Main landing gear and tail wheel.
  for (const s of [-1, 1]) {
    y.rod([s * 0.58, 1.36, 0.96], [s * 1.06, 0.46, 0.94], 0.06, steel, 0.045, 10)
    y.rod([s * 0.76, 1.2, 0.96], [s * 0.68, 1.18, 0.55], 0.045, oliveDark)
    y.sphere([s * 0.92, 1.08, 0.94], [0.22, 0.14, 0.5], olive)
    wheel(y, s * 1.1, 0.36, 0.94, 0.35, 0.16)
    y.box([s * 0.9, 1.52, -1.75], [0.035, 0.38, 0.86], oliveDark, 0.02)
    // Flare dispensers and wingtip sensors.
    y.box([s * 0.4, 2.06, 3.25], [0.1, 0.16, 0.66], oliveDark, 0.025)
    y.sphere([s * 0.58, 1.62, 2.62], [0.045, 0.045, 0.045], s > 0 ? navGreen : navRed)
    y.rod([s * 0.95, 2.72, 4.6], [s * 0.95, 3.02, 4.72], 0.012, steel)
    y.box([s * 0.62, 2.92, 3.62], [0.04, 0.26, 0.26], oliveDark, 0.02, [-0.3, 0, 0])
  }
  y.rod([0, 2.2, 7.92], [0, 0.4, 7.94], 0.06, steel)
  y.box([0, 0.36, 7.94], [0.22, 0.16, 0.32], iron, 0.03)
  wheel(y, 0, 0.27, 7.94, 0.27, 0.12)
  y.box([0, 2.28, 7.96], [0.3, 0.38, 0.34], oliveDark, 0.06)
  // Stub wings with 16 Hellfire (two stacked quad racks each side) and two
  // 19-tube Hydra 70 rocket pods.
  for (const s of [-1, 1]) {
    y.box([s * 1.36, 1.7, -0.22], [2.34, 0.16, 0.78], olive, 0.06)
    y.box([s * 2.56, 1.7, -0.22], [0.14, 0.36, 0.86], oliveDark, 0.05)
    y.sphere([s * 2.64, 1.72, -0.48], [0.055, 0.055, 0.055], s > 0 ? navGreen : navRed)
    // Outboard rocket pod.
    y.box([s * 2.25, 1.48, -0.2], [0.12, 0.36, 0.48], oliveDark, 0.04)
    y.box([s * 2.25, 1.28, -0.2], [0.22, 0.1, 0.62], iron, 0.03)
    fillPod(y, s * 2.25, 1.02, -1.0, 0.7, 0.245, oliveDark, olive, 19)
    // Inboard double-stacked quad Hellfire launchers.
    y.box([s * 1.12, 1.5, -0.2], [0.14, 0.62, 0.5], oliveDark, 0.04)
    for (const yc of [1.05, 1.38]) {
      y.box([s * 1.12, yc, -0.02], [0.1, 0.1, 0.5], iron, 0.02)
      missileRack(y, s * 1.12, yc, -0.2, 0.34, 0.26, 1.2, 2, 2, oliveDark, olive)
    }
  }
  // Fuselage side marking panels and rescue hoist bracket.
  for (const s of [-1, 1]) y.box([s * 0.51, 1.72, -4.14], [0.028, 0.34, 0.52], oliveDark, 0.025)
  hoistArm(y, spec, orange)
  y.sphere([0, 0.94, 1.5], [0.075, 0.045, 0.075], strobe)
}

// --- Kamov Ka-52 Alligator -------------------------------------------------

const kaStations: Section[] = [
  { z: -4.55, hw: 0.16, bottom: 1.56, top: 1.92 },
  { z: -4.25, hw: 0.5, bottom: 1.38, top: 2.22 },
  { z: -3.8, hw: 0.8, bottom: 1.22, top: 2.56 },
  { z: -3.2, hw: 0.92, bottom: 1.15, top: 2.8 },
  { z: -2.4, hw: 0.97, bottom: 1.1, top: 2.96 },
  { z: -1.4, hw: 0.99, bottom: 1.08, top: 3.02 },
  { z: -0.3, hw: 0.96, bottom: 1.1, top: 3.02 },
  { z: 0.8, hw: 0.86, bottom: 1.2, top: 2.98 },
  { z: 1.8, hw: 0.66, bottom: 1.46, top: 2.88 },
  { z: 2.6, hw: 0.46, bottom: 2.0, top: 2.78 },
  { z: 3.8, hw: 0.36, bottom: 2.2, top: 2.7 },
  { z: 5.6, hw: 0.3, bottom: 2.3, top: 2.65 },
  { z: 7.6, hw: 0.24, bottom: 2.36, top: 2.6 },
  { z: 8.8, hw: 0.06, bottom: 2.42, top: 2.56 },
]

function k52(y: Yard, spec: HelicopterSpec) {
  const prof = profileOf(kaStations)
  skin(y, prof, kaBody)
  patch(y, prof, -4.3, 8.5, 196, 344, 0.008, kaDark)
  // Light grey recognition stripe along the fuselage waist.
  for (const [a0, a1] of [
    [-8, 5],
    [175, 188],
  ])
    patch(y, prof, 1.15, 8.35, a0, a1, 0.011, kaPanel, 20, 3)
  // Nose sensor fairing.
  patch(y, prof, -4.56, -4.18, 0, 360, 0.014, kaDark, 6, 18)
  y.sphere([0, 1.72, -4.48], [0.36, 0.31, 0.38], kaDark)
  y.sphere([0.18, 1.74, -4.78], [0.1, 0.11, 0.06], glass(0.42))
  y.rod([0.42, 1.5, -4.15], [0.42, 1.48, -4.95], 0.018, steel)
  y.rod([-0.42, 1.5, -4.15], [-0.42, 1.48, -4.95], 0.018, steel)
  // Side-by-side cockpit canopy with overhead glazing.
  windowPatch(y, prof, -4.12, -3.34, 42, 138, 0.72)
  windowPatch(y, prof, -3.25, -1.42, 58, 122, 0.36)
  for (const s of [0, 1]) {
    const a0 = s ? 140 : 4,
      a1 = s ? 176 : 40
    windowPatch(y, prof, -3.42, -1.45, a0, a1, 0.58, 0.016)
    windowPatch(y, prof, -1.3, -0.35, a0 + 5, a1 - 5, 0.4, 0.012)
    // Canopy frames and handrails.
    y.rod([s * 0.93, 2.22, -4.05], [s * 0.99, 2.54, -3.06], 0.032, kaDark)
    y.rod([s * 0.99, 2.54, -3.06], [s * 1.0, 2.66, -1.36], 0.032, kaDark)
    y.rod([s * 0.99, 2.66, -1.36], [s * 0.93, 2.4, -0.35], 0.03, kaDark)
    y.box([s * 0.97, 1.84, -2.45], [0.036, 0.94, 1.35], kaPanel, 0.04)
    y.box([s * 0.995, 2.02, -2.45], [0.03, 0.44, 0.78], glass(0.48), 0.03)
    y.box([s * 0.995, 1.48, -2.45], [0.035, 0.32, 0.78], kaDark, 0.03)
    y.rod([s * 1.02, 1.75, -2.1], [s * 1.02, 1.75, -2.32], 0.028, steel)
    y.box([s * 1.0, 1.15, -1.35], [0.04, 0.5, 0.95], kaDark, 0.03, [0, 0, s * 0.16])
  }
  // Engine intakes, nacelles and exhausts.
  for (const s of [-1, 1]) {
    y.box([s * 0.96, 2.72, 0.3], [0.52, 0.6, 2.18], kaDark, 0.16)
    y.sphere([s * 0.98, 2.78, -0.82], [0.28, 0.28, 0.24], kaBody)
    y.box([s * 0.98, 2.78, -1.02], [0.36, 0.36, 0.1], black, 0.06)
    y.rod([s * 0.96, 2.7, 1.28], [s * 1.16, 2.78, 1.98], 0.155, iron, 0.13, 12)
    y.rod([s * 1.16, 2.78, 1.98], [s * 1.2, 2.8, 2.1], 0.12, black, 0.11, 12)
    y.box([s * 0.84, 3.18, 0.25], [0.04, 0.3, 0.32], kaPanel, 0.02, [-0.3, 0, 0])
  }
  // Coaxial rotor mast: fixed pedestal, shaft and cap between the two hubs.
  y.rod([0, 2.94, spec.hub.z], [0, 3.54, spec.hub.z], 0.22, kaDark, 0.18, 16)
  y.rod([0, 3.54, spec.hub.z], [0, 3.64, spec.hub.z], 0.28, steel, 0.25, 18)
  y.rod([0, 3.72, spec.hub.z], [0, 4.16, spec.hub.z], 0.12, steel, 0.11, 14)
  y.sphere([0, 4.47, spec.hub.z], [0.25, 0.16, 0.25], kaDark)
  // Stub wings with 12 Vikhr ATGM (two 6-tube racks) and two S-8 rocket pods.
  for (const s of [-1, 1]) {
    y.box([s * 1.42, 2.22, 0.08], [2.24, 0.16, 0.78], kaBody, 0.06)
    y.box([s * 2.62, 2.2, 0.08], [0.14, 0.38, 0.88], kaDark, 0.05)
    y.sphere([s * 2.7, 2.22, -0.16], [0.055, 0.055, 0.055], s > 0 ? navGreen : navRed)
    // Outboard S-8 rocket pod.
    y.box([s * 2.3, 2.0, 0.02], [0.12, 0.34, 0.5], kaDark, 0.04)
    y.box([s * 2.3, 1.82, 0.02], [0.22, 0.1, 0.62], iron, 0.03)
    fillPod(y, s * 2.3, 1.55, -0.88, 0.82, 0.255, kaDark, kaPanel, 20)
    // Inboard Vikhr six-tube launcher.
    y.box([s * 1.16, 2.02, 0.05], [0.14, 0.5, 0.5], kaDark, 0.04)
    y.box([s * 1.16, 1.72, 0.05], [0.46, 0.44, 1.55], kaDark, 0.09)
    y.box([s * 1.16, 1.72, 0.85], [0.5, 0.48, 0.16], kaPanel, 0.05)
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 3; c++) {
        const mx = s * 1.16 + (c - 1) * 0.13
        const my = 1.72 + (r - 0.5) * 0.15
        y.rod([mx, my, -0.74], [mx, my, 0.22], 0.055, gunMetal, 0.052, 10)
        y.sphere([mx, my, -0.76], [0.048, 0.048, 0.03], black)
        y.sphere([mx, my, -0.8], [0.03, 0.03, 0.035], steel)
      }
  }
  // 2A42 30 mm cannon on the starboard side.
  y.box([0.8, 1.56, -1.42], [0.3, 0.34, 0.64], kaDark, 0.07)
  y.rod([0.86, 1.52, -1.72], [0.86, 1.52, -3.25], 0.046, black, 0.042, 10)
  y.rod([0.86, 1.52, -3.22], [0.86, 1.52, -3.34], 0.068, iron, 0.058, 10)
  y.box([0.74, 1.72, -1.75], [0.2, 0.22, 0.34], gunMetal, 0.04)
  y.wire(
    [
      [0.64, 1.7, -1.58],
      [0.78, 1.66, -1.78],
      [0.84, 1.6, -1.9],
    ],
    0.028,
    steel,
    12,
    false,
    6,
  )
  // Nose / main landing gear.
  for (const s of [-1, 1]) {
    y.rod([s * 0.78, 1.2, 0.55], [s * 1.0, 0.42, 0.55], 0.06, steel, 0.045, 10)
    y.rod([s * 0.7, 1.18, 0.55], [s * 0.66, 1.18, 0.16], 0.045, kaDark)
    y.sphere([s * 0.86, 1.08, 0.55], [0.2, 0.13, 0.46], kaBody)
    wheel(y, s * 1.04, 0.35, 0.55, 0.34, 0.15)
    y.box([s * 0.9, 0.42, -0.05], [0.06, 0.62, 0.86], kaDark, 0.03)
    // Side avionics blisters and flare dispensers.
    y.box([s * 0.72, 1.86, 1.05], [0.22, 0.46, 0.86], kaDark, 0.09)
    y.box([s * 0.42, 2.14, 3.65], [0.1, 0.16, 0.72], kaDark, 0.03)
    y.rod([s * 0.32, 2.56, 5.2], [s * 0.32, 2.86, 5.32], 0.012, steel)
    y.box([s * 0.4, 2.2, 2.25], [0.035, 0.58, 0.66], kaPanel, 0.025)
  }
  y.rod([0, 1.22, -3.2], [0, 0.38, -3.2], 0.055, steel, 0.04, 10)
  wheel(y, 0, 0.26, -3.2, 0.26, 0.12)
  y.box([0, 0.38, -3.2], [0.24, 0.16, 0.32], kaDark, 0.03)
  y.box([0, 1.34, -3.2], [0.42, 0.32, 0.5], kaBody, 0.07)
  // Twin vertical fins and stabiliser; no tail rotor.
  y.box([0, 2.71, 8.38], [2.0, 0.08, 0.54], kaBody, 0.035)
  for (const s of [-1, 1]) {
    y.extrude(
      [
        [7.55, 2.56],
        [8.15, 4.2],
        [8.92, 4.7],
        [9.06, 3.8],
        [8.86, 2.5],
      ],
      0.72 + s * 0.01,
      0.86 + s * 0.01,
      (z, h, x) => [s * x, h, z],
      kaBody,
    )
    y.box([s * 0.82, 3.36, 8.68], [0.16, 0.92, 0.32], kaPanel, 0.035, [-0.22, 0, s * 0.04])
    y.box([s * 0.8, 4.1, 8.72], [0.18, 0.2, 0.34], kaDark, 0.04)
    y.sphere([s * 0.8, 4.66, 8.8], [0.06, 0.06, 0.06], s > 0 ? navGreen : navRed)
  }
  y.sphere([0, 4.57, 8.62], [0.075, 0.06, 0.075], strobe)
  y.rod([0, spec.lights.search[1], spec.lights.search[2] - 0.12], [0, spec.lights.search[1], spec.lights.search[2] + 0.12], 0.09, kaDark, 0.085, 12)
  y.sphere([spec.lights.search[0], spec.lights.search[1], spec.lights.search[2] - 0.14], [0.075, 0.075, 0.045], lamp)
  y.sphere([0, spec.lights.cabin[1], spec.lights.cabin[2] + 0.96], [0.09, 0.06, 0.09], lamp)
  y.sphere([0, 2.34, 8.92], [0.06, 0.06, 0.06], lamp)
  hoistArm(y, spec, orange)
  y.sphere([0, 1.32, 1.55], [0.08, 0.045, 0.08], strobe)
}

export function variantBody(y: Yard, spec: HelicopterSpec) {
  if (spec.id === 'mh60r') mh60(y, spec)
  else if (spec.id === 'apache') apache(y, spec)
  else if (spec.id === 'k52') k52(y, spec)
}

// Generic main rotor for the non-rescue models. Local Y is the mast axis;
// blade angles are measured in the XZ disc plane.
export function variantRotor(spec: HelicopterSpec, upper = false) {
  const y = new Yard()
  const r = spec.rotorRadius
  const c = spec.rotorChord
  const hub = spec.id === 'mh60r' ? iron : spec.id === 'apache' ? oliveDark : kaDark
  const root = Math.max(0.42, 0.11 * r)
  y.rod([0, -0.12, 0], [0, 0.16, 0], Math.max(0.2, 0.04 * r), hub, Math.max(0.18, 0.035 * r), 16)
  y.rod([0, 0.05, 0], [0, 0.11, 0], Math.max(0.3, 0.052 * r), spec.id === 'k52' ? steel : iron, Math.max(0.27, 0.048 * r), 18)
  if (upper) y.sphere([0, 0.1, 0], [0.2, 0.08, 0.2], steel)
  const blade = spec.id === 'k52' ? kaBlade : mhBlade
  const tip = spec.id === 'k52' ? kaTip : mhTip
  const outline: [number, number][] = [
    [root, -c * 0.5],
    [r * 0.45, -c * 0.54],
    [r * 0.88, -c * 0.47],
    [r - 0.08, -c * 0.2],
    [r, 0.02],
    [r - 0.08, c * 0.22],
    [r * 0.88, c * 0.48],
    [r * 0.45, c * 0.52],
    [root, c * 0.46],
  ]
  const count = spec.rotorBlades
  for (let k = 0; k < count; k++) {
    const phi = (k * TAU) / count + (upper ? TAU / (count * 2) : 0)
    const cs = Math.cos(phi),
      sn = Math.sin(phi)
    const place = (u: number, v: number, w: number): Pt => [
      u * cs - v * sn,
      w + 0.014 * (u / r) + 0.024,
      u * sn + v * cs,
    ]
    y.extrude(outline, -0.017, 0.017, place, blade)
    y.extrude(
      [
        [r * 0.9, -c * 0.45],
        [r - 0.08, -c * 0.2],
        [r, 0.02],
        [r - 0.08, c * 0.22],
        [r * 0.9, c * 0.46],
      ],
      -0.019,
      0.019,
      place,
      tip,
    )
    if (spec.id === 'rescue' || spec.id === 'mh60r' || spec.id === 'apache') {
      // A pale root band helps read the blade count while it turns.
      y.extrude(
        [
          [root, -c * 0.5],
          [root + 0.42, -c * 0.52],
          [root + 0.42, c * 0.5],
          [root, c * 0.46],
        ],
        -0.0185,
        0.0185,
        place,
        spec.id === 'mh60r' ? mhOrange : trim,
      )
    }
    y.box([cs * (root * 0.76), 0.025, sn * (root * 0.76)], [0.46, 0.1, 0.18], black, 0.03, [0, -phi, 0])
  }
  return y.finish()
}

// Tail rotor blades lie in the YZ plane and spin about X.
export function variantTailRotor(spec: HelicopterSpec) {
  const y = new Yard()
  const r = spec.tailRotorRadius
  if (!(r > 0) || spec.tailBlades <= 0) return y.finish()
  const c = r * 0.2
  const hub = spec.id === 'apache' ? oliveDark : iron
  y.rod([-0.1, 0, 0], [0.1, 0, 0], 0.1, hub, 0.1, 12)
  const outline: [number, number][] = [
    [r * 0.13, -c * 0.5],
    [r * 0.7, -c * 0.52],
    [r - 0.04, -c * 0.2],
    [r, 0.02],
    [r - 0.04, c * 0.24],
    [r * 0.7, c * 0.5],
    [r * 0.13, c * 0.46],
  ]
  for (let k = 0; k < spec.tailBlades; k++) {
    const phi = (k * TAU) / spec.tailBlades + 0.4
    const cs = Math.cos(phi),
      sn = Math.sin(phi)
    y.extrude(
      outline,
      -0.011,
      0.011,
      (u, v, w) => [w + (k % 2 ? 0.026 : -0.026), u * cs - v * sn, u * sn + v * cs],
      spec.id === 'apache' ? kaDark : mhBlade,
    )
    y.extrude(
      [
        [r * 0.86, -c * 0.38],
        [r - 0.04, -c * 0.2],
        [r, 0.02],
        [r - 0.04, c * 0.24],
        [r * 0.86, c * 0.4],
      ],
      -0.013,
      0.013,
      (u, v, w) => [w + (k % 2 ? 0.028 : -0.028), u * cs - v * sn, u * sn + v * cs],
      mhTip,
    )
  }
  return y.finish()
}
