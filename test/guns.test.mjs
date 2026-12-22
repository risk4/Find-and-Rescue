import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Euler, Quaternion, Vector3 } from 'three'
import { boatSpecs, helicopterSpecs } from '../src/simulation/models.ts'
import { Gun, stepTracers, TRACER_GRAVITY } from '../src/simulation/guns.ts'
import { Tracers } from '../src/render/tracers.ts'

const boatIds = ['rescue', 'rbs3']
const heliIds = ['rescue', 'mh60r', 'apache', 'k52']
const armedBoats = ['rbs3']
const armedHelis = ['mh60r', 'apache', 'k52']

// Minimal stand-in for a Craft: the gun only needs the muzzle transform.
function craftAt(position = new Vector3(), quaternion = new Quaternion()) {
  return {
    attitude: quaternion,
    local(out, x, y, z) {
      return out.set(x, y, z).applyQuaternion(quaternion).add(position)
    },
  }
}

function checkGunSpec(spec, label) {
  assert.equal(typeof spec.name, 'string', `${label}.name`)
  assert.ok(spec.name.length > 0)
  assert.equal(typeof spec.caliber, 'string')
  for (const key of ['rpm', 'speed', 'range', 'width', 'flash']) {
    assert.ok(Number.isFinite(spec[key]) && spec[key] > 0, `${label}.${key}`)
  }
  assert.ok(spec.spread >= 0 && spec.spread < 0.1, `${label}.spread`)
  assert.ok(spec.tone >= 0 && spec.tone <= 1, `${label}.tone`)
  if (spec.magazine === undefined) {
    assert.equal(spec.reload, undefined, `${label}.reload needs a magazine`)
  } else {
    assert.ok(Number.isInteger(spec.magazine) && spec.magazine > 0, `${label}.magazine`)
    assert.ok(Number.isFinite(spec.reload) && spec.reload > 0, `${label}.reload`)
  }
  assert.equal(spec.muzzle.length, 3)
  assert.ok(spec.muzzle.every(Number.isFinite))
  assert.equal(spec.direction.length, 3)
  assert.ok(spec.direction.every(Number.isFinite))
  const length = Math.hypot(...spec.direction)
  assert.ok(length > 0.5, `${label}.direction`)
  assert.ok(spec.direction[2] < 0, `${label} fires towards the bow (-Z)`)
}

test('Armed craft carry gun specs; rescue craft stay unarmed', () => {
  for (const id of boatIds) {
    const spec = boatSpecs[id]
    if (armedBoats.includes(id)) checkGunSpec(spec.gun, `boat.${id}.gun`)
    else assert.equal(spec.gun, undefined, `boat.${id} has no gun`)
  }
  for (const id of heliIds) {
    const spec = helicopterSpecs[id]
    if (armedHelis.includes(id)) checkGunSpec(spec.gun, `heli.${id}.gun`)
    else assert.equal(spec.gun, undefined, `heli.${id} has no gun`)
  }
  const names = new Set([
    boatSpecs.rbs3.gun.name,
    helicopterSpecs.mh60r.gun.name,
    helicopterSpecs.apache.gun.name,
    helicopterSpecs.k52.gun.name,
  ])
  assert.equal(names.size, 4, 'each armed craft has its own primary gun')
  assert.ok(helicopterSpecs.apache.gun.tone > boatSpecs.rbs3.gun.tone)
  assert.ok(helicopterSpecs.apache.gun.flash > boatSpecs.rbs3.gun.flash)
})

test('Gun cadence follows RPM, resets on release and caps per-frame shots', () => {
  const spec = boatSpecs.rbs3.gun
  const gun = new Gun(spec, 7)
  const craft = craftAt()
  const out = []
  assert.equal(gun.update(1 / 60, craft, false, out), 0)
  assert.equal(out.length, 0)
  let fired = 0
  for (let i = 0; i < 60; i++) fired += gun.update(1 / 60, craft, true, out)
  assert.equal(fired, out.length)
  assert.ok(Math.abs(fired - spec.rpm / 60) <= 1, `fired ${fired} in one second`)
  assert.equal(gun.shots, fired)

  // Releasing the trigger clears the belt; pressing again fires immediately.
  assert.equal(gun.update(1 / 60, craft, false, out), 0)
  const before = out.length
  assert.equal(gun.update(1 / 60, craft, true, out), 1)
  assert.equal(out.length, before + 1)

  const burst = new Gun(spec, 9)
  const many = []
  assert.equal(burst.update(10, craft, true, many), 8, 'large tick is capped')
  assert.equal(many.length, 8)
})

