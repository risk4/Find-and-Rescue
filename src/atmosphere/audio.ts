import { Vector3, type Camera } from 'three'
import { clamp, randomStream, smooth } from '../simulation/math.ts'
import type { Craft } from '../simulation/craft.ts'
import type { Encounters } from '../simulation/encounters.ts'
import { weatherSpecs, type WeatherParams } from '../simulation/weather.ts'

type Noise = {
  filter: BiquadFilterNode
  gain: GainNode
  source: AudioBufferSourceNode
}

// All audio is generated locally. Stereo, slightly offset beds prevent
// the surf and the rain occupying the same space as the motor and thunder.
class Mixer {
  readonly context: AudioContext
  private readonly master: GainNode
  private readonly dry: AudioBuffer
  private readonly rumble: AudioBuffer
  private readonly rain: Noise
  private readonly gust: Noise
  private readonly wash: Noise
  private readonly hiss: Noise
  private readonly undertow: Noise
  private readonly distant: GainNode
  private readonly calls: OscillatorNode[] = []
  private readonly below: StereoPannerNode
  private readonly motor: GainNode
  private readonly bow: StereoPannerNode
  private readonly stern: StereoPannerNode
  private readonly sky: StereoPannerNode
  private readonly right = new Vector3()
  private readonly offset = new Vector3()
  private readonly harmonics: OscillatorNode[] = []
  private readonly rotor: GainNode
  private readonly chop: OscillatorNode
  private readonly whine: OscillatorNode[] = []
  private readonly turbine: GainNode
  private readonly blades: Noise
  private readonly sirenGain: GainNode
  private readonly sirenOsc: OscillatorNode
  private readonly sirenLfo: OscillatorNode
  private readonly rand = randomStream(952)
  private lastImpact = -2
  constructor() {
    const ctx = (this.context = new AudioContext({ latencyHint: 'interactive' }))
    // Opening the system device can take hundreds of milliseconds. Prepare it
    // alongside the textures, but leave every source stopped until a gesture.
    if (ctx.state === 'running') void ctx.suspend()
    this.master = ctx.createGain()
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -14
    limiter.knee.value = 10
    limiter.ratio.value = 4
    limiter.attack.value = 0.003
    limiter.release.value = 0.36
    this.master.gain.value = 0
    this.master.connect(limiter).connect(ctx.destination)
    this.bow = ctx.createStereoPanner()
    this.stern = ctx.createStereoPanner()
    this.sky = ctx.createStereoPanner()
    this.below = ctx.createStereoPanner()
    for (const source of [this.bow, this.stern, this.sky, this.below]) {
      source.connect(this.master)
    }
    this.dry = ctx.createBuffer(2, ctx.sampleRate * 6, ctx.sampleRate)
    this.rumble = ctx.createBuffer(2, ctx.sampleRate * 6, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const white = this.dry.getChannelData(ch),
        brown = this.rumble.getChannelData(ch)
      let last = 0
      for (let i = 0; i < white.length; i++) {
        white[i] = this.rand() * 2 - 1
        last = last * 0.988 + white[i] * 0.069
        brown[i] = last
      }
      // Cross-fade the wrap point for the low-frequency layer.
      const jump = brown[brown.length - 1] - brown[0]
      for (let i = 0; i < 256; i++) brown[i] += jump * (1 - i / 256) ** 2
    }
    this.rain = this.noise(this.dry, 4210, 'bandpass', 0.52)
    this.gust = this.noise(this.rumble, 340, 'bandpass', 1.08)
    this.wash = this.noise(this.rumble, 114, 'lowpass', 0.7, this.stern)
    this.hiss = this.noise(this.dry, 1170, 'bandpass', 0.82, this.bow)
    this.undertow = this.noise(this.rumble, 77, 'lowpass', 1.14)
    this.distant = ctx.createGain()
    this.distant.gain.value = 0
    this.distant.connect(this.below)
    for (const gain of [1, 0.51, 0.14]) {
      const osc = ctx.createOscillator()
      const level = ctx.createGain()
      level.gain.value = gain
      osc.connect(level).connect(this.distant)
      this.calls.push(osc)
    }
    this.motor = ctx.createGain()
    this.motor.gain.value = 0
    this.motor.connect(this.stern)
    for (const volume of [0.3, 0.22, 0.11, 0.067, 0.039]) {
      const osc = ctx.createOscillator(),
        level = ctx.createGain()
      osc.frequency.value = 48
      level.gain.value = volume
      osc.connect(level).connect(this.motor)
      this.harmonics.push(osc)
    }
    // Helicopter: noise gated by sharp blade-pass pulses, plus a turbine whine.
    this.rotor = ctx.createGain()
    this.rotor.gain.value = 0
    this.rotor.connect(this.stern)
    this.blades = this.noise(this.rumble, 210, 'lowpass', 1.2, this.rotor)
    const pulse = ctx.createGain()
    pulse.gain.value = 0
    this.blades.gain.disconnect()
    this.blades.gain.connect(pulse).connect(this.rotor)
    this.blades.gain.gain.value = 1
    this.chop = ctx.createOscillator()
    this.chop.frequency.value = 21.6
    const shape = ctx.createWaveShaper()
    const curve = new Float32Array(256)
    for (let i = 0; i < 256; i++) curve[i] = (i / 255) ** 6 * 3
    shape.curve = curve
    this.chop.connect(shape).connect(pulse.gain)
    this.turbine = ctx.createGain()
    this.turbine.gain.value = 0
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 1500
    this.turbine.connect(tone).connect(this.rotor)
    for (const [hz, volume] of [
      [330, 0.05],
      [660, 0.03],
      [1320, 0.012],
    ]) {
      const osc = ctx.createOscillator(),
        level = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.value = hz
      level.gain.value = volume
      osc.connect(level).connect(this.turbine)
      this.whine.push(osc)
    }
    this.sirenGain = ctx.createGain()
    this.sirenGain.gain.value = 0
    const sirenFilter = ctx.createBiquadFilter()
    sirenFilter.type = 'lowpass'
    sirenFilter.frequency.value = 1650
    this.sirenOsc = ctx.createOscillator()
    this.sirenOsc.type = 'sawtooth'
    this.sirenOsc.frequency.value = 690
    this.sirenLfo = ctx.createOscillator()
    this.sirenLfo.type = 'sine'
    this.sirenLfo.frequency.value = 0.72
    const sirenDepth = ctx.createGain()
    sirenDepth.gain.value = 175
    this.sirenLfo.connect(sirenDepth).connect(this.sirenOsc.frequency as unknown as AudioNode)
    this.sirenOsc.connect(sirenFilter).connect(this.sirenGain).connect(this.bow)
  }

