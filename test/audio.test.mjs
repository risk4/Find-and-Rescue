import { test } from 'node:test'
import assert from 'node:assert/strict'
import { StormAudio } from '../src/atmosphere/audio.ts'

class FakeParam {
  value = 0
  setValueAtTime(value) {
    this.value = value
    return this
  }
  exponentialRampToValueAtTime(value) {
    this.value = value
    return this
  }
  setTargetAtTime(value) {
    this.value = value
    return this
  }
}

class FakeNode {
  connections = []
  disconnected = false
  connect(target) {
    this.connections.push(target)
    return target
  }
  disconnect() {
    this.disconnected = true
  }
}

class FakePanner extends FakeNode {
  pan = new FakeParam()
}

class FakeSource extends FakeNode {
  buffer = null
  loop = false
  playbackRate = new FakeParam()
  onended = null
  start() {}
  stop() {}
}

class FakeOscillator extends FakeNode {
  frequency = new FakeParam()
  type = 'sine'
  start() {}
}

class FakeFilter extends FakeNode {
  frequency = new FakeParam()
  Q = new FakeParam()
  type = 'lowpass'
}

class FakeContext {
  static latest = null
  state = 'running'
  currentTime = 0
  sampleRate = 48000
  destination = new FakeNode()
  panners = []
  sources = []

  constructor() {
    FakeContext.latest = this
  }

  createGain() {
    const node = new FakeNode()
    node.gain = new FakeParam()
    return node
  }
  createDynamicsCompressor() {
    const node = new FakeNode()
    node.threshold = new FakeParam()
    node.knee = new FakeParam()
    node.ratio = new FakeParam()
    node.attack = new FakeParam()
    node.release = new FakeParam()
    return node
  }
  createStereoPanner() {
    const node = new FakePanner()
    this.panners.push(node)
    return node
  }
  createBuffer(channels, length) {
    return {
      numberOfChannels: channels,
      length,
      sampleRate: this.sampleRate,
      getChannelData: () => new Float32Array(length),
    }
  }
  createBufferSource() {
    const node = new FakeSource()
    this.sources.push(node)
    return node
  }
  createBiquadFilter() {
    return new FakeFilter()
  }
  createOscillator() {
    return new FakeOscillator()
  }
  createWaveShaper() {
    const node = new FakeNode()
    node.curve = null
    node.oversample = 'none'
    return node
  }
  suspend() {
    this.state = 'suspended'
    return Promise.resolve()
  }
  resume() {
    this.state = 'running'
    return Promise.resolve()
  }
}

test('Overlapping shark cues keep independent stereo positions and release their panners', () => {
  const hadWindow = Object.hasOwn(globalThis, 'window')
  const hadAudioContext = Object.hasOwn(globalThis, 'AudioContext')
  const originalWindow = globalThis.window
  const originalAudioContext = globalThis.AudioContext
  globalThis.window = { AudioContext: FakeContext }
  globalThis.AudioContext = FakeContext

  try {
    const audio = new StormAudio()
    audio.unlock()
    const context = FakeContext.latest
    assert.ok(context)
    const pannersBefore = context.panners.length

    audio.shark('attack', -0.6)
    audio.shark('hit', 0.8)

    assert.equal(context.panners.length, pannersBefore + 2)
    const [first, second] = context.panners.slice(-2)
    assert.notEqual(first, second)
    assert.equal(first.pan.value, -0.6)
    assert.equal(second.pan.value, 0.8)
    assert.equal(first.disconnected, false)

    const cueSources = context.sources.slice(-3)
    assert.equal(cueSources.length, 3)
    cueSources[0].onended()
    assert.equal(first.disconnected, true)
    assert.equal(second.disconnected, false, 'overlapping cues do not retune each other')

    cueSources[1].onended()
    assert.equal(second.disconnected, false, 'the panner stays for the other layer')
    cueSources[2].onended()
    assert.equal(second.disconnected, true)
  } finally {
    if (hadWindow) globalThis.window = originalWindow
    else delete globalThis.window
    if (hadAudioContext) globalThis.AudioContext = originalAudioContext
    else delete globalThis.AudioContext
  }
})

