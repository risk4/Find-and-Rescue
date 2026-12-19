import { randomStream, smooth, TAU } from '../simulation/math.ts'

// The nearest front in a long, travelling train of exceptional swells.
// Course and speed of the boat determine if and when it intercepts a crest.
export class RogueWave {
  x = 0
  z = 0
  nx = 0
  nz = -1
  distance = 0
  amplitude = 0
  phase = 0
  /** Weather amplitude multiplier; 1 preserves the legacy storm. */
  gain = 1
  private spacing = 6350
  private seed = 0
  private leading = 0
  private current = NaN
  private peak = 0
  private offset = 0

  setWeather(seed: number) {
    const rand = randomStream(seed)
    const angle = rand() * TAU
    this.nx = Math.sin(angle)
    this.nz = -Math.cos(angle)
    this.x = rand() * 800 - 400
    this.z = rand() * 800 - 400
    this.spacing = 4800 + rand() * 3450
    this.leading = this.spacing * (0.24 + 0.52 * rand())
    this.seed = seed
    this.current = NaN
  }

  update(t: number, x: number, z: number) {
    const along = (x - this.x) * this.nx + (z - this.z) * this.nz
    const leading = this.leading - 29 * t
    const id = Math.round((along - leading) / this.spacing)
    if (id !== this.current) {
      const rand = randomStream(this.seed ^ Math.imul(id, 0x51d7348d))
      this.peak = 121 + 23 * rand()
      // Irregular spacing between packets, bounded so the nearest one only
      // changes when both are beyond the visible range.
      this.offset = this.spacing * (rand() - 0.5) * 0.28
      this.current = id
    }
    this.distance = leading + id * this.spacing + this.offset
    this.phase = t * 0.41
    const d = along - this.distance
    // Distant packets are lost in the storm haze. At sailing distance the
    // profile is identical for every observer and independent of the camera.
    this.amplitude = this.gain > 0 ? this.peak * this.gain * (1 - smooth(710, 1220, Math.abs(d))) : 0
    return 0.13 * (1 - smooth(175, 550, Math.abs(d))) + 0.87 * Math.exp(-((d + 31) ** 2) / 15600)
  }

  bend(s: number) {
    return 12 * Math.sin(0.018 * s + this.phase * 0.4) + 3.6 * Math.sin(0.063 * s - this.phase)
  }

  // Vertical speed of the travelling face, inherited by the thrown spray.
  velocity(x: number, z: number) {
    if (!this.amplitude) return 0
    return (this.height(x + this.nx, z + this.nz) - this.height(x - this.nx, z - this.nz)) * 14.5
  }

  // This profile and its slope are evaluated per vertex in surface.vert.glsl.
  height(x: number, z: number) {
    if (!this.amplitude) return 0
    const dx = x - this.x,
      dz = z - this.z
    const s = dz * this.nx - dx * this.nz
    const d = dx * this.nx + dz * this.nz - this.distance + this.bend(s)
    if (d < -360 || d > 570) return 0
    const ridge =
      0.96 + 0.092 * Math.sin(s * 0.025 - this.phase * 0.55) + 0.029 * Math.sin(s * 0.088 + this.phase)
    const a = d / (d < 0 ? 78 : 136)
    const b = (d + 129) / 59
    const c = (d - 212) / 87
    return (
      this.amplitude * (ridge * Math.exp(-a * a) - 0.122 * Math.exp(-b * b) - 0.054 * Math.exp(-c * c))
    )
  }
}