  start() {
    for (const bed of [this.rain, this.gust, this.wash, this.hiss, this.undertow])
      bed.source.start(0, this.rand() * 5)
    for (const osc of this.harmonics) osc.start()
    for (const osc of this.whine) osc.start()
    this.chop.start()
    this.sirenOsc.start()
    this.sirenLfo.start()
    this.blades.source.start(0, this.rand() * 5)
    for (const osc of this.calls) osc.start()
  }

  private noise(
    buffer: AudioBuffer,
    frequency: number,
    type: BiquadFilterType,
    q: number,
    bus: AudioNode = this.master,
  ): Noise {
    const ctx = this.context
    const source = ctx.createBufferSource()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    gain.gain.value = 0
    filter.type = type
    filter.frequency.value = frequency
    filter.Q.value = q
    source.buffer = buffer
    source.loop = true
    source.connect(filter).connect(gain).connect(bus)
    return { filter, gain, source }
  }

  private hit(
    when: number,
    volume: number,
    frequency: number,
    decay: number,
    brightness = false,
    bus: AudioNode = this.sky,
    onEnded?: () => void,
  ) {
    const { source, filter, gain } = this.noise(
      brightness ? this.dry : this.rumble,
      frequency,
      'lowpass',
      1.1,
      bus,
    )
    const peak = when + Math.min(0.102, decay * 0.053)
    gain.gain.setValueAtTime(0.00001, when)
    gain.gain.exponentialRampToValueAtTime(volume, peak)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + decay)
    filter.frequency.setValueAtTime(frequency, peak)
    filter.frequency.exponentialRampToValueAtTime(frequency * 0.41, when + decay)
    source.playbackRate.value = 0.77 + this.rand() * 0.31
    source.start(when, this.rand() * 5)
    source.stop(when + decay + 0.1)
    source.onended = () => {
      source.disconnect()
      filter.disconnect()
      gain.disconnect()
      onEnded?.()
    }
  }

  // Short synthetic report for one round of the player's machine gun. Light
  // rounds get a bright crack; autocannon rounds get a deeper, longer thump.
  shot(tone = 0.5, delay = 0) {
    const when = this.context.currentTime + delay
    const heavy = clamp(tone, 0, 1)
    const body = 620 - 430 * heavy
    const decay = 0.075 + 0.17 * heavy
    const volume = 0.34 + 0.55 * heavy
    this.hit(when, volume, body, decay, false, this.bow)
    this.hit(when, volume * 0.46, body * 2.9 + 900, 0.028 + 0.045 * heavy, true, this.bow)
  }

  // Low water-borne cues for a shark strike, approach or kill. Each cue owns
  // its panner, so overlapping sharks do not retune one another's position.
  shark(kind: 'hit' | 'attack' | 'dead', pan = 0) {
    const when = this.context.currentTime
    const panner = this.context.createStereoPanner()
    panner.pan.setValueAtTime(clamp(pan, -1, 1), when)
    panner.connect(this.master)
    let remaining = kind === 'attack' ? 1 : 2
    const release = () => {
      remaining--
      if (remaining === 0) panner.disconnect()
    }
    if (kind === 'hit') {
      this.hit(when, 0.22, 230, 0.11, false, panner, release)
      this.hit(when, 0.11, 1050, 0.045, true, panner, release)
    } else if (kind === 'attack') {
      this.hit(when, 0.3, 105, 0.52, false, panner, release)
    } else {
      this.hit(when, 0.48, 175, 0.42, false, panner, release)
      this.hit(when, 0.2, 720, 0.12, true, panner, release)
    }
  }

  // High, dry wing and scream cues for a pterosaur strike or kill. Each cue
  // owns its panner so overlapping pterosaurs keep separate positions.
  pterosaur(kind: 'hit' | 'attack' | 'dead', pan = 0) {
    const when = this.context.currentTime
    const panner = this.context.createStereoPanner()
    panner.pan.setValueAtTime(clamp(pan, -1, 1), when)
    panner.connect(this.master)
    let remaining = kind === 'attack' ? 1 : 2
    const release = () => {
      remaining--
      if (remaining === 0) panner.disconnect()
    }
    if (kind === 'hit') {
      this.hit(when, 0.19, 1580, 0.075, true, panner, release)
      this.hit(when, 0.09, 470, 0.085, false, panner, release)
    } else if (kind === 'attack') {
      this.hit(when, 0.25, 1420, 0.32, true, panner, release)
    } else {
      this.hit(when, 0.34, 980, 0.36, false, panner, release)
      this.hit(when, 0.17, 175, 0.26, false, panner, release)
    }
  }

  // Forest threat cues: growl/snarl attacks, dull impacts and a heavier fall.
  beast(kind: 'hit' | 'attack' | 'dead', pan = 0, size = 0.3) {
    const when = this.context.currentTime
    const panner = this.context.createStereoPanner()
    panner.pan.setValueAtTime(clamp(pan, -1, 1), when)
    panner.connect(this.master)
    const bulk = clamp(size, 0, 1)
    let remaining = 2
    const release = () => {
      remaining--
      if (remaining === 0) panner.disconnect()
    }
    const low = 210 - 105 * bulk
    if (kind === 'hit') {
      this.hit(when, 0.19 + 0.1 * bulk, low, 0.1 + 0.06 * bulk, false, panner, release)
      this.hit(when, 0.08, 880 - 320 * bulk, 0.045, true, panner, release)
    } else if (kind === 'attack') {
      this.hit(when, 0.26 + 0.16 * bulk, low * 0.55, 0.4 + 0.22 * bulk, false, panner, release)
      this.hit(when + 0.05, 0.13 + 0.08 * bulk, 720 - 280 * bulk, 0.24, true, panner, release)
    } else {
      this.hit(when, 0.36 + 0.2 * bulk, low * 0.62, 0.46 + 0.24 * bulk, false, panner, release)
      this.hit(when + 0.08, 0.17, 520 - 180 * bulk, 0.3, true, panner, release)
    }
  }

  // Heavy ground explosions: A-10 bombs, cannon impacts and decorative bursts.
  explosion(pan = 0, size = 0.7) {
    const when = this.context.currentTime
    const panner = this.context.createStereoPanner()
    panner.pan.setValueAtTime(clamp(pan, -1, 1), when)
    panner.connect(this.master)
    const bulk = clamp(size, 0, 1)
    let remaining = 3
    const release = () => {
      remaining--
      if (remaining === 0) panner.disconnect()
    }
    this.hit(when, 0.5 + 0.34 * bulk, 78 - 20 * bulk, 0.62 + 0.5 * bulk, false, panner, release)
    this.hit(when + 0.02, 0.3 + 0.22 * bulk, 230, 0.32 + 0.18 * bulk, false, panner, release)
    this.hit(when + 0.045, 0.16 + 0.1 * bulk, 1650, 0.15, true, panner, release)
  }

  // A-10 Warthog cues: the twin-engine pass overhead and the GAU-8 cannon burst.
  a10(kind: 'arrive' | 'cannon', pan = 0) {
    const when = this.context.currentTime
    const panner = this.context.createStereoPanner()
    panner.pan.setValueAtTime(clamp(pan, -1, 1), when)
    panner.connect(this.master)
    if (kind === 'arrive') {
      let remaining = 3
      const release = () => {
        remaining--
        if (remaining === 0) panner.disconnect()
      }
      this.hit(when, 0.62, 420, 2.4, false, panner, release)
      this.hit(when + 0.35, 0.36, 1350, 1.7, true, panner, release)
      this.hit(when + 0.7, 0.24, 150, 2.6, false, panner, release)
      return
    }
    const rounds = 5
    let remaining = rounds
    const release = () => {
      remaining--
      if (remaining === 0) panner.disconnect()
    }
    for (let i = 0; i < rounds; i++) {
      this.hit(when + i * 0.042, 0.36, 150 - i * 9, 0.11, false, panner, release)
    }
  }

  // Brief sharp skip sound, reserved for the rare shallow water ricochet.
  ricochet(pan = 0, speed = 700) {
    const when = this.context.currentTime
    const panner = this.context.createStereoPanner()
    panner.pan.setValueAtTime(clamp(pan, -1, 1), when)
    panner.connect(this.master)
    const pitch = 1250 + Math.min(900, Math.max(0, speed - 450) * 0.7)
    this.hit(when, 0.16, pitch, 0.035, true, panner, () => panner.disconnect())
  }

  // Deep, heavy water cues for the Spinosaurus charge, hit and death.
  spinosaurus(kind: 'hit' | 'attack' | 'dead', pan = 0) {
    const when = this.context.currentTime
    const panner = this.context.createStereoPanner()
    panner.pan.setValueAtTime(clamp(pan, -1, 1), when)
    panner.connect(this.master)
    let remaining = 2
    const release = () => {
      remaining--
      if (remaining === 0) panner.disconnect()
    }
    if (kind === 'hit') {
      this.hit(when, 0.24, 188, 0.13, false, panner, release)
      this.hit(when, 0.11, 760, 0.052, true, panner, release)
    } else if (kind === 'attack') {
      this.hit(when, 0.42, 84, 0.66, false, panner, release)
      this.hit(when, 0.21, 265, 0.4, false, panner, release)
    } else {
      this.hit(when, 0.54, 118, 0.58, false, panner, release)
      this.hit(when, 0.23, 430, 0.22, true, panner, release)
    }
  }

  update(
    t: number,
    boat: Craft,
    storm: number,
    thunder: boolean,
    camera: Camera,
    strike: Vector3,
    event: Encounters,
    pressure: number,
    climate: WeatherParams = weatherSpecs.storm,
  ) {
    const now = this.context.currentTime
    // Project the bow, engine and the last flash onto the listener's right
    // vector. Only the sources attached to the hull fall off with zoom.
    const ear = camera.position
    const right = this.right.set(1, 0, 0).applyQuaternion(camera.quaternion)
    const delta = this.offset
    // A distant descending call follows the same world-space track as the
    // animal. Keep the pressure wave separate from the engine and thunder.
    const { whale, rumble } = event
    const abyss = pressure > 0
    this.undertow.gain.gain.setTargetAtTime(0.79 * pressure + 0.64 * rumble, now, 0.16)
    this.undertow.filter.frequency.setTargetAtTime(abyss ? 64 : 74 + rumble * 98, now, 0.21)
    if (whale.visibility > 0) {
      delta.copy(whale.center).sub(ear)
      this.below.pan.setTargetAtTime(delta.normalize().dot(right) * 0.84, now, 0.19)
      const age = t % 17.3
      const pitch =
        77 - 26 * smooth(3.2, 9.7, age) + 3.6 * Math.sin(1.1 * age) + 0.61 * Math.sin(11.1 * age)
      const call = smooth(1.9, 4.7, age) * (1 - smooth(6.4, 11.2, age))
      for (const [i, osc] of this.calls.entries()) {
        osc.frequency.setTargetAtTime(pitch * (i + 1) + i * 0.84, now, 0.093)
      }
      this.distant.gain.setTargetAtTime(0.059 * call * whale.visibility, now, 0.29)
    } else this.distant.gain.setTargetAtTime(0, now, 0.13)
    boat.local(delta, 0, 0.85, -5.4).sub(ear)
    const front = clamp(32 / (10 + delta.length()), 0.39, 1.54)
    this.bow.pan.setTargetAtTime(clamp(delta.normalize().dot(right) * 1.72, -0.81, 0.81), now, 0.081)
    boat.local(delta, 0, 0.35, 4.7).sub(ear)
    const rear = clamp(25 / (9 + delta.length()), 0.3, 1.54)
    this.stern.pan.setTargetAtTime(clamp(delta.normalize().dot(right) * 1.72, -0.81, 0.81), now, 0.081)
    if (thunder)
      this.sky.pan.setTargetAtTime(
        delta.copy(strike).sub(ear).normalize().dot(right) * 0.65,
        now,
        0.015,
      )
    const speed = smooth(0, 12, Math.abs(boat.speed))
    const thrust = Math.abs(boat.throttle)
    const impact = boat.impact
    const wave = clamp(0.08 * Math.abs(boat.heaveVelocity), 0, 1)
    const windStrength = climate.wind
    const rainDensity = climate.rain
    const wind =
      windStrength *
        (0.48 +
          0.21 * storm +
          0.15 * Math.sin(t * 0.77) +
          0.09 * Math.sin(t * 1.91) +
          0.09 * wave) +
      0.54 * rumble
    this.rain.gain.gain.setTargetAtTime(rainDensity * (0.059 + 0.075 * wind), now, 0.26)
    this.rain.filter.frequency.setTargetAtTime(2700 + 1510 * rainDensity, now, 0.4)
    this.gust.gain.gain.setTargetAtTime(
      (0.18 + 0.25 * wind) * (0.24 + 0.76 * windStrength),
      now,
      0.44,
    )
    this.gust.filter.frequency.setTargetAtTime(132 + 487 * wind, now, 0.39)
    const aloft = boat.kind === 'helicopter'
    this.wash.gain.gain.setTargetAtTime(
      (0.24 + 0.27 * wave + 0.29 * impact) * rear * (aloft ? 0.15 : 1),
      now,
      0.157,
    )
    this.hiss.gain.gain.setTargetAtTime(
      (0.041 + 0.226 * impact + 0.11 * speed * boat.bowContact) * front * (aloft ? 0.4 : 1),
      now,
      0.095,
    )
    this.hiss.filter.frequency.setTargetAtTime(980 + 1221 * impact + speed * 414, now, 0.095)
    const marine = boat.kind === 'boat' ? boat.spec : null
    const outboard = marine?.id === 'rbs3'
    const enginePitch = outboard ? 1.24 : 1
    const engineVolume = marine ? clamp(Math.sqrt(marine.powerKW / 670), 0.78, 1.18) : 1
    const hz = (31 + thrust * 29 + speed * 9 + Math.sin(t * 9) * 0.34) * enginePitch
    this.motor.gain.setTargetAtTime(
      aloft ? 0 : (0.052 + speed * 0.052 + thrust * 0.058) * rear * engineVolume,
      now,
      0.21,
    )
    if (boat.kind === 'helicopter') {
      const spec = boat.spec
      const near = clamp(30 / (8 + delta.length()), 0.3, 1.6)
      const load = 0.7 + 0.5 * thrust
      // Heavier airframes carry more low-frequency blade noise; engine power
      // scales the turbine layer. Rotor RPM x blade count is the blade-pass tone.
      const weight = clamp(Math.sqrt(spec.mass / 6500), 0.72, 1.32)
      const power = clamp(spec.enginePowerKW / 1000, 0.72, 1.5)
      const bladePass = (spec.rotorRpm / 60) * spec.rotorBlades * (spec.coaxial ? 2 : 1)
      const whine = 330 * (spec.rotorRpm / 325) * (spec.coaxial ? 1.06 : 1)
      this.rotor.gain.setTargetAtTime(0.55 * load * near * weight, now, 0.12)
      this.chop.frequency.setTargetAtTime(
        bladePass * (0.94 + 0.12 * thrust) + 0.5 * Math.sin(t * 0.6),
        now,
        0.2,
      )
      this.turbine.gain.setTargetAtTime((0.6 + 0.8 * thrust) * power, now, 0.25)
      for (const [i, osc] of this.whine.entries())
        osc.frequency.setTargetAtTime((whine + 90 * thrust) * (i + 1), now, 0.3)
    } else {
      this.rotor.gain.setTargetAtTime(0, now, 0.2)
    }
    for (let i = 0; i < this.harmonics.length; i++) {
      this.harmonics[i].frequency.setTargetAtTime(hz * (i + 1) + i * 0.263, now, 0.28)
    }
    if (boat.slam > 0.265 && t - this.lastImpact > 0.51) {
      this.lastImpact = t
      this.hit(now, 0.64 * boat.slam * front, 155, 1.18, false, this.bow)
      this.hit(now + 0.032, 0.47 * boat.slam * front, 2461, 1.98, true, this.bow)
    }
    if (thunder) {
      this.hit(now, 1.31, 190, 2.1)
      this.hit(now + 0.048, 0.48, 1147, 1.46, true)
      for (let i = 0; i < 10; i++) {
        this.hit(
          now + 0.16 + i * 0.297 + this.rand() * 0.17,
          (1 - i * 0.075) * 1.38,
          59 + this.rand() * 62,
          2.17 + this.rand() * 3.8,
        )
      }
    }
  }

  fade(active: boolean) {
    const now = this.context.currentTime
    this.master.gain.setTargetAtTime(active ? 0.56 : 0, now, active ? 0.175 : 0.055)
  }

  setSiren(on: boolean) {
    const now = this.context.currentTime
    this.sirenGain.gain.setTargetAtTime(on ? 0.14 : 0, now, 0.06)
  }
}

