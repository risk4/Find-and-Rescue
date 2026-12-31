import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { ARC, SEA_ARC, isThreat, lead, pickTarget, sharkVelocity } from '../src/rescue/autofire.ts'
import { Gun, stepTracers } from '../src/simulation/guns.ts'
import { boatSpecs } from '../src/simulation/models.ts'

const sea = { height: () => -50 } // far below, so rounds only meet the target
const mount = (o = {}) => ({ x: 0, y: 2, z: 0, heading: 0, speed: 880, range: 1000, ...o })

function shark(o = {}) {
  return { id: 1, state: 'lunge', x: 0, z: -150, heading: 0, speed: 5, ...o }
}
const part = (s, o = {}) => ({ id: s.id, x: s.x, y: 0, z: s.z, radius: 0.6, ...o })

// Fly a round from the solution and report whether it strikes a moving target.
function strike(m, s, dir, spread = 0) {
  const target = part(s)
  const [vx, vz] = sharkVelocity(s)
  const round = {
    x: m.x, y: m.y, z: m.z,
    vx: dir[0] * m.speed, vy: dir[1] * m.speed, vz: dir[2] * m.speed,
    age: 0, life: m.range / m.speed, width: 0.05,
  }
  let hit = false
  const dt = 1 / 120
  for (let i = 0; i < 600 && !hit; i++) {
    target.x += vx * dt
    target.z += vz * dt
    stepTracers([round], dt, sea, undefined, {
      list: [target],
      hit: () => { hit = true },
    })
  }
  void spread
  return hit
}

test('Only winding-up or lunging sharks are threats', () => {
  assert.ok(isThreat({ state: 'lunge' }) && isThreat({ state: 'windup' }))
  for (const state of ['circle', 'repel', 'flee', 'dead', 'gone']) assert.equal(isThreat({ state }), false)
})

test('The solved direction lands on a stationary and a charging shark', () => {
  const m = mount()
  for (const s of [shark({ state: 'windup', speed: 0, heading: 1 }), shark({ x: 40, z: -220, heading: 0.4 })]) {
    const sol = lead(m, s.x, 0, s.z, ...sharkVelocity(s))
    assert.ok(sol, 'solution exists')
    assert.ok(strike(m, s, sol.dir), `missed ${s.state}`)
  }
})

test('An aimed round beats a straight-ahead round against a shark off the bow', () => {
  const m = mount()
  const s = shark({ x: 120, z: -100, heading: 2.2 })
  const sol = lead(m, s.x, 0, s.z, ...sharkVelocity(s))
  assert.ok(strike(m, s, sol.dir))
  assert.equal(strike(m, s, [0, 0, -1]), false)
})

test('Targets beyond the tracer range have no solution', () => {
  assert.equal(lead(mount({ range: 300 }), 0, 0, -400, 0, 0), null)
})

test('Near-vertical targets overhead get a direct-fire solution instead of reading as blocked', () => {
  const fullSphere = { azimuth: Math.PI, depressed: -Math.PI / 2, raised: Math.PI / 2 }
  const m = mount({ y: 2, arc: fullSphere })
  // Directly above the muzzle: fire straight up, distance is the height gap.
  const over = lead(m, 0, 45, 0, 0, 0)
  assert.ok(over, 'a target straight overhead has a firing solution')
  assert.ok(over.dir[1] > 0.999, 'the round goes straight up')
  assert.ok(Math.abs(over.distance - 43) < 1e-9)
  // A flyer hovering just off vertical: the round aims at it.
  const lean = lead(m, 0.3, 6, -0.2, 0, 0)
  assert.ok(lean, 'a target hovering nearly overhead has a firing solution')
  assert.ok(Math.abs(Math.hypot(...lean.dir) - 1) < 1e-9)
  assert.ok(lean.dir[1] > 0.9 && lean.dir[0] > 0 && lean.dir[2] < 0, 'aims at the overhead flyer')
  // Range still limits straight-up shots.
  assert.equal(lead(mount({ range: 30 }), 0, 45, 0, 0, 0), null)

  // With a full-sphere vehicle turret the rhamph attacking overhead is engaged.
  const rhamph = {
    kind: 'rhamph',
    id: 11,
    state: 'attack',
    x: 0,
    y: 2.3,
    z: 0.2,
    heading: 0,
    speed: 0,
    vx: 0,
    vy: 0,
    vz: 0,
  }
  const pick = pickTarget(m, [rhamph], [
    { kind: 'rhamph', id: 11, x: 0, y: 2.3, z: 0.2, radius: 1.15 },
  ])
  assert.ok(pick.fire, 'an overhead rhamph is engaged')
  assert.equal(pick.blocked, false)
  assert.equal(pick.fire.targetX, 0, 'the solution reports the target position for slewing the ring')
  assert.equal(pick.fire.targetZ, 0.2)
})

