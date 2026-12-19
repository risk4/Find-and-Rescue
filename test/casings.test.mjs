import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Quaternion, Vector3 } from 'three'
import { boatSpecs, helicopterSpecs } from '../src/simulation/models.ts'
import { Gun, stepCasings } from '../src/simulation/guns.ts'
import { Helicopter } from '../src/simulation/helicopter.ts'
import { Vessel } from '../src/simulation/vessel.ts'
import { Casings } from '../src/render/casings.ts'

function craftAt(
  position = new Vector3(),
  quaternion = new Quaternion(),
  course = new Vector3(),
  velocity,
) {
  return {
    attitude: quaternion,
    course,
    velocity,
    local(out, x, y, z) {
      return out.set(x, y, z).applyQuaternion(quaternion).add(position)
    },
  }
}

test('Every fired round ejects a readable brass casing from the gun port', () => {
  const spec = boatSpecs.rbs3.gun
  const gun = new Gun(spec, 17)
  const position = new Vector3(5, 2, -8)
  const craft = craftAt(position, new Quaternion(), new Vector3(12, 0, -3))
  const tracers = []
  const casings = []
  assert.equal(gun.update(1 / 60, craft, true, tracers, casings), 1)
  assert.equal(tracers.length, 1)
  assert.equal(casings.length, 1)
  const casing = casings[0]
  const port = new Vector3(...spec.casing.port).add(position)
  assert.ok(Math.abs(casing.x - port.x) < 1e-6)
  assert.ok(Math.abs(casing.y - port.y) < 1e-6)
  assert.ok(Math.abs(casing.z - port.z) < 1e-6)
  assert.ok(casing.vx > 12, 'casing inherits the craft momentum')
  assert.ok(casing.vx > 15, 'casing also leaves sideways from the ejection port')
  assert.equal(casing.length, spec.casing.length)
  assert.equal(casing.radius, spec.casing.radius)
  assert.equal(tracers[0].damage, 2, '.50 rounds score two damage')

  const noCasings = []
  assert.equal(gun.update(1, craft, false, tracers, noCasings), 0)
  assert.equal(noCasings.length, 0)
})

test('Casing ejection inherits a helicopter’s complete climb velocity', () => {
  const spec = helicopterSpecs.mh60r.gun
  const shoot = (velocity) => {
    const gun = new Gun(spec, 31)
    const casings = []
    const craft = craftAt(
      new Vector3(),
      new Quaternion(),
      new Vector3(),
      velocity,
    )
    gun.update(1 / 60, craft, true, [], casings)
    return casings[0]
  }
  const level = shoot(new Vector3())
  const climbing = shoot(new Vector3(0, 4, 0))
  assert.ok(climbing)
  assert.ok(Math.abs(climbing.vy - level.vy - 4) < 1e-6)
})

test('Casing ejection inherits wave-carrier vertical motion', () => {
  let lift = 0
  const sea = { height: () => 0, surge: 0, rogue: { height: () => lift } }
  const heli = new Helicopter()
  heli.deploy(0, 0, 0, 0, sea, 18)
  for (let i = 1; i <= 90; i++) {
    lift = i * 0.1
    heli.step(1 / 60, sea, { thrust: 0, turn: 0 })
  }
  assert.ok(heli.carrierVelocity > 5.5, `carrier velocity ${heli.carrierVelocity}`)
  assert.ok(heli.velocity.y > heli.carrierVelocity - 1)

  const gun = new Gun(helicopterSpecs.mh60r.gun, 37)
  const casings = []
  gun.update(1 / 60, heli, true, [], casings)
  assert.ok(casings[0])
  assert.ok(
    casings[0].vy > helicopterSpecs.mh60r.gun.casing.velocity[1] + heli.carrierVelocity - 1,
    `casing vertical velocity ${casings[0].vy}`,
  )

  lift = 0
  const boat = new Vessel()
  boat.relocate(0, 0, 0, 0, sea)
  for (let i = 1; i <= 90; i++) {
    lift = i * 0.1
    boat.step(1 / 60, sea, { thrust: 0, turn: 0 })
  }
  assert.ok(boat.carrierVelocity > 5.5, `carrier velocity ${boat.carrierVelocity}`)
  assert.ok(
    Math.abs(boat.velocity.y - boat.heaveVelocity - boat.carrierVelocity) < 1e-6,
    'boat world velocity includes both carrier and hull heave',
  )
})

