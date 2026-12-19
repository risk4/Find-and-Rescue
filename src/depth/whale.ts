import { DoubleSide, Mesh, ShaderMaterial } from 'three'
import type { World } from '../render/world.ts'
import { TAU } from '../simulation/math.ts'
import { Surface } from './mesh.ts'
import refraction from './refraction.glsl?raw'
import vertex from './whale.vert.glsl?raw'
import fragment from './whale.frag.glsl?raw'

// Longitudinal stations from rostrum to caudal peduncle, in metres.
// Each row is longitudinal position, centre height, width and height radii.
const stations = [
  [26.2, 0.24, 0.04, 0.04],
  [26.12, 0.23, 1.65, 1.2],
  [25.89, 0.21, 2.98, 2.06],
  [25.43, 0.19, 4.12, 2.84],
  [24.6, 0.18, 5.08, 3.57],
  [23, 0.15, 5.85, 4.05],
  [20, 0.09, 6.29, 4.41],
  [17, 0.01, 6.52, 4.73],
  [14, 0.0, 6.61, 4.92],
  [11, -0.06, 6.62, 5.03],
  [7, -0.12, 6.6, 5.28],
  [3, -0.14, 6.45, 5.39],
  [0, -0.09, 6.18, 5.36],
  [-4, 0.06, 5.51, 4.97],
  [-8, 0.16, 4.41, 4.25],
  [-11, 0.19, 3.21, 3.44],
  [-14, 0.1, 2.01, 2.46],
  [-17, -0.03, 1.19, 1.72],
  [-19, -0.04, 1.02, 1.03],
  [-21.3, -0.07, 1.74, 0.58],
  [-23.8, -0.09, 1.21, 0.19],
  [-24.3, -0.09, 0.02, 0.02],
]

function anatomy() {
  const skin = new Surface()
  skin.patch(80, 56, 0, (u, v) => {
    const k = u * (stations.length - 1)
    const i = Math.min(stations.length - 2, Math.floor(k))
    const a = stations[i],
      b = stations[i + 1],
      f = k - i
    const [x, y, width, height] = a.map((q, j) => q + (b[j] - q) * f)
    const angle = TAU * (v - 0.5)
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const keel =
      Math.exp(-(((x - 19) / 5.2) ** 2)) * (0.39 * Math.exp(-s * s * 54) + 0.12 * Math.cos(s * 11))
    return [x, y + height * c + keel * Math.max(0, c), width * s]
  })

  for (const side of [-1, 1]) {
    // The two swept flukes overlap at the root and separate at the notch.
    skin.patch(44, 16, 1, (u, v) => {
      const a = v * TAU
      const chord = (1 - u ** 2.8) ** 0.58
      const lead = -18.7 - 9.3 * u ** 1.84
      const trail = -23.9 - 4.1 * u - 1.79 * Math.sin(u * 5.85) - 0.094 * Math.sin(74 * u)
      const x = lead - (lead - trail) * (0.5 + 0.5 * Math.cos(a))
      return [x, -0.08 - 0.53 * u + 1.07 * u ** 4 + Math.sin(a) * 0.75 * chord, side * u * 11.34]
    })
    // Tubercles on the leading edges and a finer scalloped trailing edge.
    skin.patch(50, 16, 2, (u, v) => {
      const a = TAU * v
      const chord = (1 - u ** 2.35) ** 0.54
      const base = 9.7 - 10.1 * u + 1.12 * Math.sin(u * 3.6)
      const z = side * (4.54 + 9.45 * u)
      const bumps = (Math.sin(u * 67) * 0.109 + Math.cos(u * 36) * 0.087) * chord
      return [
        base + chord * (3.15 + 0.63 * Math.sin(u * 5.3)) * Math.cos(a) + bumps,
        -1.32 - 2.13 * Math.sin(u * 2.46) + chord * (0.63 * Math.sin(a) + 0.2 * Math.cos(a)),
        z,
      ]
    })
    skin.patch(14, 10, 4, (u, v) => {
      const a = TAU * u,
        b = Math.PI * v
      return [
        15.34 + 0.28 * Math.cos(a) * Math.sin(b),
        0.36 + 0.19 * Math.cos(b),
        side * (6.54 + 0.13 * Math.sin(a) * Math.sin(b)),
      ]
    })
  }
  skin.patch(18, 12, 3, (u, v) => {
    const span = (1 - u) ** 0.77
    return [
      -8.25 - 2.93 * u + 2.13 * Math.cos(v * TAU) * span,
      3.55 + 1.76 * u,
      0.45 * span * Math.sin(v * TAU),
    ]
  })
  return skin.geometry()
}

export function makeWhale(world: World) {
  return new Mesh(
    anatomy(),
    new ShaderMaterial({
      uniforms: {
        uHull: world.uHull,
        uFoam: world.uFoam,
        uSteel: world.uSteel,
        uTime: world.uTime,
        uFlash: world.uFlash,
      },
      side: DoubleSide,
      vertexShader: refraction + vertex,
      fragmentShader: fragment,
    }),
  )
}
