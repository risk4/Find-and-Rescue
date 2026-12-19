import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  boatSpecs,
  helicopterMetrics,
  helicopterSpecs,
  isBoatModel,
  isHelicopterModel,
} from '../src/simulation/models.ts'
import { Vessel } from '../src/simulation/vessel.ts'
import { Helicopter, flight } from '../src/simulation/helicopter.ts'
import {
  initialBoat,
  initialCraft,
  initialEncounters,
  initialHeli,
  initialWeather,
} from '../src/simulation/controls.ts'
import { weatherModes } from '../src/simulation/weather.ts'

const boatIds = ['rescue', 'rbs3']
const heliIds = ['rescue', 'mh60r', 'apache', 'k52']
const still = { height: () => 0, surge: 0 }

test('Boat catalog has defaults and plausible distinct physical specs', () => {
  assert.deepEqual(Object.keys(boatSpecs).sort(), [...boatIds].sort())
  for (const id of boatIds) assert.equal(isBoatModel(id), true)
  for (const value of ['ferry', 'RESCUE', '', null, undefined]) {
    assert.equal(isBoatModel(value), false)
  }
  const boat = new Vessel()
  assert.equal(boat.kind, 'boat')
  assert.equal(boat.model, 'rescue')
  assert.equal(boat.spec, boatSpecs.rescue)

  for (const id of boatIds) {
    const spec = boatSpecs[id]
    assert.equal(spec.id, id)
    for (const key of ['length', 'beam', 'draft', 'mass', 'powerKW', 'maxSpeed', 'cruiseSpeed']) {
      assert.ok(Number.isFinite(spec[key]) && spec[key] > 0, `${id}.${key}`)
    }
    assert.equal(spec.propellers, 2)
    assert.ok(spec.beam < spec.length)
    assert.ok(spec.draft < spec.length * 0.25)
    assert.ok(spec.cruiseSpeed < spec.maxSpeed)
    assert.ok(spec.forward.every(Number.isFinite))
    assert.ok(spec.forward[2] < 0, 'bow points toward -Z')
    assert.ok(spec.probes.length >= 4)
    for (const [z, halfBeam, weight] of spec.probes) {
      assert.ok(Number.isFinite(z) && Number.isFinite(halfBeam) && Number.isFinite(weight))
      assert.ok(halfBeam > 0 && halfBeam <= spec.beam / 2 + 1e-6, `${id} probe beam ${halfBeam}`)
      assert.ok(weight > 0)
      assert.ok(Math.abs(z) <= spec.length / 2 + 0.6, `${id} probe z ${z}`)
    }
    for (let i = 1; i < spec.probes.length; i++) {
      assert.ok(spec.probes[i][0] < spec.probes[i - 1][0], 'probes run transom to stem')
    }
    for (const light of Object.values(spec.lights)) {
      assert.ok(light.length === 3 && light.every(Number.isFinite))
    }
  }

  const rescue = boatSpecs.rescue,
    rbs3 = boatSpecs.rbs3
  assert.ok(rbs3.mass < rescue.mass)
  assert.ok(rbs3.length < rescue.length && rbs3.beam < rescue.beam)
  assert.ok(rbs3.draft < rescue.draft)
  assert.ok(rbs3.powerKW < rescue.powerKW, 'twin outboards make less total power')
  assert.ok(rbs3.powerKW / rbs3.mass > rescue.powerKW / rescue.mass, 'lighter boat has more power per kg')
  assert.ok(rbs3.maxSpeed > rescue.maxSpeed)
  assert.ok(rbs3.cruiseSpeed > rescue.cruiseSpeed)
  assert.ok(rbs3.armament.length >= 2 && rescue.armament.length === 0)
  assert.ok(rbs3.yawGain > rescue.yawGain && rbs3.steerSpan < rescue.steerSpan)
})

test('Each boat model reaches its own top speed and turn response', () => {
  for (const id of boatIds) {
    const spec = boatSpecs[id]
    const full = new Vessel(id)
    for (let i = 0; i < 60 * 60; i++) full.step(1 / 60, still, { thrust: 1, turn: 0 })
    assert.ok(Math.abs(full.speed - spec.maxSpeed) < 0.2, `${id} top speed ${full.speed}`)
    assert.ok(full.speed > spec.cruiseSpeed)
    const reverse = new Vessel(id)
    for (let i = 0; i < 60 * 20; i++) reverse.step(1 / 60, still, { thrust: -1, turn: 0 })
    assert.ok(reverse.speed < -3 && Math.abs(reverse.speed) < spec.maxSpeed * 0.6, `${id} reverse ${reverse.speed}`)
    const turning = new Vessel(id)
    for (let i = 0; i < 180; i++) turning.step(1 / 60, still, { thrust: 0, turn: 1 })
    assert.ok(turning.heading > 0.5, `${id} turns`)
    assert.ok(turning.roll < -0.05, `${id} leans into the turn`)
  }
  const rescue = new Vessel('rescue'),
    rbs3 = new Vessel('rbs3')
  for (let i = 0; i < 180; i++) {
    rescue.step(1 / 60, still, { thrust: 0, turn: 1 })
    rbs3.step(1 / 60, still, { thrust: 0, turn: 1 })
  }
  assert.ok(rbs3.heading > rescue.heading, 'RB-S III turns tighter')
})

