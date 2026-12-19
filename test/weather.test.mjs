import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Sea } from '../src/ocean/spectrum.ts'
import { Lightning } from '../src/atmosphere/lightning.ts'
import {
  isWeatherKind,
  isWeatherMode,
  Weather,
  weatherModes,
  weatherParams,
  weatherSpecs,
} from '../src/simulation/weather.ts'

const numericKeys = [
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

test('Weather defaults to the legacy storm and catalogs four modes', () => {
  const weather = new Weather()
  assert.equal(weather.mode, 'storm')
  assert.equal(weather.kind, 'storm')
  assert.equal(weather.rain, 1)
  assert.deepEqual(weather.current, weatherParams(weatherSpecs.storm))
  for (const key of numericKeys) {
    assert.equal(weatherSpecs.storm[key], key === 'clear' ? 0 : 1, key)
  }
  assert.deepEqual(weatherModes, ['clear', 'rain', 'storm', 'random'])
  for (const mode of weatherModes) {
    assert.equal(isWeatherMode(mode), true)
    assert.equal(isWeatherKind(mode), mode !== 'random')
  }
  assert.equal(isWeatherMode('tornado'), false)
  assert.equal(isWeatherMode(null), false)
  assert.equal(isWeatherKind('random'), false)

  const { clear, rain, storm } = weatherSpecs
  assert.ok(clear.swell < rain.swell && rain.swell < storm.swell)
  assert.ok(clear.chop < rain.chop && rain.chop < storm.chop)
  assert.ok(clear.ripple < rain.ripple && rain.ripple < storm.ripple)
  assert.ok(clear.surge < rain.surge && rain.surge < storm.surge)
  assert.ok(clear.rogue < rain.rogue && rain.rogue < storm.rogue)
  assert.ok(clear.rain < rain.rain && rain.rain < storm.rain)
  assert.ok(clear.wind < rain.wind && rain.wind < storm.wind)
  assert.ok(clear.lightningRate < rain.lightningRate && rain.lightningRate < storm.lightningRate)
  assert.equal(clear.rogue, 0)
  assert.equal(clear.rain, 0)
  assert.equal(clear.lightningRate, 0)
  assert.equal(clear.lightningPower, 0)
  assert.equal(clear.clear, 1)
  assert.equal(storm.clear, 0)
})

test('Weather modes snap on demand and otherwise blend smoothly across sea and sky', () => {
  const weather = new Weather('storm', 7)
  assert.equal(weather.setMode('clear', true), true)
  assert.equal(weather.mode, 'clear')
  assert.equal(weather.kind, 'clear')
  assert.deepEqual(weather.current, weatherParams(weatherSpecs.clear))
  assert.equal(weather.rain, 0)
  assert.equal(weather.setMode('clear'), false)

  const snapped = weatherParams(weatherSpecs.clear)
  weather.update(0)
  weather.update(-1)
  assert.deepEqual(weather.current, snapped)

  assert.equal(weather.setMode('rain'), true)
  assert.equal(weather.kind, 'rain')
  assert.deepEqual(weather.current, snapped, 'mode switch does not jump')
  weather.update(0.25)
  const clear = weatherSpecs.clear,
    rain = weatherSpecs.rain
  for (const key of numericKeys) {
    const low = Math.min(clear[key], rain[key]),
      high = Math.max(clear[key], rain[key])
    assert.ok(weather.current[key] >= low && weather.current[key] <= high, key)
    if (clear[key] !== rain[key]) {
      assert.ok(weather.current[key] > low && weather.current[key] < high, key)
    }
  }
  assert.equal(weather.mode, 'rain')
  assert.equal(weather.kind, 'rain')
  assert.equal(weather.rolls, 0)

  for (let i = 0; i < 240; i++) weather.update(0.05)
  for (const key of numericKeys) {
    assert.ok(Math.abs(weather.current[key] - rain[key]) < 1e-4, key)
  }
})

test('Random weather is deterministic and rolls every 42 to 78 seconds', () => {
  function record(seed) {
    const weather = new Weather('random', seed)
    const start = weather.kind
    const rolls = []
    let time = 0
    for (let i = 0; i < 1200; i++) {
      const before = weather.rolls
      weather.update(0.25)
      time += 0.25
      if (weather.rolls > before) rolls.push({ time, kind: weather.kind })
    }
    return { start, rolls, current: { ...weather.current } }
  }
  const a = record(0x51ed270b),
    b = record(0x51ed270b)
  assert.deepEqual(a, b)
  assert.ok(['clear', 'rain', 'storm'].includes(a.start))
  assert.ok(a.rolls.length >= 3, `only ${a.rolls.length} automatic rolls`)
  let previousTime = 0,
    previousKind = a.start
  for (const roll of a.rolls) {
    const gap = roll.time - previousTime
    assert.ok(gap >= 42 - 1e-9 && gap <= 78 + 0.25 + 1e-9, `gap ${gap}`)
    assert.ok(['clear', 'rain', 'storm'].includes(roll.kind))
    assert.notEqual(roll.kind, previousKind, 'each roll changes the sea state')
    previousTime = roll.time
    previousKind = roll.kind
  }
  assert.notDeepEqual(record(0x51ed270c).rolls, a.rolls)
})

test('Switching to and from random resets the schedule and honors immediate snapping', () => {
  const weather = new Weather('storm', 99)
  weather.setMode('random', true)
  assert.equal(weather.mode, 'random')
  assert.ok(['clear', 'rain', 'storm'].includes(weather.kind))
  assert.deepEqual(weather.current, weatherParams(weatherSpecs[weather.kind]))
  const firstKind = weather.kind,
    rolls = weather.rolls
  let elapsed = 0
  while (weather.rolls === rolls && elapsed < 100) {
    weather.update(0.25)
    elapsed += 0.25
  }
  assert.ok(elapsed >= 42 - 1e-9 && elapsed <= 78 + 0.25 + 1e-9, `waited ${elapsed}`)
  assert.equal(weather.rolls, rolls + 1)
  assert.notEqual(weather.kind, firstKind)
  const currentRolls = weather.rolls
  weather.setMode('clear')
  assert.equal(weather.mode, 'clear')
  assert.equal(weather.kind, 'clear')
  weather.update(300)
  assert.equal(weather.rolls, currentRolls, 'clear mode never rolls')
  for (const key of numericKeys) {
    assert.ok(Math.abs(weather.current[key] - weatherSpecs.clear[key]) < 1e-4, key)
  }
})

test('Sea weather scales wave bands, surge, weather flags and rogue crests', () => {
  const storm = new Sea(),
    clear = new Sea()
  storm.setWeather(weatherSpecs.storm)
  clear.setWeather(weatherSpecs.clear)
  assert.equal(storm.rain, 1)
  assert.equal(storm.wind, 1)
  assert.equal(storm.clear, 0)
  assert.equal(storm.exposure, 1)
  assert.equal(storm.rogue.gain, 1)
  assert.equal(clear.rain, 0)
  assert.equal(clear.wind, weatherSpecs.clear.wind)
  assert.equal(clear.clear, 1)
  assert.equal(clear.exposure, weatherSpecs.clear.exposure)
  assert.equal(clear.rogue.gain, 0)

  const time = 1.7
  storm.update(time, 1 / 60)
  clear.update(time, 1 / 60)
  assert.ok(storm.surge > 0)
  assert.ok(Math.abs(clear.surge - storm.surge * weatherSpecs.clear.surge) < 1e-12)
  const rms = (band) => {
    let sum = 0,
      count = 0
    for (let i = 0; i < band.data.length; i += 4) {
      sum += band.data[i] * band.data[i]
      count++
    }
    return Math.sqrt(sum / count)
  }
  for (const [index, key] of [
    [0, 'swell'],
    [1, 'chop'],
    [2, 'ripple'],
  ]) {
    const ratio = rms(clear.bands[index]) / rms(storm.bands[index])
    assert.ok(Math.abs(ratio - weatherSpecs.clear[key]) < 1e-3, `${key} ratio ${ratio}`)
  }
  clear.rogue.update(4, 0, 0)
  assert.equal(clear.rogue.amplitude, 0)
  assert.equal(clear.rogue.height(0, 0), 0)

  clear.setWeather(weatherSpecs.storm)
  assert.equal(clear.rain, 1)
  assert.equal(clear.clear, 0)
  assert.equal(clear.rogue.gain, 1)
})

test('Lightning activity disables and re-arms strikes, scaling brightness', () => {
  const eye = new Vector3(0, 4, 0),
    target = new Vector3()
  const makeWorld = () => ({
    uLight: { value: new Vector3(0, 0.2, -1).normalize() },
    uBolt: { value: new Vector3() },
    uFlash: { value: 0 },
  })
  const world = makeWorld()
  const storm = new Lightning(world, true, 321)
  storm.setActivity(0, 0)
  for (let t = 0.1; t <= 2.01; t += 0.1) {
    assert.equal(storm.update(t, eye, target), 0)
    assert.equal(storm.mesh.visible, false)
    assert.equal(world.uFlash.value, 0)
  }
  storm.setActivity(1, 0.5)
  assert.ok(storm.update(2.76, eye, target) > 2, 'strike is re-armed without firing in the past')
  assert.equal(storm.update(2.83, eye, target), 0)
  assert.ok(storm.mesh.visible && world.uFlash.value > 0.1)

  const fullWorld = makeWorld()
  const full = new Lightning(fullWorld, true, 321)
  assert.ok(full.update(0.65, eye, target) > 2)
  full.update(0.72, eye, target)
  assert.ok(fullWorld.uFlash.value > 0)
  const ratio = world.uFlash.value / fullWorld.uFlash.value
  assert.ok(Math.abs(ratio - 0.5) < 1e-6, `half brightness ratio ${ratio}`)

  storm.setActivity(0, 0)
  assert.equal(storm.mesh.visible, false)
  assert.equal(world.uFlash.value, 0)
  for (const instance of [storm, full]) {
    instance.mesh.geometry.dispose()
    instance.mesh.material.dispose()
  }
})