test('Spent casings tumble under gravity and vanish at the sea or lifetime limit', () => {
  const sea = { height: () => 0 }
  const casings = [
    {
      x: 0,
      y: 4,
      z: 0,
      vx: 1,
      vy: 0,
      vz: 0,
      age: 0,
      life: 10,
      length: 0.2,
      radius: 0.04,
      spinX: 1,
      spinY: 2,
      spinZ: 3,
      phaseX: 0,
      phaseY: 0,
      phaseZ: 0,
    },
  ]
  stepCasings(casings, 0, sea)
  assert.equal(casings[0].age, 0)
  stepCasings(casings, 1 / 60, sea)
  assert.ok(casings[0].vy < 0)
  assert.ok(casings[0].x > 0)
  for (let i = 0; i < 60; i++) stepCasings(casings, 1 / 60, sea)
  assert.equal(casings.length, 0)

  const expiring = [
    {
      x: 0,
      y: 20,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 0.1,
      length: 0.2,
      radius: 0.04,
      spinX: 1,
      spinY: 2,
      spinZ: 3,
      phaseX: 0,
      phaseY: 0,
      phaseZ: 0,
    },
  ]
  stepCasings(expiring, 0.2, { height: () => -1000 })
  assert.equal(expiring.length, 0)
})

test('Casing renderer uses one instanced mesh and supports an explicit reset', () => {
  const view = new Casings()
  assert.equal(view.group.children.length, 1)
  const mesh = view.group.children[0]
  assert.equal(mesh.count, 0)
  const make = (x) => ({
    x,
    y: 2,
    z: 3,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    life: 2,
    length: 0.2,
    radius: 0.04,
    spinX: 1,
    spinY: 2,
    spinZ: 3,
    phaseX: 0,
    phaseY: 0,
    phaseZ: 0,
  })
  view.update([make(1), make(2)])
  assert.equal(mesh.count, 2)
  assert.ok(mesh.instanceMatrix.array.some((value) => value !== 0))
  view.clear()
  assert.equal(mesh.count, 0)
})

test('Craft and model swaps preserve world-space tracers and visible casings', () => {
  const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  const reset = source.match(/function resetGuns\(\) \{[\s\S]*?\n  \}/)
  assert.ok(reset, 'the weapon reset helper is present')
  assert.match(reset[0], /new Gun\(active\.spec\.gun\)/)
  assert.doesNotMatch(source, /tracers\.length\s*=\s*0/)
  assert.doesNotMatch(source, /casings\.length\s*=\s*0/)
  assert.doesNotMatch(source, /effects\.clear\(\)/)
  assert.doesNotMatch(source, /spentCasings\.clear\(\)/)
})

test('Every armed gun defines a visible casing and the HUD explains it in Indonesian', () => {
  for (const spec of [
    boatSpecs.rbs3.gun,
    helicopterSpecs.mh60r.gun,
    helicopterSpecs.apache.gun,
    helicopterSpecs.k52.gun,
  ]) {
    assert.equal(spec.casing.port.length, 3)
    assert.equal(spec.casing.velocity.length, 3)
    assert.ok(spec.casing.port.every(Number.isFinite))
    assert.ok(spec.casing.velocity.every(Number.isFinite))
    assert.ok(spec.casing.length > 0.1 && spec.casing.radius > 0.02)
  }
  const full = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const cut = full.indexOf('<!--\nThe MIT License')
  const html = cut === -1 ? full : full.slice(0, cut)
  assert.ok(html.includes('selongsong'))
  assert.ok(html.includes('hiu'))
})