test('Helicopter catalog covers coaxial and tail-rotor models with plausible metrics', () => {
  assert.deepEqual(Object.keys(helicopterSpecs).sort(), [...heliIds].sort())
  for (const id of heliIds) assert.equal(isHelicopterModel(id), true)
  for (const value of ['blackhawk', 'AH-64', '', null, undefined]) {
    assert.equal(isHelicopterModel(value), false)
  }
  const heli = new Helicopter()
  assert.equal(heli.kind, 'helicopter')
  assert.equal(heli.model, 'rescue')
  assert.equal(heli.spec, helicopterSpecs.rescue)
  assert.deepEqual(flight.winch, { x: 1.72, y: 2.55, z: -0.35 })

  const radii = new Set(),
    masses = new Set(),
    cruises = new Set(),
    winches = new Set(),
    rpms = new Set()
  for (const id of heliIds) {
    const spec = helicopterSpecs[id]
    assert.equal(spec.id, id)
    for (const key of [
      'length',
      'rotorRadius',
      'rotorBlades',
      'rotorChord',
      'rotorRpm',
      'mass',
      'maxTakeoff',
      'engineCount',
      'enginePowerKW',
      'maxSpeed',
      'serviceCeiling',
      'cruise',
      'reverse',
      'climb',
      'sink',
      'clearance',
      'ceiling',
      'hoistReach',
      'hoistRate',
      'rotorOmega',
      'rotorInertia',
      'washSpeed',
    ]) {
      assert.ok(Number.isFinite(spec[key]) && spec[key] > 0, `${id}.${key}`)
    }
    assert.ok(spec.rotorRadius >= 5 && spec.rotorRadius <= 9)
    assert.ok(Number.isFinite(spec.tailOmega) && spec.tailOmega >= 0, `${id}.tailOmega`)
    assert.ok(spec.rotorBlades >= 3 && Number.isInteger(spec.rotorBlades))
    assert.ok(spec.maxTakeoff > spec.mass)
    assert.ok(spec.cruise < spec.maxSpeed && spec.cruise > 20)
    assert.ok(spec.reverse < spec.cruise)
    assert.ok(spec.climb > spec.sink && spec.sink > 0)
    assert.ok(spec.ceiling > spec.clearance && spec.clearance > 1.5)
    assert.ok(spec.hoistReach > spec.winch.y)
    for (const point of [spec.hub, spec.tailHub, spec.winch]) {
      assert.ok([point.x, point.y, point.z].every(Number.isFinite))
    }
    for (const light of Object.values(spec.lights)) {
      assert.ok(light.length === 3 && light.every(Number.isFinite))
    }
    assert.ok(Array.isArray(spec.armament))
    if (id === 'rescue') assert.equal(spec.armament.length, 0)
    else assert.ok(spec.armament.length >= 2, `${id} lists its weapons`)

    const metrics = helicopterMetrics(spec)
    for (const [key, value] of Object.entries(metrics)) {
      assert.ok(Number.isFinite(value) && value > 0, `${id} metric ${key}`)
    }
    const area = Math.PI * spec.rotorRadius ** 2 * (spec.coaxial ? 2 : 1)
    assert.ok(Math.abs(metrics.discArea - area) < 1e-6)
    assert.ok(Math.abs(metrics.idealHoverPowerKW - (spec.maxTakeoff * 9.81 * metrics.hoverInducedVelocity) / 1000) < 1e-6)
    assert.ok(Math.abs(metrics.hoverPowerKW - metrics.idealHoverPowerKW / 0.72) < 1e-6)
    assert.ok(metrics.rotorTipSpeed > 170 && metrics.rotorTipSpeed < 240, `${id} tip speed ${metrics.rotorTipSpeed}`)
    assert.ok(Math.abs(metrics.powerLoading - (spec.engineCount * spec.enginePowerKW) / (spec.maxTakeoff / 1000)) < 1e-6)

    radii.add(spec.rotorRadius)
    masses.add(spec.mass)
    cruises.add(spec.cruise)
    rpms.add(spec.rotorRpm)
    winches.add([spec.winch.x, spec.winch.y, spec.winch.z].join(','))
  }
  assert.equal(radii.size, heliIds.length, 'rotor radius differs per model')
  assert.equal(masses.size, heliIds.length, 'mass differs per model')
  assert.equal(cruises.size, heliIds.length, 'cruise speed differs per model')
  assert.equal(rpms.size, heliIds.length, 'rotor RPM differs per model')
  assert.equal(winches.size, heliIds.length, 'winch anchor differs per model')

  const ka = helicopterSpecs.k52
  assert.equal(ka.coaxial, true)
  assert.equal(ka.tailRotorRadius, 0)
  assert.equal(ka.tailBlades, 0)
  assert.equal(ka.tailOmega, 0)
  assert.ok(ka.upperHub && ka.upperHub.x === ka.hub.x && ka.upperHub.z === ka.hub.z)
  assert.ok(ka.upperHub.y > ka.hub.y)
  for (const id of heliIds) {
    const spec = helicopterSpecs[id]
    if (id === 'k52') continue
    assert.equal(spec.coaxial, false)
    assert.equal(spec.upperHub, undefined)
    assert.ok(spec.tailRotorRadius > 0 && spec.tailBlades >= 3)
    assert.ok(spec.tailOmega > 0)
  }
})

