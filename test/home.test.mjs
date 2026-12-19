import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Rescue, homeRadius, total } from '../src/rescue/rescue.ts'
import { steerHome } from '../src/rescue/base.ts'
import { Vessel } from '../src/simulation/vessel.ts'
import { Helicopter } from '../src/simulation/helicopter.ts'

const still = { height: () => 0, surge: 0 }

function finished(origin = [0, 0]) {
  const r = new Rescue(5, origin[0], origin[1])
  r.victims.forEach((v) => (v.saved = true))
  r.saved = total
  return r
}

test('With everyone rescued the compass leads to the base, and arrival is reported once', () => {
  const r = finished()
  const far = { kind: 'boat', x: 300, z: -400, heading: 0, speed: 6 }
  assert.deepEqual(r.update(0.1, far), [])
  assert.ok(Math.abs(r.distance - 500) < 1e-9)
  assert.equal(r.home, false)
  // Facing -Z with the base behind and to port (-X, +Z).
  assert.ok(Math.abs(r.bearing) > 2)
  const near = { kind: 'boat', x: 5, z: 5, heading: 0, speed: 1 }
  const events = []
  for (let i = 0; i < 100; i++) events.push(...r.update(0.05, near))
  assert.equal(events.filter((e) => e.type === 'home').length, 1)
  assert.equal(r.home, true)
  assert.deepEqual(r.update(1, near), [])
})

test('Passing the base at speed does not count as arriving', () => {
  const r = finished()
  const events = []
  for (let i = 0; i < 200; i++) events.push(...r.update(0.05, { kind: 'boat', x: 3, z: 0, heading: 0, speed: 12 }))
  assert.equal(events.length, 0)
  assert.equal(r.home, false)
})

test('Losing the last survivor also ends the mission and sends the craft home', () => {
  const r = new Rescue(5, 0, 0)
  r.victims.slice(1).forEach((v) => (v.saved = true))
  r.saved = total - 1
  const events = r.lose(0)
  assert.ok(events.some((e) => e.type === 'over'))
  assert.ok(r.complete && !r.done)
  r.update(0.1, { kind: 'boat', x: 200, z: 0, heading: 0, speed: 5 })
  assert.ok(Math.abs(r.distance - 200) < 1e-9)
})

function sail(craft, base, seconds) {
  const home = new Rescue(1, base.x, base.z)
  home.victims.forEach((v) => (v.saved = true))
  home.saved = total
  let arrivedAt = null
  for (let i = 0; i < seconds * 30; i++) {
    const pose = {
      kind: craft.kind,
      x: craft.position.x,
      z: craft.position.z,
      heading: craft.heading,
      speed: craft.speed,
      altitude: craft.altitude,
    }
    craft.step(1 / 30, still, steerHome(pose, base))
    home.update(1 / 30, pose)
    if (home.home && arrivedAt === null) arrivedAt = i / 30
  }
  return { home, arrivedAt }
}

test('The boat autopilot turns around, finds the base and stops there', () => {
  const boat = new Vessel('rescue')
  boat.relocate(-350, 420, 1.0, 12, still)
  boat.step(0.001, still, { thrust: 0, turn: 0 })
  const { home, arrivedAt } = sail(boat, { x: 0, z: 0 }, 400)
  assert.ok(home.home, `distance left ${home.distance.toFixed(0)} m, speed ${boat.speed.toFixed(1)}`)
  assert.ok(arrivedAt < 300, `took ${arrivedAt}s`)
  assert.ok(Math.hypot(boat.position.x, boat.position.z) < homeRadius.boat + 5)
})

test('The helicopter autopilot flies home, holds a hover height and stops', () => {
  const heli = new Helicopter('rescue')
  heli.deploy(500, -600, 2.5, 10, still, 40)
  const { home, arrivedAt } = sail(heli, { x: 0, z: 0 }, 400)
  assert.ok(home.home, `distance left ${home.distance.toFixed(0)} m, speed ${heli.speed.toFixed(1)}`)
  assert.ok(arrivedAt < 300, `took ${arrivedAt}s`)
  assert.ok(heli.altitude > 8 && heli.altitude < 22, `altitude ${heli.altitude}`)
})
