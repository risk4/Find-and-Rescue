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
