import { clamp, TAU } from '../simulation/math.ts'
import { flight } from '../simulation/helicopter.ts'
import { black, iron, rubber, steel, Yard, type Finish, type Pt } from '../boat/yard.ts'

const white: Finish = [0xe6e9e8, 0.36, 0.2]
const rescue: Finish = [0xe2471a, 0.38, 0.18]
const blade: Finish = [0x24282c, 0.42, 0.3]
const glass = (brightness: number): Finish => [0x1c2b38, 0.14, 0.3, -brightness]
const navRed: Finish = [0xff0c05, 0.28, 0.4, 6]
const navGreen: Finish = [0x00ffc0, 0.28, 0.32, 5]
const lamp: Finish = [0xfff8df, 0.22, 0.13, 11]
// A lit value above 19 blinks in the shader.
const strobe: Finish = [0xff1208, 0.3, 0.3, 20]

export const hub = { x: 0, y: 4.05, z: -0.35 }
export const tailHub = { x: -0.3, y: 3.55, z: 8.55 }
export const rotorRadius = 5.8
export const tailRadius = 1.05

// z, half width, bottom, top. Smoothed with a Catmull-Rom spline.
const stations = [
  [-4.05, 0.04, 1.28, 1.36],
  [-3.9, 0.3, 1.16, 1.62],
  [-3.55, 0.62, 1.04, 2.02],
  [-3.0, 0.88, 0.95, 2.42],
  [-2.2, 1.02, 0.9, 2.72],
  [-1.0, 1.1, 0.88, 2.96],
  [0.4, 1.12, 0.88, 3.08],
  [1.6, 1.06, 0.92, 3.08],
  [2.5, 0.92, 1.08, 2.98],
  [3.6, 0.62, 1.5, 2.96],
  [5.0, 0.44, 1.82, 2.9],
  [6.6, 0.31, 2.06, 2.84],
  [8.0, 0.22, 2.2, 2.8],
  [8.8, 0.16, 2.28, 2.74],
  [8.9, 0.02, 2.5, 2.52],
]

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

// A dense list of sections for lookups at any z.
const profile: Section[] = []
for (let i = 0; i < stations.length - 1; i++) {
  const a = stations[Math.max(0, i - 1)],
    b = stations[i],
    c = stations[i + 1],
    d = stations[Math.min(stations.length - 1, i + 2)]
  for (let s = 0; s < 8; s++) {
    const [z, hw, bottom, top] = spline(a, b, c, d, s / 8)
    profile.push({ z, hw: Math.max(0.02, hw), bottom, top: Math.max(top, bottom + 0.04) })
  }
}
{
  const [z, hw, bottom, top] = stations[stations.length - 1]
  profile.push({ z, hw, bottom, top })
}

function sectionAt(z: number): Section {
  const zz = clamp(z, profile[0].z, profile[profile.length - 1].z)
  let i = 1
  while (i < profile.length - 1 && profile[i].z < zz) i++
  const a = profile[i - 1],
    b = profile[i]
  const f = (zz - a.z) / Math.max(1e-6, b.z - a.z)
  const mix = (p: number, q: number) => p + (q - p) * f
  return { z: zz, hw: mix(a.hw, b.hw), bottom: mix(a.bottom, b.bottom), top: mix(a.top, b.top) }
}

const power = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e
// Angle 0 is starboard, a quarter turn is the roof. Rounded square sections.
function ring(sec: Section, angle: number, inflate = 0): Pt {
  const e = 2 / 2.7
  const hh = (sec.top - sec.bottom) / 2
  const x = sec.hw * power(Math.cos(angle), e)
  const dy = hh * power(Math.sin(angle), e)
  const len = Math.hypot(x, dy) || 1
  return [x + (x / len) * inflate, (sec.top + sec.bottom) / 2 + dy + (dy / len) * inflate, sec.z]
}

const deg = (d: number) => (d * Math.PI) / 180

