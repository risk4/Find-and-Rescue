import {
  black,
  bronze,
  hot,
  iron,
  rubber,
  steel,
  trim,
  Yard,
  type Finish,
  type Pt,
} from './yard.ts'

// Response Boat–Small III: a 9.65 m welded-aluminium patrol boat with a
// twin-outboard transom, enclosed pilothouse, radar arch, a remote .50 cal
// station forward and two pintle-mounted M240s aft.

const BOW = -4.82
const STERN = 4.72

const alu: Finish = [0x8e999d, 0.34, 0.72]
const aluDark: Finish = [0x5b666c, 0.4, 0.68]
const hullNavy: Finish = [0x1c2a36, 0.4, 0.24]
const deck: Finish = [0x4a5154, 0.58, 0.22]
const cabin: Finish = [0xd7dbd8, 0.4, 0.18]
const engine: Finish = [0x272d33, 0.38, 0.36]
const collar: Finish = [0x171b1f, 0.8, 0.02]
const stripe: Finish = [0xdd5119, 0.38, 0.14]
const glass = (brightness: number): Finish => [0x1c2b38, 0.14, 0.3, -brightness]
const lamp: Finish = [0xfff8df, 0.22, 0.13, 11]
const navRed: Finish = [0xff0c05, 0.28, 0.4, 6]
const navGreen: Finish = [0x00ffc0, 0.28, 0.32, 5]
const strobe: Finish = [0xff1208, 0.3, 0.3, 20]
const rope: Finish = [0xb3b49d, 0.89, 0]

const beam = (z: number) => {
  if (z < -1.1) return 1.295 * Math.max(0.035, 1 - ((-z - 1.1) / 3.72) ** 2.15)
  if (z > 2.6) return 1.295 * (1 - 0.13 * ((z - 2.6) / 2.12) ** 2)
  return 1.295
}
const sheer = (z: number) =>
  1.06 + 0.022 * (z + 1) + 0.27 * Math.max(0, (-z - 2.2) / 2.62) ** 2 - 0.012 * Math.max(0, z - 2.6)