export class StormAudio {
  private mix?: Mixer
  private started = false
  private running = false
  private muted = false
  private paused = false
  private sirenOn = false
  private nextThunder = Infinity

  constructor() {
    this.prepare()
  }

  private prepare() {
    if (!window.AudioContext) return
    try {
      this.mix ??= new Mixer()
    } catch {
      // Some browsers only allow creating an audio device from user input.
      // A failed sound device should never prevent navigation.
    }
  }

  unlock() {
    if (this.muted) return
    if (!this.mix) this.prepare()
    if (!this.mix) return
    if (!this.started) {
      this.mix.start()
      this.started = true
    }
    this.sync()
  }
  toggle() {
    this.muted = !this.muted
    this.unlock()
    this.sync()
    return !this.muted
  }
  pause(value: boolean) {
    this.paused = value
    this.sync()
  }
  setSiren(on: boolean) {
    this.sirenOn = on
    if (on) this.unlock()
    this.mix?.setSiren(this.sirenOn)
  }
  private sync() {
    if (!this.mix || !this.started) return
    const active = !this.paused && !this.muted
    if (active !== this.running) {
      this.mix.fade(active)
      this.running = active
    }
    if (this.paused && this.mix.context.state === 'running') void this.mix.context.suspend()
    if (!this.paused && this.mix.context.state !== 'running') void this.mix.context.resume()
  }
  ricochet(pan = 0, speed = 700) {
    if (!this.started || this.paused || this.muted) return
    this.mix?.ricochet(pan, speed)
  }
  fire(tone: number, shots = 1, interval = 0.1) {
    if (!this.started || this.paused || this.muted) return
    for (let i = 0; i < Math.min(4, shots); i++) this.mix?.shot(tone, i * interval)
  }
  shark(kind: 'hit' | 'attack' | 'dead', pan = 0) {
    if (!this.started || this.paused || this.muted) return
    this.mix?.shark(kind, pan)
  }
  pterosaur(kind: 'hit' | 'attack' | 'dead', pan = 0) {
    if (!this.started || this.paused || this.muted) return
    this.mix?.pterosaur(kind, pan)
  }
  spinosaurus(kind: 'hit' | 'attack' | 'dead', pan = 0) {
    if (!this.started || this.paused || this.muted) return
    this.mix?.spinosaurus(kind, pan)
  }
  beast(kind: 'hit' | 'attack' | 'dead', pan = 0, size = 0.3) {
    if (!this.started || this.paused || this.muted) return
    this.mix?.beast(kind, pan, size)
  }
  explosion(pan = 0, size = 0.7) {
    if (!this.started || this.paused || this.muted) return
    this.mix?.explosion(pan, size)
  }
  a10(kind: 'arrive' | 'cannon', pan = 0) {
    if (!this.started || this.paused || this.muted) return
    this.mix?.a10(kind, pan)
  }
  update(
    t: number,
    boat: Craft,
    weather: number,
    delay: number,
    camera: Camera,
    strike: Vector3,
    event: Encounters,
    pressure: number,
    climate: WeatherParams = weatherSpecs.storm,
  ) {
    // The user may unlock audio between a flash and its delayed arrival.
    // Simulation time also preserves the delay while the game is paused.
    if (delay > 0) this.nextThunder = t + delay
    const thunder = t >= this.nextThunder
    if (thunder) this.nextThunder = Infinity
    if (this.started && !this.paused)
      this.mix?.update(t, boat, weather, thunder, camera, strike, event, pressure, climate)
  }
}
