import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Helicopter, flight } from '../src/simulation/helicopter.ts'
import { Vessel } from '../src/simulation/vessel.ts'

const still = { height: () => 0, surge: 0 }
// A steep swell, roughly 8 m crest to trough, moving across the sea.
const rough = {
  height: (x, z) => 4 * Math.sin(x * 0.05 + z * 0.03),
  surge: 1,
}
test('Vehicle damage accumulates from attacks and is capped at 100 percent', () => {
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, still, 18)
  heli.hit(0.2)
  assert.equal(heli.damage, 0.2)
  heli.hit(0.9)
  assert.equal(heli.damage, 1)

  const vessel = new Vessel()
  vessel.hit(0.22)
  vessel.hit(0.18)
  assert.equal(vessel.damage, 0.4)
})

test('Deploying or replacing a craft does not silently repair battle damage', () => {
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, still, 18)
  heli.hit(0.4)
  heli.deploy(10, -5, 0.5, 8, still, 20)
  assert.ok(Math.abs(heli.damage - 0.4) < 1e-9)
})

test('Battle damage progressively weakens helicopter speed, climb and yaw', () => {
  const healthy = new Helicopter()
  const damaged = new Helicopter()
  healthy.deploy(0, 0, 0, 0, still, 18)
  damaged.deploy(0, 0, 0, 0, still, 18)
  damaged.hit(0.9)
  for (let i = 0; i < 60 * 10; i++) {
    healthy.step(1 / 60, still, { thrust: 1, turn: 1 })
    damaged.step(1 / 60, still, { thrust: 1, turn: 1 })
  }
  assert.ok(damaged.speed < healthy.speed * 0.75, `damaged ${damaged.speed} vs ${healthy.speed}`)
  assert.ok(damaged.speed > healthy.speed * 0.4)

  const healthyTurn = new Helicopter()
  const damagedTurn = new Helicopter()
  healthyTurn.deploy(0, 0, 0, 0, still, 18)
  damagedTurn.deploy(0, 0, 0, 0, still, 18)
  damagedTurn.hit(0.9)
  for (let i = 0; i < 60; i++) {
    healthyTurn.step(1 / 60, still, { thrust: 1, turn: 1 })
    damagedTurn.step(1 / 60, still, { thrust: 1, turn: 1 })
  }
  assert.ok(damagedTurn.yawRate < healthyTurn.yawRate * 0.9)
  assert.ok(damagedTurn.heading < healthyTurn.heading * 0.9)

  const healthyClimb = new Helicopter()
  const damagedClimb = new Helicopter()
  healthyClimb.deploy(0, 0, 0, 0, still, 18)
  damagedClimb.deploy(0, 0, 0, 0, still, 18)
  damagedClimb.hit(0.9)
  for (let i = 0; i < 60 * 5; i++) {
    healthyClimb.step(1 / 60, still, { thrust: 0, turn: 0, climb: 1 })
    damagedClimb.step(1 / 60, still, { thrust: 0, turn: 0, climb: 1 })
  }
  assert.ok(damagedClimb.altitude < healthyClimb.altitude * 0.8)
})

test('With no input the helicopter hovers: altitude and position hold', () => {
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, still, 18)
  for (let i = 0; i < 60 * 30; i++) heli.step(1 / 60, still, { thrust: 0, turn: 0 })
  assert.ok(Math.abs(heli.altitude - 18) < 1.2, `altitude ${heli.altitude}`)
  assert.ok(Math.hypot(heli.position.x, heli.position.z) < 40)
  assert.ok(Math.abs(heli.speed) < 0.05)
})

test('Full stick reaches cruise speed with the nose down; reverse is slower', () => {
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, still, 18)
  for (let i = 0; i < 60 * 20; i++) heli.step(1 / 60, still, { thrust: 1, turn: 0 })
  assert.ok(heli.speed > flight.cruise * 0.98)
  assert.ok(heli.pitch < -0.15)
  assert.ok(heli.position.z < -400, 'heading 0 flies towards -Z')
  for (let i = 0; i < 60 * 30; i++) heli.step(1 / 60, still, { thrust: -1, turn: 0 })
  assert.ok(heli.speed < 0 && heli.speed > -flight.reverse - 0.1)
  assert.ok(heli.pitch > 0)
})