function hull(y: Yard) {
  const frame = (s: number, z: number, w: number, h: number): Pt => [
    s * beam(z) * w,
    sheer(z) * h,
    z + Math.max(0, -z - 2.0) ** 1.5 * Math.max(0, 0.2 - h) ** 1.7 * 0.28,
  ]
  const stations = Array.from({ length: 37 }, (_, i) => BOW + (i * (STERN - BOW)) / 36)
  // From the gunwale down to the keel: orange sheer band, grey topsides and
  // a dark antifouling bottom.
  const levels: [number, number, Finish][] = [
    [1, 1, alu],
    [0.994, 0.9, stripe],
    [0.982, 0.8, stripe],
    [0.968, 0.72, hullNavy],
    [0.95, 0.46, hullNavy],
    [0.93, 0.28, aluDark],
    [0.78, -0.08, aluDark],
    [0.42, -0.27, hullNavy],
    [0.05, -0.37, black],
  ]
  for (const s of [-1, 1]) {
    let prev = stations.map((z) => frame(s, z, 1, 1))
    for (let j = 1; j < levels.length; j++) {
      const [w, h, f] = levels[j]
      const next = stations.map((z) => frame(s, z, w, h))
      y.panel(prev, next, f, s === 1)
      prev = next
    }
    // Heavy foam collar wrapping the sheer, held by periodic strakes.
    const collarPath = stations.map((z): Pt => [
      s * (beam(z) + 0.045),
      sheer(z) + 0.025,
      z,
    ])
    y.wire(collarPath, 0.105, collar, 72, false, 10)
    y.wire(
      stations.map((z): Pt => [s * (beam(z) + 0.135), sheer(z) + 0.065, z]),
      0.018,
      trim,
      60,
      false,
      5,
    )
    // Chine and spray-rail extrusions.
    y.wire(
      stations.map((z) => frame(s, z, 0.95, 0.44)),
      0.032,
      rubber,
      56,
      false,
      7,
    )
    y.wire(
      stations.map((z) => frame(s, z, 0.68, -0.13)),
      0.026,
      aluDark,
      52,
      false,
      7,
    )
    for (let z = -4.45; z < 4.5; z += 0.72) {
      y.sphere(frame(s, z, 0.985, 0.78), [0.014, 0.014, 0.014], steel)
    }
    // Welded deck cleats and drain scuppers.
    for (const z of [-4.15, -2.55, 2.35, 4.25]) {
      const x = s * beam(z) * 0.86
      y.rod([x, sheer(z) + 0.1, z - 0.12], [x, sheer(z) + 0.1, z + 0.12], 0.026, steel)
      y.rod([x, sheer(z) + 0.03, z], [x, sheer(z) + 0.1, z], 0.026, iron)
    }
  }
  const topR = stations.map((z) => frame(1, z, 1, 1))
  const topL = stations.map((z) => frame(-1, z, 1, 1))
  y.panel(topL, topR, deck, true)
  for (const z of [BOW, STERN]) {
    const a = levels.map(([w, h]) => frame(-1, z, w, h))
    const b = levels.map(([w, h]) => frame(1, z, w, h))
    y.panel(a, b, aluDark, z === STERN)
  }
  // Transom reinforcement, motor bracket and tow eye.
  y.box([0, sheer(STERN) - 0.28, STERN + 0.03], [2.05, 0.34, 0.09], aluDark, 0.04)
  y.box([0, 0.22, STERN + 0.02], [1.35, 0.14, 0.07], hullNavy, 0.025)
  y.ring([0, 0.55, STERN + 0.06], 0.07, 0.022, steel, [Math.PI / 2, 0, 0])
  // Keel shoe and rubber bow fender.
  y.wire(
    [
      [0, sheer(BOW) - 0.03, BOW - 0.03],
      [0, 0.42, -4.52],
      [0, -0.05, -4.16],
      [0, -0.4, -3.5],
    ],
    0.068,
    rubber,
    24,
    false,
    8,
  )
  y.rod([0, -0.4, 3.9], [0, -0.43, -3.4], 0.09, aluDark, 0.065)
  // Foredeck and aft deck non-skid panels.
  y.box([0, sheer(-3.35) + 0.012, -3.35], [0.98, 0.026, 1.85], aluDark, 0.08, [0.075, 0, 0])
  y.box([0, 1.105, 2.7], [1.82, 0.032, 3.68], [0x41484c, 0.61, 0.2], 0.1)
  // Bow guard rail and anchor roller.
  for (const s of [-1, 1]) {
    const points: Pt[] = [
      [s * 0.09, sheer(BOW) + 0.48, BOW + 0.08],
    ]
    for (const z of [-4.52, -4.02, -3.45, -2.88, -2.42]) {
      points.push([s * beam(z) * 0.86, sheer(z) + 0.46, z])
      y.rod([s * beam(z) * 0.86, sheer(z), z], [s * beam(z) * 0.86, sheer(z) + 0.46, z], 0.018, steel)
    }
    y.wire(points, 0.021, steel, 34, false, 6)
    y.wire(
      points.map((p): Pt => [p[0], p[1] - 0.24, p[2]]),
      0.014,
      steel,
      30,
      false,
      5,
    )
  }
  y.box([0, sheer(BOW) + 0.02, BOW + 0.12], [0.38, 0.08, 0.55], iron, 0.03)
  y.rod([0, sheer(BOW) + 0.06, BOW - 0.02], [0, sheer(BOW) + 0.06, BOW - 0.32], 0.05, steel)
  for (const z of [1.0, 2.1, 3.2, 4.25]) {
    for (const s of [-1, 1]) {
      const x = s * beam(z) * 0.93
      y.rod([x, sheer(z), z], [x, sheer(z) + 0.52, z], 0.02, steel)
    }
  }
  for (const s of [-1, 1]) {
    const pts: Pt[] = []
    for (const z of [0.85, 1.8, 2.7, 3.6, 4.4]) pts.push([s * beam(z) * 0.93, sheer(z) + 0.52, z])
    y.wire(pts, 0.024, steel, 32, false, 6)
    y.wire(
      pts.map((p): Pt => [p[0], p[1] - 0.26, p[2]]),
      0.015,
      steel,
      28,
      false,
      5,
    )
  }
}

