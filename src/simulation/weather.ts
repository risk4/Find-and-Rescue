// Weather modes scale the same sea, rain, lightning, sky and audio systems so
// every setting stays tied to one coherent sea state. 'storm' reproduces the
// legacy gale exactly (all multipliers are 1).

export type WeatherMode = 'clear' | 'rain' | 'storm' | 'random'
export type WeatherKind = Exclude<WeatherMode, 'random'>

export interface WeatherParams {
  /** Multiplier for the long swell, short chop and capillary ripple bands. */
  swell: number
  chop: number
  ripple: number
  /** Surge modulation range and rogue-wave amplitude multiplier. */
  surge: number
  rogue: number
  /** Visible rain density (0 = dry) and wind bed strength. */
  rain: number
  wind: number
  /** Lightning frequency and stroke brightness; 0 disables strikes. */
  lightningRate: number
  lightningPower: number
  /** 0 = storm overcast, 1 = clear daylight sky. */
  clear: number
  /** Post-process exposure multiplier. */
  exposure: number
}

export interface WeatherSpec extends WeatherParams {
  id: WeatherKind
  label: string
  description: string
}

export const weatherModes: readonly WeatherMode[] = ['clear', 'rain', 'storm', 'random']

export const weatherSpecs: Record<WeatherKind, WeatherSpec> = {
  clear: {
    id: 'clear',
    label: 'Cerah',
    description: 'Laut tenang, langit cerah, tanpa hujan atau petir',
    swell: 0.38,
    chop: 0.5,
    ripple: 0.72,
    surge: 0.35,
    rogue: 0,
    rain: 0,
    wind: 0.35,
    lightningRate: 0,
    lightningPower: 0,
    clear: 1,
    exposure: 1.24,
  },
  rain: {
    id: 'rain',
    label: 'Hujan',
    description: 'Hujan lebat, ombak sedang, petir jarang',
    swell: 0.72,
    chop: 0.82,
    ripple: 0.9,
    surge: 0.68,
    rogue: 0.42,
    rain: 0.72,
    wind: 0.68,
    lightningRate: 0.36,
    lightningPower: 0.72,
    clear: 0.12,
    exposure: 0.95,
  },
  storm: {
    id: 'storm',
    label: 'Badai',
    description: 'Badai penuh, ombak besar, petir & gelombang raksasa',
    swell: 1,
    chop: 1,
    ripple: 1,
    surge: 1,
    rogue: 1,
    rain: 1,
    wind: 1,
    lightningRate: 1,
    lightningPower: 1,
    clear: 0,
    exposure: 1,
  },
}

const numericKeys: (keyof WeatherParams)[] = [
  'swell',
  'chop',
  'ripple',
  'surge',
  'rogue',
  'rain',
  'wind',
  'lightningRate',
  'lightningPower',
  'clear',
  'exposure',
]

export function isWeatherMode(value: unknown): value is WeatherMode {
  return value === 'clear' || value === 'rain' || value === 'storm' || value === 'random'
}

export function isWeatherKind(value: unknown): value is WeatherKind {
  return value === 'clear' || value === 'rain' || value === 'storm'
}

export function weatherParams(spec: WeatherSpec): WeatherParams {
  const out = {} as WeatherParams
  for (const key of numericKeys) out[key] = spec[key]
  return out
}

// Small deterministic PRNG for the random weather schedule. Keeping it local
// makes the "random" mode reproducible from a session seed in tests.
function seeded(seed: number) {
  let state = (seed >>> 0) || 1
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
}

export class Weather {
  mode: WeatherMode
  /** The kind currently being blended towards (for random, the latest roll). */
  kind: WeatherKind
  /** Smoothed numeric values consumed by the sea, shaders, lightning and audio. */
  readonly current: WeatherParams = weatherParams(weatherSpecs.storm)
  private target: WeatherSpec = weatherSpecs.storm
  private readonly rand: () => number
  private timer = 0
  private nextShift = 60
  private changes = 0

  constructor(mode: WeatherMode = 'storm', seed = 1) {
    this.mode = mode
    this.rand = seeded(seed)
    this.kind = mode === 'random' ? this.rollKind() : mode
    this.target = weatherSpecs[this.kind]
    if (mode === 'random') this.nextShift = this.shiftDelay()
    Object.assign(this.current, weatherParams(this.target))
  }

  /** Number of automatic random rolls performed so far. */
  get rolls() {
    return this.changes
  }

  private shiftDelay() {
    return 42 + this.rand() * 36
  }

  private rollKind(previous?: WeatherKind): WeatherKind {
    const kinds: WeatherKind[] = ['clear', 'rain', 'storm']
    let kind = kinds[Math.min(2, Math.floor(this.rand() * 3))]
    if (previous && kind === previous) kind = kinds[(kinds.indexOf(kind) + 1 + Math.floor(this.rand() * 2)) % 3]
    return kind
  }

  /** Returns true when the resolved weather kind changed. */
  setMode(mode: WeatherMode, immediate = false): boolean {
    const wasRandom = this.mode === 'random'
    this.mode = mode
    let next: WeatherKind
    if (mode === 'random') {
      next = this.rollKind(wasRandom ? this.kind : undefined)
      this.timer = 0
      this.nextShift = this.shiftDelay()
    } else {
      next = mode
    }
    const changed = next !== this.kind
    this.kind = next
    this.target = weatherSpecs[next]
    if (immediate) Object.assign(this.current, weatherParams(this.target))
    return changed
  }

  /** Advance blending and, in random mode, roll a new sea state when due. */
  update(dt: number) {
    if (!(dt > 0)) return
    if (this.mode === 'random') {
      this.timer += dt
      if (this.timer >= this.nextShift) {
        this.timer = 0
        this.nextShift = this.shiftDelay()
        this.kind = this.rollKind(this.kind)
        this.target = weatherSpecs[this.kind]
        this.changes++
      }
    }
    const blend = 1 - Math.exp(-dt * (this.mode === 'random' ? 0.5 : 1.35))
    for (const key of numericKeys) {
      const delta = this.target[key] - this.current[key]
      if (Math.abs(delta) < 1e-5) this.current[key] = this.target[key]
      else this.current[key] += delta * blend
    }
  }

  /** Current interpolated rain density, useful for droplet and wet-lens effects. */
  get rain() {
    return this.current.rain
  }
}