test('Each helicopter uses its own aerodynamic envelope, rotors and rescue hoist', () => {
  for (const id of heliIds) {
    const spec = helicopterSpecs[id]
    const flightModel = new Helicopter(id)
    flightModel.deploy(0, 0, 0, 0, still, 50)
    for (let i = 0; i < 60 * 20; i++) flightModel.step(1 / 60, still, { thrust: 1, turn: 0 })
    assert.ok(Math.abs(flightModel.speed - spec.cruise) < spec.cruise * 0.01, `${id} speed ${flightModel.speed}`)
    assert.ok(flightModel.pitch < -0.05, `${id} noses down`)
    assert.ok(flightModel.position.z < -100, `${id} flies forward`)

    const turning = new Helicopter(id)
    turning.deploy(0, 0, 0, spec.cruise * 0.6, still, 50)
    for (let i = 0; i < 60 * 2; i++) turning.step(1 / 60, still, { thrust: 0.6, turn: 1 })
    assert.ok(turning.heading > 0.2, `${id} turns right`)
    assert.ok(turning.roll < -0.01, `${id} banks right`)

    const climbing = new Helicopter(id)
    climbing.deploy(0, 0, 0, 0, still, 50)
    for (let i = 0; i < 60 * 8; i++) climbing.step(1 / 60, still, { thrust: 0, turn: 0, climb: 1 })
    assert.ok(climbing.heaveVelocity > spec.climb * 0.85, `${id} climb rate ${climbing.heaveVelocity}`)
    assert.ok(climbing.altitude > 50 + spec.climb * 4, `${id} gains altitude`)

    const rotors = new Helicopter(id)
    rotors.deploy(0, 0, 0, 0, still, 50)
    rotors.step(1 / 60, still, { thrust: 0, turn: 0 })
    assert.ok(Math.abs(rotors.rotorAngle - spec.rotorOmega / 60) < 1e-9, `${id} rotor rate`)
    assert.ok(Math.abs(rotors.tailAngle - spec.tailOmega / 60) < 1e-9, `${id} tail rate`)
    if (spec.coaxial) assert.equal(rotors.tailAngle, 0, 'coaxial models have no tail rotor')

    const hoist = new Helicopter(id)
    hoist.deploy(10, -20, 0.4, 0, still, 10)
    assert.equal(hoist.toggleWinch(), true)
    for (let i = 0; i < 60 * 10; i++) hoist.step(1 / 60, still, { thrust: 0, turn: 0 })
    assert.ok(hoist.basketInWater, `${id} basket reaches the water`)
    assert.ok(hoist.hoist <= spec.hoistReach)
    const bottom = hoist.position.y + spec.winch.y - hoist.hoist
    assert.ok(Math.abs(bottom - -0.35) < 0.6, `${id} basket depth ${bottom}`)
  }
})

test('Weather and craft URL parameters resolve with safe defaults and overrides', () => {
  const query = new URLSearchParams(
    'weather=clear&boat=rbs3&heli=k52&craft=helicopter&event=off',
  )
  assert.equal(initialWeather(query), 'clear')
  assert.equal(initialBoat(query), 'rbs3')
  assert.equal(initialHeli(query), 'k52')
  assert.equal(initialCraft(query), 'helicopter')
  assert.equal(initialEncounters(query), false)
  for (const mode of weatherModes) {
    assert.equal(initialWeather(new URLSearchParams(`weather=${mode}`)), mode)
  }
  const invalid = new URLSearchParams(
    'weather=tornado&boat=ferry&heli=ufo&craft=submarine&event=maybe',
  )
  assert.equal(initialWeather(invalid), 'storm')
  assert.equal(initialBoat(invalid), 'rescue')
  assert.equal(initialHeli(invalid), 'rescue')
  assert.equal(initialCraft(invalid), 'boat')
  assert.equal(initialEncounters(invalid), true)
})