function patch(y: Yard, z0: number, z1: number, a0: number, a1: number, inflate: number, f: Finish) {
  const rows: Pt[][] = []
  for (let i = 0; i <= 10; i++) {
    const sec = sectionAt(z0 + ((z1 - z0) * i) / 10)
    const row: Pt[] = []
    for (let j = 0; j <= 10; j++) row.push(ring(sec, deg(a0 + ((a1 - a0) * j) / 10), inflate))
    rows.push(row)
  }
  y.loft(rows, f)
}

// A window with a dark frame around it.
function window(y: Yard, z0: number, z1: number, a0: number, a1: number, power_: number) {
  patch(y, z0 - 0.07, z1 + 0.07, a0 - 3, a1 + 3, 0.006, iron)
  patch(y, z0, z1, a0, a1, 0.012, glass(power_))
}

// Follow the skin from corner to corner, e.g. for door seams.
function trace(y: Yard, corners: [number, number][], radius: number, f: Finish, close = true) {
  const path: Pt[] = []
  const pts = close ? [...corners, corners[0]] : corners
  for (let i = 1; i < pts.length; i++) {
    for (let k = 0; k < 12; k++) {
      const u = k / 12
      const z = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u
      const a = deg(pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u)
      path.push(ring(sectionAt(z), a, 0.008))
    }
  }
  const last = pts[pts.length - 1]
  path.push(ring(sectionAt(last[0]), deg(last[1]), 0.008))
  y.wire(path, radius, f, path.length, false, 5)
}

