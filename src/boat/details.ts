import { black, bronze, enamel, iron, orange, rope, rubber, steel, trim, Yard, type Pt } from './yard.ts'
import { TAU } from '../simulation/math.ts'

// Aft working gear. Keep the centre walkway free between the transom and the door.
export function fittings(y: Yard) {
  for (const s of [-1, 1]) {
    const x = s * 1.05
    for (let i = 0; i < 3; i++) {
      const z = 0.49 + i * 0.224
      y.rod([x, 4.08, z], [s * 1.44, 4.08, z], 0.018, iron)
    }
    // Rubber strakes, bolts and drains in the transom.
    y.rod([s * 1.844, 1.152, 6.266], [s * 1.393, 1.152, 6.266], 0.059, rubber)
    y.rod([s * 0.427, 1.187, 6.268], [s * 0.424, 0.067, 6.238], 0.046, iron)
    y.box([s * 0.702, 1.036, 6.271], [0.358, 0.154, 0.042], iron, 0.016)
    y.box([s * 0.702, 1.032, 6.296], [0.317, 0.104, 0.018], black, 0.008)
    for (let j = 0; j < 3; j++)
      y.box([s * 0.702, 0.992 + j * 0.041, 6.312], [0.304, 0.012, 0.008], steel)
    for (let j = 0; j < 9; j++) {
      const z = 5.648 - 0.662 * j
      const u = s * (2.066 + 0.025 * Math.sin(j))
      y.sphere([u, 1.104 - 0.018 * z, z], [0.021, 0.021, 0.021], bronze)
    }
    for (const h of [0.58, 0.95]) {
      const bx = 1.875 * s
      y.rod([bx - 0.134, h, 6.392], [bx + 0.134, h, 6.392], 0.028, iron)
      for (const ox of [-0.097, 0.097]) y.rod([bx + ox, h, 6.386], [bx + ox, h, 6.43], 0.023, steel)
    }
    // Round service ports and narrow running board.
    for (const z of [-2.463, 0.839]) {
      const h = 2.17
      y.rod([1.45 * s, h, z], [1.509 * s, h, z], 0.138, iron, 0.133, 20)
      y.rod([1.502 * s, h, z], [1.528 * s, h, z], 0.108, steel, 0.099, 18)
      y.rod([1.53 * s, h - 0.061, z], [1.53 * s, h + 0.061, z], 0.018, bronze)
    }
    y.box([s * 1.515, 1.736, -0.654], [0.126, 0.084, 4.406], iron, 0.018, [0.058, 0, 0])
    // External conduits run up to the roof and around the door.
    const px = s * 1.272
    y.wire(
      [
        [s * 1.452, 1.788, 1.576],
        [px, 2.35, 1.854],
        [px, 3.61, 1.813],
        [s * 1.18, 3.714, 1.806],
        [s * 0.32, 3.746, 1.815],
        [s * 0.237, 3.891, 1.821],
      ],
      0.019,
      rubber,
      33,
    )
    for (const h of [2.501, 3.212, 3.56]) y.box([px, h, 1.833], [0.066, 0.041, 0.09], steel)
    y.rod([1.398 * s, 1.53, 2.118], [1.398 * s, 1.62, 2.118], 0.057, iron)
    y.rod([1.398 * s, 1.565, 2.113], [1.398 * s, 1.716, 2.348], 0.042, steel)
    // Door steps and retaining clamps.
    for (let j = 0; j < 4; j++) {
      y.rod([s * 0.382, 1.521, 1.986 + j * 0.074], [s * 0.382, 1.555, 1.986 + j * 0.074], 0.013, steel)
    }
  }
  y.box([-0.126, 1.487, 2.05], [1.078, 0.125, 0.338], iron, 0.012)
  for (let j = 0; j < 6; j++)
    y.rod([-0.627, 1.557, 1.946 + 0.05 * j], [0.38, 1.557, 1.946 + 0.05 * j], 0.009, steel)
  // Mooring winch and rope on the working deck.
  y.box([-1.179, 1.501, 3.088], [0.742, 0.248, 0.715], iron, 0.047, [0.036, 0, 0])
  for (const z of [2.813, 3.378]) {
    y.box([-1.179, 1.738, z], [0.432, 0.434, 0.082], enamel, 0.039)
    y.rod([-1.179, 1.845, z - 0.041], [-1.179, 1.845, z + 0.041], 0.283, iron, 0.283, 24)
    y.rod([-1.179, 1.845, z - 0.072], [-1.179, 1.845, z + 0.072], 0.092, steel, 0.079, 14)
  }
  const ropePath: Pt[] = []
  for (let i = 0; i <= 158; i++) {
    const a = i * 0.49
    ropePath.push([-1.179 + 0.2 * Math.cos(a), 1.845 + 0.204 * Math.sin(a), 2.863 + i * 0.00287])
  }
  y.wire(ropePath, 0.02, rope, 176)
  y.wire(
    [
      [-1.366, 1.86, 3.283],
      [-1.457, 1.756, 3.42],
      [-1.606, 1.406, 3.672],
      [-1.775, 1.36, 4.33],
      [-1.788, 1.318, 5.11],
      [-1.683, 1.33, 5.654],
      [-1.451, 1.496, 5.938],
    ],
    0.023,
    rope,
    48,
  )
  // Central towing eye and bow mooring gear.
  y.box([-0.132, 0.999, 6.294], [0.546, 0.352, 0.066], enamel, 0.028)
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8
    y.rod(
      [-0.132 + 0.212 * Math.cos(a), 0.999 + 0.127 * Math.sin(a), 6.31],
      [-0.132 + 0.212 * Math.cos(a), 0.999 + 0.127 * Math.sin(a), 6.354],
      0.016,
      steel,
    )
  }
  y.ring([-0.132, 1, 6.398], 0.094, 0.023, iron, [0, Math.PI / 2, 0])
  y.box([0, 2.237, -5.248], [0.697, 0.162, 0.832], iron, 0.04, [0.195, 0, 0])
  for (const x of [-0.178, 0.178]) {
    y.rod([x, 2.24, -5.224], [x, 2.572, -5.224], 0.079, steel)
    y.rod([x, 2.553, -5.224], [x, 2.598, -5.224], 0.117, iron)
  }
  y.rod([0, 2.325, -5.736], [0, 2.583, -6.566], 0.039, black)
  // Safety orange housing for the roof searchlight and a small instrument pod.
  y.box([-0.792, 4.113, 0.13], [0.623, 0.106, 0.61], orange, 0.035)
  y.rod([-0.792, 4.136, 0.13], [-0.792, 4.291, 0.13], 0.211, trim, 0.19, 20)
  y.sphere([-0.792, 4.283, 0.13], [0.19, 0.134, 0.19], trim)
  y.ring([-0.792, 4.263, 0.13], 0.195, 0.01, iron, [Math.PI / 2, 0, 0])
}