function pilothouse(y: Yard) {
  // Lower cabin and raised pilothouse.
  y.box([0, 1.5, -0.82], [1.82, 0.86, 2.92], hullNavy, 0.13)
  y.box([0, 1.28, -0.82], [1.84, 0.16, 2.9], stripe, 0.06)
  y.box([0, 1.96, -0.72], [1.72, 0.54, 2.56], cabin, 0.1)
  y.box([0, 2.125, -0.76], [1.88, 0.13, 2.78], cabin, 0.075)
  y.box([0, 2.185, -0.76], [1.64, 0.055, 2.54], trim, 0.03)
  // Side windows and doors.
  for (const s of [-1, 1]) {
    for (const [z, w, glow] of [
      [-1.58, 0.74, 0.55],
      [-0.66, 0.72, 0.42],
      [0.2, 0.34, 0.3],
    ] as [number, number, number][]) {
      y.box([s * 0.868, 1.82, z], [0.034, 0.46, w], iron, 0.035)
      y.box([s * 0.886, 1.82, z], [0.026, 0.38, w - 0.07], glass(glow), 0.03)
    }
    y.rod([s * 0.866, 1.56, -1.78], [s * 0.866, 1.56, 0.34], 0.022, steel)
    y.box([s * 0.9, 1.69, 0.12], [0.04, 0.12, 0.16], black, 0.02)
    y.box([s * 0.865, 1.42, -0.95], [0.04, 0.06, 1.7], aluDark, 0.012)
    y.rod([s * 0.78, 2.2, -1.95], [s * 0.78, 2.2, 0.5], 0.022, steel)
    for (const z of [-1.75, -0.95, -0.15, 0.42])
      y.rod([s * 0.78, 2.19, z], [s * 0.78, 2.29, z], 0.02, steel)
  }
  // Raked three-pane windscreen.
  for (const [x, w, glow] of [
    [-0.58, 0.56, 0.62],
    [0, 0.58, 0.7],
    [0.58, 0.56, 0.62],
  ] as [number, number, number][]) {
    y.box([x, 1.83, -2.26], [w + 0.06, 0.68, 0.075], iron, 0.035, [0.4, 0, 0])
    y.box([x, 1.83, -2.275], [w - 0.04, 0.58, 0.05], glass(glow), 0.028, [0.4, 0, 0])
  }
  y.box([0, 2.02, 0.54], [1.26, 0.66, 0.055], iron, 0.04)
  y.box([0, 2.04, 0.57], [1.04, 0.52, 0.036], glass(0.35), 0.035)
  y.rod([0.58, 1.92, 0.57], [0.58, 1.92, 0.66], 0.03, steel)
  // Interior warm light under the roof edge.
  y.box([0, 2.07, -0.85], [0.34, 0.03, 0.22], lamp, 0.015)
  // Aft workbench and gear locker at the back of the cabin.
  y.box([0, 1.36, 0.32], [1.36, 0.52, 0.5], aluDark, 0.045)
}

function mast(y: Yard) {
  // Radar arch carrying the two working deck floods.
  for (const s of [-1, 1]) {
    y.rod([s * 0.7, 2.17, 0.32], [s * 0.92, 2.55, 0.3], 0.052, alu)
    y.rod([s * 0.92, 2.2, 0.38], [s * 0.92, 2.52, 0.3], 0.032, steel)
    y.box([s * 0.92, 2.56, 0.3], [0.22, 0.15, 0.2], iron, 0.035)
    y.box([s * 0.92, 2.475, 0.3], [0.155, 0.03, 0.13], hot, 0.012)
  }
  y.rod([-0.96, 2.55, 0.3], [0.96, 2.55, 0.3], 0.048, alu)
  y.box([0, 2.55, 0.3], [0.46, 0.08, 0.36], aluDark, 0.025)
  y.rod([-0.42, 2.56, 0.3], [-0.42, 2.88, 0.3], 0.022, steel)
  y.rod([0.42, 2.56, 0.3], [0.42, 2.88, 0.3], 0.022, steel)
  y.sphere([-0.42, 2.9, 0.3], [0.055, 0.04, 0.055], lamp)
  y.sphere([0.42, 2.9, 0.3], [0.045, 0.045, 0.045], strobe)
  // SATCOM dome and antennas.
  y.rod([-0.56, 2.19, -1.28], [-0.56, 2.36, -1.28], 0.04, steel)
  y.sphere([-0.56, 2.44, -1.28], [0.17, 0.15, 0.17], cabin)
  y.rod([0.62, 2.19, -0.15], [0.62, 2.92, -0.15], 0.017, black)
  y.rod([-0.66, 2.19, -0.05], [-0.66, 2.86, -0.05], 0.017, black)
  // Searchlight mast on the forward roof.
  y.rod([0, 2.17, -1.58], [0, 2.73, -1.58], 0.048, steel)
  y.box([0, 2.75, -1.58], [0.26, 0.12, 0.22], iron, 0.04)
  y.sphere([0, 2.82, -1.58], [0.135, 0.125, 0.13], lamp)
  y.box([0, 2.82, -1.68], [0.27, 0.22, 0.06], iron, 0.055)
  // Horn and navigation lights.
  y.rod([0.24, 2.2, -1.88], [0.24, 2.3, -1.88], 0.035, steel)
  y.rod([0.24, 2.32, -1.88], [0.24, 2.36, -2.05], 0.05, steel, 0.075)
  for (const s of [-1, 1]) {
    y.box([s * 1.015, 1.98, -1.8], [0.07, 0.1, 0.16], black, 0.025)
    y.sphere([s * 1.05, 1.98, -1.82], [0.036, 0.036, 0.036], s > 0 ? navGreen : navRed)
  }
}

