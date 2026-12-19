import { DoubleSide, Mesh, ShaderMaterial } from 'three'
import { randomStream, TAU, smooth } from '../simulation/math.ts'
import type { World } from '../render/world.ts'
import { Surface } from './mesh.ts'
import refraction from './refraction.glsl?raw'
import vertex from './abyss.vert.glsl?raw'
import fragment from './abyss.frag.glsl?raw'

// Offset faults run through the masonry, interrupting several tiers at once.
// Rubble and sediment collect preferentially in those same sectors.
function collapse(angle: number) {
  const fault = (a: number, k: number) => Math.exp((Math.cos(angle - a) - 1) * k)
  return Math.min(
    1,
    1.08 * fault(-0.62, 18) + 0.83 * fault(-2.73, 28) + 0.67 * fault(1.65, 14) + 0.38 * fault(0.53, 42),
  )
}

export function makeAbyss(world: World, compact: boolean) {
  const stone = new Surface()
  const rand = randomStream(45734)
  function block(
    angle: number,
    span: number,
    inner: number,
    outer: number,
    bottom: number,
    top: number,
    tag: number,
    taper = 0,
    lean = 0,
    tilt = 0,
  ) {
    const at = (a: number, r: number, f: number): [number, number, number] => {
      const azimuth = angle + (a - 0.5) * span * (1 - taper * f)
      const radius = inner + (outer - inner) * (0.5 + (r - 0.5) * (1 - taper * f)) + lean * f
      const y = bottom + (top - bottom) * f + tilt * f * (0.8 * a - 0.61 * r - 0.1)
      return [radius * Math.cos(azimuth), y, radius * Math.sin(azimuth)]
    }
    const kind = tag + rand() * 0.34
    const slices = Math.max(1, Math.ceil(span * 7))
    const levels = compact ? 1 : Math.min(4, 1 + Math.floor((top - bottom) / 28))
    stone.patch(slices, 1, kind, (u, v) => at(u, v, 1))
    stone.patch(slices, levels, kind, (u, v) => at(u, 0, v))
    stone.patch(slices, levels, kind, (u, v) => at(u, 1, v))
    for (const side of [0, 1]) stone.patch(1, levels, kind, (u, v) => at(side, u, v))
  }

  // Rings of worn retaining walls descend past the extinction depth.
  for (let ring = 0; ring < 5; ring++) {
    const n = 42 + ring * 6,
      r = 27 - ring * 1.8
    const height = -9 - ring * 9.9 - ring * ring * 1.7
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5 * (ring % 2)) * TAU) / n
      const broken = collapse(a) * Math.exp(-0.33 * ring)
      const top = height - rand() * 0.64 - broken * (9 + rand() * 22)
      const shift = broken * (rand() - 0.6)
      block(a, (TAU / n) * 0.995, r + shift, r + 4, height - 41, top, 0, 0, shift, 3 * shift)
      if (i % 3 !== 1 && rand() > 0.023 + broken)
        block(a, (TAU / n) * 0.26, r - 0.89, r + 0.32, height - 31, top - rand() * 1.3, 1)
      if (rand() > 0.22 + broken)
        block(a, (TAU / n) * 0.93, r - 0.55, r + 0.16, top - 4.67, top - 4.32, 2)
    }
  }
  // Continue the shaft beyond the last terrace. Otherwise the strong
  // refraction at oblique angles can expose a sliver of unoccluded water.
  stone.patch(112, 7, 0, (u, v) => [Math.cos(TAU * u) * 20, -93 - 84 * v, Math.sin(TAU * u) * 20])
  stone.patch(112, 1, 0, (u, v) => [Math.cos(TAU * u) * v * 24, -174, Math.sin(TAU * u) * v * 24])
  for (let i = 0; i < 63; i++) {
    const a = (i * TAU) / 63
    const damage = collapse(a)
    const fracture = rand() ** 4 + damage * 1.8
    const h = -3.6 - 6.9 * fracture
    if (damage < 0.84 && rand() > 0.042) {
      block(a, 0.097, 28.3, 33, -26, h, 1, 0, -fracture * 0.8, fracture * (rand() - 0.5) * 7)
      if (rand() > 0.21 + damage) block(a, 0.093, 29.1, 31.8, h - 0.36, h + 0.49, 0)
    }
    block(a, 0.098, 33.4, 44, -34, -7.1 - rand() * 1.22 - 8.5 * damage, 0, 0, -damage, damage * 6)
    if (i % 7 !== 0 && rand() > 0.11 + damage) {
      block(a, 0.044, 34, 42.2, -15, -6.5 - rand() - 3 * damage, 1, 0.02, 0, 0.72)
      if (rand() > 0.5 + damage) block(a, 0.008, 34.3, 37 + 4 * rand(), -9, -6.09 - 3 * damage, 2)
    }
    block(a, 0.092, 43, 52, -36, -10.5 - 6 * rand(), 0)
    if (rand() > 0.28) block(a, 0.077, 52.5, 67, -54, -13 - rand() * 16, 1)
  }
  for (let i = 0; i < 9; i++) {
    const a = (i * TAU) / 9 + 0.08
    const damage = collapse(a)
    for (const side of [-1, 1]) {
      const b = a + side * 0.056
      const top = 3.4 - rand() ** 4 * 8.8
      block(b, 0.089, 34.3, 42.9, -33, -3.3 - 7 * damage, 1)
      if (rand() > 0.12 + damage)
        block(b, 0.071, 35.1, 41.6, -12, top, 3, 0.24, -1.89, 1 + rand() * 3.1)
    }
    if (damage < 0.51) block(a, 0.074, 29.5, 35, -24, 1.72 - 6 * damage, 3, 0.19, -7.44, 1.27)
    block(a, 0.136, 41, 87, -65, -11 - 11 * damage, 1)
    block(a, 0.081, 42, 117, -49, -9.2 - 8 * damage, 3)
    for (let k = 0; k < 7; k++) {
      const r = 48 + k * 8.2
      block(a, 0.198, r, r + 4.3, -35, -8 - k * 0.94 - damage * 12, 0, 0.08)
    }
  }

  // The irregular seabed overtops the broken edge and falls into the shaft.
  stone.patch(compact ? 164 : 238, compact ? 18 : 29, 5, (u, v) => {
    const a = TAU * u,
      damage = collapse(a)
    const r = 22 - 7 * damage + 144 * v ** 1.54
    const x = r * Math.cos(a),
      z = r * Math.sin(a)
    const hills =
      1.94 * Math.sin(x * 0.28 + Math.cos(z * 0.43)) +
      1.4 * Math.sin(z * 0.37 + x * 0.17) +
      0.69 * Math.sin(z * 1.41 + 0.94 * x) +
      0.43 * Math.cos(0.89 * z - 1.9 * x)
    const slope = 1 - smooth(18, 32, r + damage * 6)
    const floor =
      -12.6 + hills + damage * (9 + 3.6 * Math.cos(r * 0.17)) - slope * 39 - smooth(52, 156, r) * 12
    return [x, floor, z]
  })
  for (let i = 0; i < 130; i++) {
    const a = i * 2.39996
    const r = 45 + rand() ** 1.7 * 119
    block(
      a,
      (0.77 + rand() * 4.9) / r,
      r,
      r + rand() * 7 + 1.7,
      -76,
      -2.1 - 27 * rand() ** 1.5,
      3,
      0.04 + rand() * 0.37,
      rand() * 5 - 2,
      4 * rand() - 2,
    )
  }
  // Spalled blocks around the rim and a few toppled stelae.
  for (let i = 0; i < (compact ? 172 : 301); i++) {
    const a = rand() * TAU,
      damage = collapse(a)
    const r = 27 + rand() ** 1.5 * 29 - damage * 5
    const size = 0.34 + rand() ** 2.1 * (1.4 + damage * 2.4)
    const y = -10 + 5 * damage + rand() * 2
    block(
      a,
      (size * 1.57) / r,
      r,
      r + size * 1.41,
      y - 5,
      y + size,
      4,
      0.35,
      rand() - 0.6,
      2.3 * size * (rand() - 0.5),
    )
  }
  for (const a of [-2.7, -0.75, -0.58, 1.61]) {
    block(a, 0.106, 21 + rand() * 4, 42, -12, -1.9 - rand() * 3, 3, 0.2, -1, 6.3)
  }
  return new Mesh(
    stone.geometry(),
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: { uHull: world.uHull, uFoam: world.uFoam, uSteel: world.uSteel, uTime: world.uTime },
      vertexShader: refraction + vertex,
      fragmentShader: fragment,
    }),
  )
}