export function fuselage(y: Yard) {
  const sections = profile.map((s) => s)
  // White upper body and high-visibility orange belly, split just below the waist.
  for (const [a0, a1, f] of [
    [-12, 192, white],
    [192, 348, rescue],
  ] as [number, number, Finish][]) {
    const rows: Pt[][] = sections.map((sec) => {
      const row: Pt[] = []
      for (let j = 0; j <= 24; j++) row.push(ring(sec, deg(a0 + ((a1 - a0) * j) / 24)))
      return row
    })
    y.loft(rows, f)
  }
  // Windscreen, cockpit and cabin glazing.
  window(y, -3.5, -2.05, 42, 138, 0.9)
  for (const s of [0, 1]) {
    const flip = (a: number) => (s ? 180 - a : a)
    const [c0, c1] = [flip(14), flip(46)].sort((a, b) => a - b)
    window(y, -3.15, -1.4, c0, c1, 0.8)
  }
  window(y, -0.85, 0.45, 18, 48, 0.55) // starboard sliding door
  window(y, 0.9, 1.9, 18, 48, 0.4)
  window(y, -0.85, -0.05, 132, 162, 0.5)
  window(y, 0.9, 1.9, 132, 162, 0.35)
  // Door seams.
  trace(y, [[-1.2, -30], [-1.2, 55], [0.95, 55], [0.95, -30]], 0.009, iron)
  trace(y, [[-3.2, -30], [-3.2, 55], [-1.35, 55], [-1.35, -30]], 0.009, iron)
  trace(y, [[-3.2, 210], [-3.2, 125], [-1.35, 125], [-1.35, 210]], 0.009, iron)
  y.rod([1.1, 2.2, 0.55], [1.1, 2.2, 0.72], 0.02, steel)
  // Engine fairing, intake and exhausts.
  y.sphere([0, 3.17, 0.95], [0.64, 0.3, 1.7], white)
  y.box([0, 3.32, -0.5], [0.5, 0.16, 0.42], black, 0.06)
  for (const s of [-1, 1]) {
    y.rod([s * 0.38, 3.05, 2.45], [s * 0.38, 3.12, 2.95], 0.12, iron, 0.1)
    y.rod([s * 0.38, 3.12, 2.95], [s * 0.38, 3.14, 3.02], 0.095, black, 0.095)
  }
  // Mast and rotor head base.
  y.rod([0, 3.2, hub.z], [0, hub.y - 0.1, hub.z], 0.11, iron)
  y.rod([0, 3.55, hub.z], [0, 3.6, hub.z], 0.24, steel, 0.2, 14)
  // Nose equipment: radar, searchlight, pitot, wire cutters.
  y.sphere([0, 1.02, -3.35], [0.4, 0.26, 0.55], white)
  y.sphere([0.62, 0.99, -3.18], [0.2, 0.2, 0.22], iron)
  y.sphere([0.62, 0.98, -3.38], [0.13, 0.13, 0.05], lamp)
  y.rod([0.3, 1.62, -3.9], [0.3, 1.62, -4.32], 0.015, steel)
  y.rod([0, 2.3, -3.15], [0, 2.95, -3.1], 0.014, iron)
  y.rod([0, 0.98, -3.45], [0, 1.0, -3.5], 0.01, iron)
  for (const s of [-1, 1]) {
    y.box([s * 0.72, 0.87, -2.3], [0.2, 0.06, 0.3], iron, 0.02)
    y.box([s * 0.72, 0.84, -2.32], [0.15, 0.03, 0.2], lamp, 0.01)
    y.sphere([s * 1.08, 1.5, -1.05], [0.07, 0.07, 0.07], s > 0 ? navGreen : navRed)
  }
  y.sphere([0, 0.84, 1.4], [0.09, 0.05, 0.09], strobe)
  y.sphere([0, 2.78, 8.95], [0.07, 0.07, 0.07], lamp)
  y.sphere([0, 4.67, 8.9], [0.08, 0.06, 0.08], strobe)

  // Tail fin and stabiliser.
  y.extrude(
    [
      [6.7, 2.84],
      [8.15, 4.5],
      [8.9, 4.55],
      [9.0, 2.7],
    ],
    -0.045,
    0.045,
    (z, h, x) => [x, h, z],
    rescue,
  )
  y.extrude(
    [
      [-1.4, 8.35],
      [-0.12, 7.55],
      [0.12, 7.55],
      [1.4, 8.35],
      [1.4, 8.62],
      [-1.4, 8.62],
    ],
    2.48,
    2.54,
    (x, z, h) => [x, h, z],
    white,
  )
  // Tail rotor drive and gearbox.
  y.rod([0, 2.8, 8.3], [0, hub.y - 0.4, 8.5], 0.07, iron)
  y.rod([-0.08, tailHub.y, tailHub.z], [-0.3, tailHub.y, tailHub.z], 0.09, iron)

  // Skids and cross tubes.
  for (const s of [-1, 1]) {
    y.wire(
      [
        [s * 1.05, 0.62, -2.85],
        [s * 1.05, 0.24, -2.3],
        [s * 1.05, 0.17, -1.5],
        [s * 1.05, 0.17, 1.9],
        [s * 1.05, 0.21, 2.5],
      ],
      0.058,
      iron,
      30,
      false,
      8,
    )
  }
  for (const z of [-1.35, 1.1]) {
    y.wire(
      [
        [-1.05, 0.17, z],
        [-0.92, 0.6, z],
        [-0.6, 0.9, z],
        [0.6, 0.9, z],
        [0.92, 0.6, z],
        [1.05, 0.17, z],
      ],
      0.05,
      iron,
      26,
      false,
      8,
    )
  }
  // Rescue hoist on the starboard side: boom, brace and drum.
  const w = flight.winch
  y.rod([0.95, 3.05, w.z], [w.x, w.y + 0.07, w.z], 0.045, steel)
  y.rod([1.1, 1.9, w.z], [w.x, w.y, w.z], 0.035, steel)
  y.box([1.3, 2.97, w.z], [0.4, 0.24, 0.34], rescue, 0.04)
  y.rod([1.1, 2.97, w.z - 0.2], [1.5, 2.97, w.z - 0.2], 0.1, iron, 0.1, 12)
  y.sphere([w.x, w.y, w.z], [0.06, 0.06, 0.06], steel)
}