function armament(y: Yard) {
  // Remote .50 calibre weapon station on the foredeck.
  y.rod([0, sheer(-2.88), -2.88], [0, 1.72, -2.88], 0.16, aluDark, 0.14, 12)
  y.box([0, 1.7, -2.88], [0.52, 0.12, 0.52], iron, 0.05)
  y.box([0, 1.96, -2.78], [0.42, 0.42, 0.58], aluDark, 0.08)
  y.box([0.08, 1.96, -3.06], [0.2, 0.2, 0.12], iron, 0.03)
  y.rod([0.08, 1.98, -3.1], [0.08, 1.98, -4.2], 0.042, black)
  y.rod([0.08, 1.98, -4.2], [0.08, 1.98, -4.3], 0.06, iron, 0.052, 10)
  for (let i = 0; i < 5; i++)
    y.box([0.08, 1.98, -3.3 - i * 0.12], [0.11, 0.11, 0.036], iron, 0.012)
  y.box([-0.25, 2.08, -2.86], [0.22, 0.26, 0.34], steel, 0.05)
  y.box([-0.31, 2.12, -3.02], [0.11, 0.11, 0.05], glass(0.5), 0.03)
  y.box([-0.31, 1.92, -3.02], [0.11, 0.08, 0.05], glass(0.25), 0.03)
  y.box([0.3, 1.88, -2.72], [0.24, 0.3, 0.42], iron, 0.04)
  y.rod([-0.1, 2.23, -2.62], [-0.1, 2.38, -2.62], 0.02, black)
  // Cover the empty foredeck with a hatch and line locker.
  y.box([0.33, 1.25, -3.78], [0.5, 0.08, 0.62], aluDark, 0.03, [0.075, 0, 0])
  y.box([-0.32, 1.24, -3.8], [0.2, 0.06, 0.2], black, 0.02)

  // Two pintle-mounted M240B machine guns on the aft deck.
  for (const s of [-1, 1]) {
    const x = s * 0.68
    const base = sheer(3.05) + 0.06
    y.rod([x, base, 3.05], [x, base + 0.35, 3.05], 0.06, aluDark, 0.045, 12)
    y.rod([x, base + 0.35, 3.05], [x, base + 0.35, 3.05], 0.06, iron)
    y.box([x, base + 0.58, 3.05], [0.05, 0.48, 0.05], steel, 0.018)
    y.box([x, base + 0.62, 2.86], [0.16, 0.18, 0.82], black, 0.035)
    y.rod([x, base + 0.64, 2.46], [x, base + 0.64, 1.86], 0.028, iron, 0.024, 8)
    y.rod([x, base + 0.64, 1.86], [x, base + 0.64, 1.76], 0.04, black, 0.036, 8)
    y.box([x + s * 0.12, base + 0.47, 3.1], [0.18, 0.24, 0.28], iron, 0.03)
    y.box([x, base + 0.83, 3.18], [0.06, 0.1, 0.15], steel, 0.02)
    y.box([x, base + 0.63, 3.3], [0.05, 0.09, 0.13], steel, 0.02)
    // Armoured gun shield.
    y.box([x + s * 0.02, base + 0.65, 3.42], [0.48, 0.42, 0.035], aluDark, 0.04, [0.1, 0, 0])
    y.box([x + s * 0.02, base + 0.75, 3.44], [0.28, 0.11, 0.028], glass(0.35), 0.025, [0.1, 0, 0])
  }
  // Ammunition lockers under the gun mounts.
  for (const s of [-1, 1]) {
    y.box([s * 0.68, 1.36, 3.55], [0.52, 0.42, 0.72], aluDark, 0.055)
    y.rod([s * 0.68, 1.57, 3.2], [s * 0.68, 1.57, 3.3], 0.025, steel)
  }
}