test('A magazine gun empties, pauses to reload and then resumes firing', () => {
  const spec = { ...boatSpecs.rbs3.gun, magazine: 10, reload: 2 }
  const craft = craftAt()
  const gun = new Gun(spec, 7)
  assert.equal(gun.magazine, 10)
  assert.equal(gun.reloadTime, 2)
  assert.equal(gun.rounds, 10)
  assert.equal(gun.reloading, false)
  const out = []
  const dt = 1 / 60
  let elapsed = 0
  while (gun.rounds > 0 && elapsed < 5) {
    gun.update(dt, craft, true, out)
    elapsed += dt
  }
  assert.equal(gun.rounds, 0)
  assert.equal(out.length, 10, 'fires exactly the ready magazine')
  assert.equal(gun.rounds, 0)
  assert.equal(gun.reloading, true, 'reload starts as soon as the last round leaves')
  assert.equal(gun.reloadRemaining, 2)

  // Holding the trigger through the pause produces nothing until the reload completes.
  const duringReload = out.length
  for (let i = 0; i < 30; i++) {
    assert.equal(gun.update(dt, craft, true, out), 0)
    assert.equal(gun.rounds, 0)
    assert.equal(gun.reloading, true)
  }
  assert.equal(out.length, duringReload)
  assert.ok(Math.abs(gun.reloadRemaining - 1.5) < 1e-6, `remaining ${gun.reloadRemaining}`)

  // Releasing the trigger does not cancel the reload; the gun is full again afterwards.
  let firedDuringPause = 0
  for (let i = 0; i < 29; i++) firedDuringPause += gun.update(dt, craft, false, out)
  assert.equal(firedDuringPause, 0)
  assert.equal(gun.reloading, true, 'still reloading one second into the pause')
  // The short pause in the trigger press stays inside the reload for a few frames.
  assert.ok(gun.update(0.25, craft, false, out) === 0)
  assert.equal(gun.reloading, true, 'a quarter second short of the full pause')
  gun.update(0.8, craft, false, out)
  assert.equal(gun.reloading, false)
  assert.equal(gun.rounds, 10, 'a completed reload refills the magazine')
  assert.equal(out.length, duringReload, 'releasing the trigger keeps the fresh magazine')

  // Pressing the trigger again fires from the refilled magazine.
  assert.equal(gun.update(dt, craft, true, out), 1)
  assert.equal(gun.rounds, 9)

  // Partial magazines are kept while the trigger is released; only an empty one reloads.
  gun.update(0.5, craft, false, out)
  assert.equal(gun.rounds, 9)
  assert.equal(gun.reloading, false)

  // Seeded guns with the same magazine behave identically across a reload cycle.
  const runCycle = () => {
    const sample = new Gun(spec, 7)
    const rounds = []
    for (let i = 0; i < 60; i++) sample.update(1 / 60, craft, true, rounds)
    return { rounds, roundsLeft: sample.rounds, reloading: sample.reloadRemaining, shots: sample.shots }
  }
  assert.deepEqual(runCycle(), runCycle(), 'reload state stays deterministic')
})

test('Reload completion can share a tick with the next shot and respects the per-frame cap', () => {
  const spec = { ...boatSpecs.rbs3.gun, magazine: 20, reload: 1 }
  const craft = craftAt()
  const gun = new Gun(spec, 11)
  const out = []
  assert.equal(gun.update(10, craft, true, out), 8, 'large tick stays capped at eight rounds')
  assert.equal(gun.rounds, 12)
  gun.rounds = 1
  gun.reloadRemaining = 0.5
  // The reload completes early in a long tick; the trigger then fires from the full magazine.
  const fired = gun.update(0.6, craft, true, out)
  assert.ok(fired >= 1 && fired <= 8)
  assert.equal(gun.reloading, false)
  assert.ok(gun.rounds > 1, `refilled and fired: ${gun.rounds} left`)

  // With a zero-length reload the gun still runs dry for at most the cadence interval.
  const instant = new Gun({ ...boatSpecs.rbs3.gun, magazine: 2, reload: 0 }, 13)
  const smallOut = []
  let shots = 0
  for (let i = 0; i < 60; i++) shots += instant.update(1 / 60, craft, true, smallOut)
  assert.ok(shots > 2, 'zero-delay reloads keep cycling after the two-round magazine')
  assert.equal(instant.reloading, false)
})

