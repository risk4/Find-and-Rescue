import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Rescue, pace, total } from '../src/rescue/rescue.ts'

const boat = (o = {}) => ({ kind: 'boat', x: 0, z: 0, heading: 0, speed: 5, ...o })
function step(r, craft, seconds) {
  const events = []
  for (let i = 0; i < seconds * 30; i++) events.push(...r.update(1 / 30, craft))
  return events
}

test('Five survivors, the first one close, all deterministic from the seed', () => {
  const a = new Rescue(7, 0, 0)
  const b = new Rescue(7, 0, 0)
  assert.equal(a.victims.length, total)
  assert.deepEqual(a.victims, b.victims)
  a.update(0, boat())
  assert.ok(a.distance >= 105 && a.distance <= 160)
})

test('Helicopter missions spread later survivors farther while the first survivor stays close', () => {
  const boatMission = new Rescue(19, 0, 0, 'boat', 'standard')
  const heliMission = new Rescue(19, 0, 0, 'helicopter', 'standard')
  const extremeMission = new Rescue(19, 0, 0, 'helicopter', 'extreme')
  const distances = (mission) => mission.victims.map((victim) => Math.hypot(victim.x, victim.z))
  const boatDistances = distances(boatMission)
  const heliDistances = distances(heliMission)
  const extremeDistances = distances(extremeMission)
  assert.equal(heliDistances[0], boatDistances[0])
  assert.ok(heliDistances.slice(1).every((distance, i) => distance > boatDistances[i + 1]))
  assert.ok(extremeDistances.slice(1).every((distance, i) => distance > heliDistances[i + 1]))
})

test('The compass points at the survivor relative to the heading', () => {
  const r = new Rescue(3, 0, 0)
  const v = r.victims[0]
  r.victims.slice(1).forEach((o) => (o.saved = true))
  Object.assign(v, { x: 100, z: 0, vx: 0, vz: 0 })
  r.update(0, boat({ heading: 0 }))
  assert.ok(Math.abs(r.bearing - Math.PI / 2) < 1e-9) // due east, heading north
  r.update(0, boat({ heading: Math.PI / 2 }))
  assert.ok(Math.abs(r.bearing) < 1e-9)
  assert.ok(Math.abs(r.distance - 100) < 1e-9)
})

test('A slow boat alongside rescues, a fast one does not', () => {
  const r = new Rescue(3, 0, 0)
  Object.assign(r.victims[0], { x: 5, z: 0, vx: 0, vz: 0 })
  const fast = step(r, boat({ speed: 15 }), 8)
  assert.equal(r.saved, 0)
  assert.ok(fast.some((e) => e.type === 'hint' && e.hint === 'slow'))
  const slow = step(r, boat({ speed: 3 }), 2)
  assert.equal(r.saved, 1)
  assert.ok(slow.some((e) => e.type === 'saved' && e.count === 1))
})

test('The helicopter needs the basket in the water beside the survivor', () => {
  const r = new Rescue(3, 0, 0)
  Object.assign(r.victims[0], { x: 3, z: 0, vx: 0, vz: 0 })
  const heli = (o) => ({ kind: 'helicopter', x: 0, z: 0, heading: 0, speed: 1, ...o })
  const events = step(r, heli({ basketInWater: false }), 8)
  assert.equal(r.saved, 0)
  assert.ok(events.some((e) => e.type === 'hint' && e.hint === 'winch'))
  step(r, heli({ basketInWater: true }), 3)
  assert.equal(r.saved, 1)
})

test('Sailing away from the survivor triggers the off-route tip, then waits', () => {
  const r = new Rescue(3, 0, 0)
  Object.assign(r.victims[0], { x: 0, z: -150, vx: 0, vz: 0 }) // dead ahead
  const events = step(r, boat({ heading: Math.PI, speed: 12 }), 12)
  const tips = events.filter((e) => e.type === 'hint' && e.hint === 'offRoute')
  assert.equal(tips.length, 1)
  const later = step(r, boat({ heading: Math.PI, speed: 12 }), 12)
  assert.equal(later.filter((e) => e.hint === 'offRoute').length, 0)
})

test('Facing the survivor never raises the off-route tip', () => {
  const r = new Rescue(3, 0, 0)
  Object.assign(r.victims[0], { x: 0, z: -400, vx: 0, vz: 0 })
  const events = step(r, boat({ heading: 0, speed: 3.2 }), 30)
  assert.equal(events.filter((e) => e.type === 'hint').length, 0)
})

test('Finishing the last survivor reports the mission done; pace labels follow knots', () => {
  const r = new Rescue(3, 0, 0)
  r.victims.slice(1).forEach((o) => (o.saved = true))
  r.saved = total - 1
  Object.assign(r.victims[0], { x: 2, z: 0, vx: 0, vz: 0 })
  const events = step(r, boat({ speed: 1 }), 2)
  assert.ok(events.some((e) => e.type === 'done'))
  assert.ok(r.done)
  assert.deepEqual([pace(5), pace(20), pace(45)], ['PELAN', 'SEDANG', 'CEPAT'])
})