function outboards(y: Yard) {
  for (const s of [-1, 1]) {
    const x = s * 0.58
    // Transom bracket, clamp and hydraulic tilt ram.
    y.box([x, 0.92, STERN + 0.17], [0.32, 0.66, 0.16], aluDark, 0.04)
    y.rod([x, 0.62, STERN + 0.08], [x, 1.0, STERN + 0.32], 0.045, steel)
    y.box([x, 0.92, STERN + 0.32], [0.2, 0.42, 0.18], iron, 0.04)
    // Cowling with rescue-orange accent band and dark lower cowl.
    y.box([x, 1.34, STERN + 0.44], [0.54, 0.68, 0.9], engine, 0.12)
    y.box([x, 1.48, STERN + 0.44], [0.552, 0.13, 0.82], stripe, 0.045)
    y.box([x, 1.12, STERN + 0.42], [0.46, 0.2, 0.76], black, 0.07)
    y.sphere([x, 1.67, STERN + 0.32], [0.24, 0.1, 0.32], engine)
    y.box([x, 1.64, STERN + 0.7], [0.36, 0.045, 0.2], black, 0.02)
    // Midsection and underwater gearcase with propeller.
    y.box([x, 0.72, STERN + 0.48], [0.28, 0.56, 0.48], engine, 0.09)
    y.box([x, 0.25, STERN + 0.5], [0.2, 0.42, 0.3], aluDark, 0.07)
    y.sphere([x, -0.2, STERN + 0.5], [0.2, 0.16, 0.34], iron)
    y.box([x, -0.36, STERN + 0.5], [0.07, 0.22, 0.42], aluDark, 0.03)
    y.rod([x, -0.2, STERN + 0.66], [x, -0.2, STERN + 0.8], 0.085, steel, 0.065, 12)
    y.sphere([x, -0.2, STERN + 0.82], [0.085, 0.085, 0.06], bronze)
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3 + (s > 0 ? 0.2 : -0.1)
      y.box(
        [x + Math.cos(a) * 0.17, -0.2 + Math.sin(a) * 0.17, STERN + 0.83],
        [0.2, 0.055, 0.025],
        bronze,
        0.012,
        [0, 0, a],
      )
    }
    // Steering link and fuel line.
    y.wire(
      [
        [x + s * 0.12, 1.0, STERN + 0.05],
        [x + s * 0.2, 0.8, STERN + 0.22],
        [x + s * 0.18, 0.55, STERN + 0.36],
      ],
      0.018,
      rubber,
      14,
      false,
      5,
    )
  }
}

function cockpitGear(y: Yard) {
  // Helm seat, leaning post and transom bench on the aft deck.
  y.box([0, 1.4, 1.32], [0.64, 0.56, 0.56], [0x2a3035, 0.67, 0.05], 0.09)
  y.box([0, 1.7, 1.52], [0.66, 0.54, 0.16], [0x2a3035, 0.67, 0.05], 0.07, [-0.14, 0, 0])
  y.rod([0, 1.1, 1.32], [0, 1.16, 1.32], 0.11, steel)
  y.box([0, 1.42, 4.25], [1.22, 0.5, 0.42], [0x2a3035, 0.67, 0.05], 0.08)
  y.box([0, 1.69, 4.43], [1.22, 0.44, 0.12], [0x2a3035, 0.67, 0.05], 0.06, [-0.12, 0, 0])
  // Coiled mooring line on a deck cleat and a towing bitt.
  const coil: Pt[] = []
  for (let i = 0; i <= 44; i++) {
    const a = i * 0.55
    coil.push([-0.42 + 0.2 * Math.cos(a), 1.115 + 0.03 * Math.sin(a * 0.3), 2.15 + 0.16 * Math.sin(a) + i * 0.001])
  }
  y.wire(coil, 0.022, rope, 60, false, 6)
  for (const s of [-1, 1]) y.rod([s * 0.14, 1.1, 1.98], [s * 0.14, 1.32, 1.98], 0.055, steel)
  y.rod([-0.14, 1.32, 1.98], [0.14, 1.32, 1.98], 0.05, steel)
  // Deck hatch and coaming lockers.
  y.box([0.55, 1.13, 2.7], [0.52, 0.04, 0.56], aluDark, 0.03)
  y.ring([0.55, 1.16, 2.55], 0.055, 0.015, steel, [Math.PI / 2, 0, 0])
  for (const s of [-1, 1]) {
    y.box([s * 1.02, 1.33, 1.15], [0.32, 0.4, 0.86], aluDark, 0.055)
    y.box([s * 1.18, 1.34, 1.15], [0.03, 0.28, 0.7], hullNavy, 0.025)
  }
  // Life ring mounted on the cabin aft bulkhead.
  y.ring([0, 1.62, 0.62], 0.24, 0.07, stripe, [0, 0, 0])
  y.ring([0, 1.62, 0.6], 0.24, 0.025, trim, [0, 0, 0], Math.PI)
}

export function rbs3(y: Yard) {
  hull(y)
  pilothouse(y)
  mast(y)
  armament(y)
  outboards(y)
  cockpitGear(y)
}