test('Rounds spawn at the muzzle inside the spread cone and follow craft attitude', () => {
  const spec = helicopterSpecs.apache.gun
  const yaw = new Quaternion().setFromEuler(new Euler(0, Math.PI / 2, 0, 'YXZ'))
  const position = new Vector3(30, 40, -50)
  const craft = craftAt(position, yaw)
  const gun = new Gun(spec, 123)
  const out = []
  for (let i = 0; i < 40; i++) gun.update(1, craft, true, out)
  assert.ok(out.length >= 8)
  const muzzle = new Vector3(...spec.muzzle).applyQuaternion(yaw).add(position)
  const forward = new Vector3(...spec.direction).normalize().applyQuaternion(yaw)
  for (const tracer of out) {
    assert.ok(Math.abs(tracer.x - muzzle.x) < 1e-6)
    assert.ok(Math.abs(tracer.y - muzzle.y) < 1e-6)
    assert.ok(Math.abs(tracer.z - muzzle.z) < 1e-6)
    assert.ok(Math.abs(tracer.age) < 1e-9)
    assert.ok(Math.abs(tracer.life - spec.range / spec.speed) < 1e-9)
    assert.equal(tracer.width, spec.width)
    const velocity = new Vector3(tracer.vx, tracer.vy, tracer.vz)
    assert.ok(Math.abs(velocity.length() - spec.speed) < 1e-6)
    const angle = velocity.angleTo(forward)
    assert.ok(angle <= spec.spread + 1e-6, `spread angle ${angle}`)
    assert.ok(velocity.x < 0 || Math.abs(velocity.x) < spec.speed * spec.spread, 'yaw rotates the shot direction towards -X')
  }
  const gun2 = new Gun(spec, 123)
  const again = []
  gun2.update(1, craft, true, again)
  assert.deepEqual(again[0], out[0], 'seeded spread is deterministic')
})

test('Tracers drop under gravity, strike the sea and expire at maximum range', () => {
  const sea = { height: (x, z) => 0.5 + 0.01 * x }
  const impacts = []
  const tracer = {
    x: 0,
    y: 20,
    z: 0,
    vx: 0,
    vy: 0,
    vz: -60,
    age: 0,
    life: 10,
    width: 0.1,
  }
  let expectedVy = 0
  const dt = 1 / 60
  let previousY = tracer.y
  const pool = [tracer]
  for (let i = 0; i < 600 && pool.length > 0; i++) {
    expectedVy -= TRACER_GRAVITY * dt
    previousY = tracer.y
    stepTracers(pool, dt, sea, (...args) => impacts.push(args))
    if (pool.length === 0) break
    assert.ok(Math.abs(tracer.vy - expectedVy) < 1e-9)
    assert.ok(tracer.y < previousY, 'tracer falls')
  }
  assert.equal(pool.length, 0)
  assert.equal(impacts.length, 1)
  const [x, y, z, vx, vy, vz, width] = impacts[0]
  assert.ok(Math.abs(y - sea.height(x, z)) < 1e-9)
  assert.ok(Math.abs(z - tracer.vz * tracer.age) < 3)
  assert.equal(vx, 0)
  assert.ok(vy < 0 && vz === -60)
  assert.equal(width, 0.1)

  // A shallow round above the waves runs out of life at range/speed.
  const aging = [
    { x: 0, y: 30, z: 0, vx: 0, vy: 0, vz: 0, age: 0.49, life: 0.5, width: 0.08 },
    { x: 0, y: 30, z: 0, vx: 0, vy: 0, vz: 0, age: 0.1, life: 0.5, width: 0.08 },
  ]
  stepTracers(aging, 1 / 60, { height: () => -1000 })
  assert.equal(aging.length, 1)
  assert.ok(aging[0].age > 0.1)
  stepTracers(aging, 0, { height: () => -1000 })
  assert.equal(aging.length, 1, 'non-positive dt does nothing')
  stepTracers(aging, -1, { height: () => -1000 })
  assert.equal(aging.length, 1)
})

