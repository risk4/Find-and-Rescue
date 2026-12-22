export type ForestWeatherMode = 'clear' | 'cloudy' | 'fog' | 'snow'
export type ForestWeatherKind = ForestWeatherMode
export type ForestWeatherParamKey =
  | 'skyTop'
  | 'skyHorizon'
  | 'fogColor'
  | 'fogNear'
  | 'fogFar'
  | 'sun'
  | 'hemi'
  | 'exposure'
  | 'snow'
  | 'wind'

export type ForestWeatherParams = Record<ForestWeatherParamKey, number>

export interface ForestWeatherSpec extends ForestWeatherParams {
  id: ForestWeatherKind
  label: string
  description: string
}

export const forestWeatherModes: readonly ForestWeatherMode[] = ['clear', 'cloudy', 'fog', 'snow']

export const forestWeatherSpecs: Record<ForestWeatherKind, ForestWeatherSpec> = {
  clear: {
    id: 'clear',
    label: 'Cerah',
    description: 'Langit biru, sinar matahari keemasan menembus kanopi',
    skyTop: 0x5792c8,
    skyHorizon: 0xdbe5c8,
    fogColor: 0xc5d5b4,
    fogNear: 95,
    fogFar: 980,
    sun: 2.65,
    hemi: 1.15,
    exposure: 1.08,
    snow: 0,
    wind: 1,
  },
  cloudy: {
    id: 'cloudy',
    label: 'Gelap berawan',
    description: 'Mendung tebal, cahaya redup, angin lebih kencang',
    skyTop: 0x46515d,
    skyHorizon: 0x7f8b94,
    fogColor: 0x7f8b94,
    fogNear: 70,
    fogFar: 720,
    sun: 0.95,
    hemi: 1.4,
    exposure: 1.1,
    snow: 0,
    wind: 1.8,
  },
  fog: {
    id: 'fog',
    label: 'Kabut',
    description: 'Kabut pekat menutup jarak pandang di antara pepohonan',
    skyTop: 0x93a2a2,
    skyHorizon: 0xc4d0cb,
    fogColor: 0xc4d0cb,
    fogNear: 8,
    fogFar: 260,
    sun: 0.6,
    hemi: 1.45,
    exposure: 1.02,
    snow: 0,
    wind: 0.5,
  },
  snow: {
    id: 'snow',
    label: 'Bersalju',
    description: 'Langit pucat, salju turun perlahan di sela pepohonan',
    skyTop: 0x7f8e9e,
    skyHorizon: 0xd5dfe7,
    fogColor: 0xd5dfe7,
    fogNear: 40,
    fogFar: 520,
    sun: 0.8,
    hemi: 1.55,
    exposure: 1.1,
    snow: 1,
    wind: 1.4,
  },
}

const keys: ForestWeatherParamKey[] = [
  'skyTop',
  'skyHorizon',
  'fogColor',
  'fogNear',
  'fogFar',
  'sun',
  'hemi',
  'exposure',
  'snow',
  'wind',
]

const colorKeys = new Set<ForestWeatherParamKey>(['skyTop', 'skyHorizon', 'fogColor'])

export function isForestWeatherMode(value: unknown): value is ForestWeatherMode {
  return value === 'clear' || value === 'cloudy' || value === 'fog' || value === 'snow'
}

export function forestWeatherParams(spec: ForestWeatherSpec): ForestWeatherParams {
  const out = {} as ForestWeatherParams
  for (const key of keys) out[key] = spec[key]
  return out
}

function blendColor(from: number, to: number, t: number) {
  const fr = (from >> 16) & 0xff,
    fg = (from >> 8) & 0xff,
    fb = from & 0xff
  const tr = (to >> 16) & 0xff,
    tg = (to >> 8) & 0xff,
    tb = to & 0xff
  // Packed 8-bit channels cannot converge below one step, so settle on the
  // exact target once every channel is within rounding distance.
  if (Math.abs(fr - tr) <= 1 && Math.abs(fg - tg) <= 1 && Math.abs(fb - tb) <= 1) return to
  // Rounding a small blend step can collapse back to the same byte and stall
  // the transition, so nudge each changed channel at least one step forward.
  let r = Math.round(fr + (tr - fr) * t)
  let g = Math.round(fg + (tg - fg) * t)
  let b = Math.round(fb + (tb - fb) * t)
  if (r === fr && tr !== fr) r += Math.sign(tr - fr)
  if (g === fg && tg !== fg) g += Math.sign(tg - fg)
  if (b === fb && tb !== fb) b += Math.sign(tb - fb)
  return (r << 16) | (g << 8) | b
}

/** Smoothly blends forest sky, fog, light and snowfall between weather modes. */
export class ForestWeather {
  mode: ForestWeatherMode
  readonly current: ForestWeatherParams

  constructor(mode: ForestWeatherMode = 'clear') {
    this.mode = mode
    this.current = forestWeatherParams(forestWeatherSpecs[mode])
  }

  setMode(mode: ForestWeatherMode, immediate = false): boolean {
    const changed = mode !== this.mode
    this.mode = mode
    if (immediate) Object.assign(this.current, forestWeatherParams(forestWeatherSpecs[mode]))
    return changed
  }

  update(dt: number) {
    if (!(dt > 0)) return
    const target = forestWeatherSpecs[this.mode]
    const blend = 1 - Math.exp(-dt * 1.1)
    for (const key of keys) {
      const delta = target[key] - this.current[key]
      if (Math.abs(delta) < 1e-4) this.current[key] = target[key]
      else if (colorKeys.has(key)) this.current[key] = blendColor(this.current[key], target[key], blend)
      else this.current[key] += delta * blend
    }
  }
}