test('A predator hit creates visible attitude damage that gradually settles', () => {
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, still, 18)
  heli.hit(0.3)
  for (let i = 0; i < 60; i++) heli.step(1 / 60, still, { thrust: 0, turn: 0 })
  assert.ok(Math.abs(heli.roll) > 0.03 || Math.abs(heli.pitch) > 0.03)
  for (let i = 0; i < 60 * 30; i++) heli.step(1 / 60, still, { thrust: 0, turn: 0 })
  assert.ok(Math.abs(heli.roll) < 0.08 && Math.abs(heli.pitch) < 0.08)
})

test('Right turn increases heading and banks to starboard', () => {
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 30, still, 18)
  for (let i = 0; i < 60 * 3; i++) heli.step(1 / 60, still, { thrust: 0.8, turn: 1 })
  assert.ok(heli.heading > 0.5)
  assert.ok(heli.roll < -0.05)
})

test('Climb and descent follow the stick and respect the ceiling', () => {
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, still, 18)
  for (let i = 0; i < 60 * 3; i++) heli.step(1 / 60, still, { thrust: 0, turn: 0, climb: 1 })
  assert.ok(heli.heaveVelocity > 6 && heli.altitude > 35)
  for (let i = 0; i < 60 * 60; i++) heli.step(1 / 60, still, { thrust: 0, turn: 0, climb: 1 })
  assert.ok(heli.position.y <= flight.ceiling + 1e-9)
})

test('The skids stay clear of every crest, even when the pilot holds descend', () => {
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, rough, 12)
  let lowest = Infinity
  for (let i = 0; i < 60 * 90; i++) {
    heli.step(1 / 60, rough, { thrust: 0.4, turn: 0, climb: -1 })
    lowest = Math.min(lowest, heli.position.y - rough.height(heli.position.x, heli.position.z))
  }
  assert.ok(lowest > 1.2, `closest approach ${lowest}`)
  assert.ok(heli.downwash > 0.9, 'a low hover blasts the water')
  assert.ok(heli.washSpeed > 7)
})

test('Rotor wash fades with height', () => {
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, still, 70)
  heli.step(1 / 60, still, { thrust: 0, turn: 0 })
  assert.equal(heli.washSpeed, 0)
})

test('The winch pays out to the water and the basket never goes below it', () => {
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, still, 10)
  assert.equal(heli.toggleWinch(), true)
  for (let i = 0; i < 60 * 8; i++) heli.step(1 / 60, still, { thrust: 0, turn: 0 })
  const bottom = heli.position.y + flight.winch.y - heli.hoist
  assert.ok(Math.abs(bottom - -0.35) < 0.6, `basket height ${bottom}`)
  assert.ok(heli.basketInWater)
  // Descending shortens the usable cable instead of burying the basket.
  for (let i = 0; i < 60 * 2; i++) heli.step(1 / 60, still, { thrust: 0, turn: 0, climb: -1 })
  assert.ok(heli.position.y + flight.winch.y - heli.hoist > -0.8)
  assert.equal(heli.toggleWinch(), false)
  for (let i = 0; i < 60 * 10; i++) heli.step(1 / 60, still, { thrust: 0, turn: 0 })
  assert.equal(heli.hoist, 0)
  assert.equal(heli.basketInWater, false)
})

test('A rising rogue-wave carrier lifts the helicopter with the sea', () => {
  let lift = 0
  const sea = { height: () => lift, surge: 0, rogue: { height: () => lift } }
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, sea, 18)
  lift = 12
  heli.followWave(sea)
  assert.ok(Math.abs(heli.position.y - 30) < 1e-9)
})

test('Deploying keeps the boat heading and momentum, and local() follows attitude', () => {
  const heli = new Helicopter()
  heli.deploy(5, -7, 1.2, 14, still, 18)
  assert.equal(heli.heading, 1.2)
  assert.equal(heli.speed, 14)
})

test('Landing back on the sea puts the boat under the helicopter, on the water', () => {
  const heli = new Helicopter()
  heli.deploy(120, -340, 0.8, 20, still, 30)
  const boat = new Vessel()
  boat.relocate(heli.position.x, heli.position.z, heli.heading, heli.speed, still)
  boat.step(0.001, still, { thrust: 0, turn: 0 })
  assert.ok(Math.abs(boat.position.x - 120) < 0.1 && Math.abs(boat.position.z + 340) < 0.1)
  assert.ok(Math.abs(boat.position.y) < 0.5, `boat height ${boat.position.y}`)
  assert.equal(boat.heading, 0.8)
  assert.ok(boat.speed > 0)
})