test('A seeded shallow water impact can skip once and loses most of its energy', () => {
  const pool = [{ x: 0, y: 1, z: 0, vx: 300, vy: -10, vz: 0, age: 0, life: 4, width: 0.1, ricochetRoll: 0.1 }]
  const impacts = []
  const sea = { height: () => 0 }
  stepTracers(pool, 0.1, sea, (...args) => impacts.push(args))
  assert.equal(pool.length, 1)
  assert.equal(pool[0].ricochets, 1)
  assert.ok(pool[0].y > 0)
  assert.ok(pool[0].vy > 0)
  assert.ok(Math.hypot(pool[0].vx, pool[0].vz) < 300)
  assert.equal(impacts.length, 1)
  assert.equal(impacts[0][7], true, 'impact callback distinguishes a skip')

  // The same bullet is no longer eligible for another water skip.
  pool[0].y = 0.001
  pool[0].vy = -4
  pool[0].ricochetRoll = 0
  stepTracers(pool, 0.02, sea, (...args) => impacts.push(args))
  assert.equal(pool.length, 0)
  assert.equal(impacts.length, 2)
})

test('Steep or unlucky water hits are absorbed normally', () => {
  for (const ricochetRoll of [0, 0.9]) {
    const pool = [{ x: 0, y: 1, z: 0, vx: 40, vy: -80, vz: 0, age: 0, life: 4, width: 0.1, ricochetRoll }]
    const impacts = []
    stepTracers(pool, 0.02, { height: () => 0 }, (...args) => impacts.push(args))
    assert.equal(pool.length, 0)
    assert.equal(impacts.length, 1)
    assert.equal(impacts[0][7], undefined)
  }
})

test('Tracer renderer shows streaks and a short muzzle flash', () => {
  const view = new Tracers()
  const flashPos = new Vector3(1, 2, -3)
  const dir = new Vector3(0, 0, -1)
  view.flashAt(flashPos, dir, 1.2)
  assert.equal(view.group.children.length, 2)
  const streakMesh = view.group.children[0]
  const flashMesh = view.group.children[1]
  const pool = Array.from({ length: 140 }, (_, i) => ({
    x: i,
    y: 5,
    z: -10,
    vx: 0,
    vy: 0,
    vz: -800,
    age: 0,
    life: 1,
    width: 0.1,
  }))
  view.update(pool, 1 / 60)
  assert.equal(streakMesh.count, 128, 'instance pool is capped')
  assert.equal(flashMesh.visible, true)
  assert.ok(flashMesh.position.z < flashPos.z, 'flash sits ahead of the muzzle')
  assert.ok(flashMesh.scale.z > flashMesh.scale.x)
  view.update(pool, 0.1)
  assert.equal(flashMesh.visible, false)
  view.flashAt(flashPos, dir, 1)
  view.clear()
  assert.equal(streakMesh.count, 0)
  assert.equal(flashMesh.visible, false)
})

test('Source shell and HUD document the working machine gun', () => {
  const full = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const cut = full.indexOf('<!--\nThe MIT License')
  const html = cut === -1 ? full : full.slice(0, cut)
  const hud = readFileSync(new URL('../src/rescue/hud.ts', import.meta.url), 'utf8')
  assert.ok(html.includes('id="fire"'), 'touch fire button exists in the source shell')
  assert.ok(html.includes('Q menembak'))
  assert.ok(html.includes('tombol <b>Tembak</b>'))
  assert.ok(!html.includes('senjata hanya perlengkapan visual'))
  assert.ok(!html.includes('perlengkapan tempur baru berupa tampilan'))
  assert.ok(!html.includes('(slot tempur)'))
  assert.ok(hud.includes('Q'))
  assert.ok(hud.includes('Tembak'))
  assert.ok(hud.includes('senapan mesin'))
})