export function rotorGeometry() {
  const y = new Yard()
  y.rod([0, -0.1, 0], [0, 0.16, 0], 0.26, iron, 0.22, 14)
  const outline: [number, number][] = [
    [0.4, -0.18],
    [5.55, -0.17],
    [5.78, -0.05],
    [5.78, 0.1],
    [5.55, 0.17],
    [0.4, 0.18],
  ]
  for (let k = 0; k < 4; k++) {
    const phi = (k * TAU) / 4
    const c = Math.cos(phi),
      s = Math.sin(phi)
    const place = (u: number, v: number, w: number): Pt => [
      u * c - v * s,
      w + 0.012 * u + 0.02,
      u * s + v * c,
    ]
    y.extrude(outline, -0.015, 0.015, place, blade)
    // Painted tips make the spinning disc readable.
    y.extrude(
      [
        [5.1, -0.17],
        [5.7, -0.07],
        [5.7, 0.1],
        [5.1, 0.17],
      ],
      -0.0175,
      0.0175,
      place,
      rescue,
    )
    y.extrude(
      [
        [4.7, -0.17],
        [5.1, -0.17],
        [5.1, 0.17],
        [4.7, 0.17],
      ],
      -0.0175,
      0.0175,
      place,
      white,
    )
    y.box([Math.cos(phi) * 0.6, 0.02, Math.sin(phi) * 0.6], [0.5, 0.12, 0.2], black, 0.03, [0, -phi, 0])
  }
  return y.finish()
}

export function tailRotorGeometry() {
  const y = new Yard()
  y.rod([-0.1, 0, 0], [0.1, 0, 0], 0.1, iron, 0.1, 10)
  for (let k = 0; k < 4; k++) {
    const phi = (k * TAU) / 4 + 0.4
    const c = Math.cos(phi),
      s = Math.sin(phi)
    y.extrude(
      [
        [0.1, -0.06],
        [0.95, -0.05],
        [1.05, 0.02],
        [0.95, 0.08],
        [0.1, 0.07],
      ],
      -0.01,
      0.01,
      (u, v, w) => [w + (k % 2 ? 0.03 : -0.03), u * c - v * s, u * s + v * c],
      blade,
    )
  }
  return y.finish()
}

// The cable is a unit line hanging along -Y and is stretched to length.
export function cableGeometry() {
  const y = new Yard()
  y.rod([0, 0, 0], [0, -1, 0], 0.013, steel, 0.013, 5)
  return y.finish()
}

// A rescue basket hanging from its bridle. The origin is the hook.
export function basketGeometry() {
  const y = new Yard()
  const top = -1.18
  const low = -1.52
  y.rod([0, 0.03, 0], [0, -0.12, 0], 0.045, steel)
  y.sphere([0, 0.04, 0], [0.07, 0.07, 0.07], steel)
  y.box([0, low, 0], [0.72, 0.04, 2.1], steel, 0.01)
  for (const s of [-1, 1]) {
    y.rod([s * 0.36, low, -1.05], [s * 0.36, low, 1.05], 0.025, rescue)
    y.wire(
      [
        [s * 0.36, top, -1.05],
        [s * 0.36, top, -0.2],
        [s * 0.36, top, 0.9],
        [s * 0.36, top, 1.05],
      ],
      0.022,
      rescue,
      12,
    )
    for (const z of [-1.05, -0.35, 0.35, 1.05]) y.rod([s * 0.36, low, z], [s * 0.36, top, z], 0.018, rescue)
    for (const z of [-1.05, 1.05]) y.rod([s * 0.36, top, z], [0, -0.14, 0], 0.007, rubber)
  }
  for (const z of [-1.05, 1.05]) {
    y.rod([-0.36, low, z], [0.36, low, z], 0.022, rescue)
    y.rod([-0.36, top, z], [0.36, top, z], 0.022, rescue)
  }
  for (let i = 0; i < 9; i++) y.rod([-0.36, low + 0.02, -0.95 + i * 0.24], [0.36, low + 0.02, -0.95 + i * 0.24], 0.008, steel)
  y.sphere([0, -0.1, 0], [0.04, 0.04, 0.04], strobe)
  return y.finish()
}