test('Pterosaur and Spinosaurus cues keep independent stereo positions', () => {
  const hadWindow = Object.hasOwn(globalThis, 'window')
  const hadAudioContext = Object.hasOwn(globalThis, 'AudioContext')
  const originalWindow = globalThis.window
  const originalAudioContext = globalThis.AudioContext
  globalThis.window = { AudioContext: FakeContext }
  globalThis.AudioContext = FakeContext

  try {
    const audio = new StormAudio()
    audio.unlock()
    const context = FakeContext.latest
    assert.ok(context)

    const pannersBefore = context.panners.length
    const sourcesBefore = context.sources.length
    audio.pterosaur('hit', -0.45)
    assert.equal(context.panners.length, pannersBefore + 1)
    const pteroPanner = context.panners.at(-1)
    assert.equal(pteroPanner.pan.value, -0.45)
    const pteroLayers = context.sources.slice(sourcesBefore)
    assert.equal(pteroLayers.length, 2)
    pteroLayers[0].onended()
    assert.equal(pteroPanner.disconnected, false)
    pteroLayers[1].onended()
    assert.equal(pteroPanner.disconnected, true)

    audio.pterosaur('attack', 0.3)
    const pteroAttackPanner = context.panners.at(-1)
    assert.equal(pteroAttackPanner.pan.value, 0.3)
    const pteroAttackLayer = context.sources.at(-1)
    pteroAttackLayer.onended()
    assert.equal(pteroAttackPanner.disconnected, true)

    audio.spinosaurus('dead', 0.75)
    const spinoPanner = context.panners.at(-1)
    assert.equal(spinoPanner.pan.value, 0.75)
    const spinoLayers = context.sources.slice(-2)
    assert.equal(spinoLayers.length, 2)
    spinoLayers[0].onended()
    assert.equal(spinoPanner.disconnected, false)
    spinoLayers[1].onended()
    assert.equal(spinoPanner.disconnected, true)

    audio.setSiren(true)
    audio.setSiren(false)
  } finally {
    if (hadWindow) globalThis.window = originalWindow
    else delete globalThis.window
    if (hadAudioContext) globalThis.AudioContext = originalAudioContext
    else delete globalThis.AudioContext
  }
})

test('A-10 pass, cannon bursts and explosions keep panned cues and release panners', () => {
  const hadWindow = Object.hasOwn(globalThis, 'window')
  const hadAudioContext = Object.hasOwn(globalThis, 'AudioContext')
  const originalWindow = globalThis.window
  const originalAudioContext = globalThis.AudioContext
  globalThis.window = { AudioContext: FakeContext }
  globalThis.AudioContext = FakeContext

  try {
    const audio = new StormAudio()
    audio.unlock()
    const context = FakeContext.latest
    assert.ok(context)

    const beforeExplosion = context.sources.length
    audio.explosion(-0.35, 1)
    const explosionPanner = context.panners.at(-1)
    assert.equal(explosionPanner.pan.value, -0.35)
    const explosionLayers = context.sources.slice(beforeExplosion)
    assert.equal(explosionLayers.length, 3)
    explosionLayers[0].onended()
    explosionLayers[1].onended()
    assert.equal(explosionPanner.disconnected, false)
    explosionLayers[2].onended()
    assert.equal(explosionPanner.disconnected, true)

    const beforeArrive = context.sources.length
    audio.a10('arrive', 0.25)
    const arrivePanner = context.panners.at(-1)
    assert.equal(arrivePanner.pan.value, 0.25)
    const arriveLayers = context.sources.slice(beforeArrive)
    assert.equal(arriveLayers.length, 3)
    for (const layer of arriveLayers) layer.onended()
    assert.equal(arrivePanner.disconnected, true)

    const beforeCannon = context.sources.length
    audio.a10('cannon', -0.5)
    const cannonPanner = context.panners.at(-1)
    assert.equal(cannonPanner.pan.value, -0.5)
    const cannonLayers = context.sources.slice(beforeCannon)
    assert.equal(cannonLayers.length, 5)
    for (const layer of cannonLayers.slice(0, -1)) layer.onended()
    assert.equal(cannonPanner.disconnected, false)
    cannonLayers.at(-1).onended()
    assert.equal(cannonPanner.disconnected, true)

    audio.pause(true)
    const pausedPanners = context.panners.length
    audio.explosion(0, 1)
    audio.a10('cannon', 0)
    assert.equal(context.panners.length, pausedPanners, 'paused audio ignores new cues')
  } finally {
    if (hadWindow) globalThis.window = originalWindow
    else delete globalThis.window
    if (hadAudioContext) globalThis.AudioContext = originalAudioContext
    else delete globalThis.AudioContext
  }
})