test('pickTarget prefers a lunging shark and ignores circling ones', () => {
  const m = mount()
  const near = shark({ id: 1, state: 'windup', z: -60 })
  const far = shark({ id: 2, state: 'lunge', z: -200 })
  const idle = shark({ id: 3, state: 'circle', z: -30 })
  const parts = [near, far, idle].map((s) => part(s))
  const pick = pickTarget(m, [near, far, idle], parts)
  assert.equal(pick.fire?.id, 2)
  assert.equal(pickTarget(m, [idle], parts).fire, null)
  assert.equal(pickTarget(m, [idle], parts).blocked, false)
})

test('A threat behind the craft is reported as blocked, not fired on', () => {
  const m = mount()
  const behind = shark({ z: 120 })
  const pick = pickTarget(m, [behind], [part(behind)])
  assert.equal(pick.fire, null)
  assert.equal(pick.blocked, true)
  assert.ok(ARC.azimuth < Math.PI)
})

test('Sea auto-fire engages threats from every bearing and steep elevation', () => {
  const m = mount({ arc: SEA_ARC })
  const behind = shark({ z: 120 })
  const rear = pickTarget(m, [behind], [part(behind)])
  assert.ok(rear.fire, 'a threat directly behind is engaged')
  assert.equal(rear.blocked, false)

  const ptero = {
    kind: 'pterosaur',
    id: 7,
    state: 'dive',
    x: 0,
    y: 45,
    z: -20,
    heading: 0,
    speed: 20,
    vx: 0,
    vy: 0,
    vz: 0,
  }
  const above = pickTarget(m, [ptero], [
    { kind: 'pterosaur', id: 7, x: 0, y: 45, z: -20, radius: 1.5 },
  ])
  assert.ok(above.fire, 'a diving pterosaur above the boat is engaged')
  assert.equal(pickTarget(mount(), [ptero], [
    { kind: 'pterosaur', id: 7, x: 0, y: 45, z: -20, radius: 1.5 },
  ]).fire, null, 'the narrow default mount stays restricted')

  const eel = {
    kind: 'eel',
    id: 8,
    state: 'attack',
    x: 0,
    z: -20,
    heading: 0,
    speed: 0,
    vx: 0,
    vz: 0,
  }
  const heliMount = mount({ y: 18, z: 0, arc: SEA_ARC })
  const below = pickTarget(heliMount, [eel], [
    { kind: 'eel', id: 8, x: 0, y: -22, z: -20, radius: 1 },
  ])
  assert.ok(below.fire, 'a threat below a hovering helicopter is engaged')
})

test('Gun fires along the commanded aim, not the fixed bore, and keeps its spread', () => {
  const spec = boatSpecs.rbs3.gun
  assert.ok(spec, 'rbs3 is armed')
  const craft = {
    local: (v, x, y, z) => v.set(x, y, z),
    attitude: { x: 0, y: 0, z: 0, w: 1 },
    course: new Vector3(),
  }
  const aim = new Vector3(1, 0.1, -0.2).normalize()
  const out = []
  const gun = new Gun(spec, 1)
  for (let i = 0; i < 400 && out.length < 40; i++) gun.update(1 / 30, craft, true, out, undefined, [aim.x, aim.y, aim.z])
  assert.ok(out.length >= 40)
  for (const r of out) {
    const d = new Vector3(r.vx, r.vy, r.vz).normalize()
    assert.ok(d.angleTo(aim) <= spec.spread + 1e-6, 'inside the spread cone')
  }
})
