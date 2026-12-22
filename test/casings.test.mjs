import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Euler, Quaternion, Vector3 } from 'three'
import { boatSpecs, helicopterSpecs } from '../src/simulation/models.ts'
import { Gun, stepCasings } from '../src/simulation/guns.ts'
import { groundHeight, terrainHeight, trailDeckHeight } from '../src/simulation/terrain.ts'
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

test('Spent casings bounce, roll and come to rest on solid ground instead of vanishing on contact', () => {
  const road = { height: () => 0, grip: () => 0.86, drag: () => 0.032 }
  const casings = [
    {
      x: 0,
      y: 1.2,
      z: 0,
      vx: 3,
      vy: 0,
      vz: 0,
      age: 0,
      life: 30,
      length: 0.22,
      radius: 0.044,
      spinX: 4,
      spinY: -2,
      spinZ: 5,
      phaseX: 0.3,
      phaseY: 1.1,
      phaseZ: 0.2,
    },
  ]
  let touchedX = null
  for (let i = 0; i < 300; i++) {
    stepCasings(casings, 1 / 60, road)
    assert.equal(casings.length, 1, 'the casing stays in the world after landing')
    const casing = casings[0]
    if (touchedX === null && casing.y <= casing.radius + 1e-6) touchedX = casing.x
  }
  assert.ok(touchedX !== null, 'the casing reaches the ground')
  const casing = casings[0]
  assert.equal(casing.resting, true)
  assert.ok(casing.bounces >= 1)
  assert.ok(casing.x > touchedX + 0.05, 'it rolls along the road after first contact')
  assert.ok(Math.abs(casing.y - casing.radius) < 1e-9, 'rests on top of the surface')
  assert.equal(casing.vx, 0)
  assert.equal(casing.vy, 0)
  assert.equal(casing.vz, 0)
  assert.equal(casing.spinX, 0)
  assert.equal(casing.spinY, 0)
  assert.equal(casing.spinZ, 0)
  assert.ok(Math.abs(casing.y - (road.height(casing.x, casing.z) + casing.radius)) < 1e-9)

  const restX = casing.x
  const restZ = casing.z
  for (let i = 0; i < 60; i++) stepCasings(casings, 1 / 60, road)
  assert.equal(casings.length, 1)
  assert.equal(casings[0].x, restX)
  assert.equal(casings[0].z, restZ)

  // A settled cartridge lies on its side: the cylinder's local Y axis is horizontal.
  const axis = new Vector3(0, 1, 0).applyEuler(new Euler(casing.phaseX, casing.phaseY, casing.phaseZ))
  assert.ok(Math.abs(axis.y) < 1e-6, `resting axis ${axis.toArray()}`)
})

test('Bounce height depends on the surface and road drag lets brass roll farther than grass', () => {
  const surfaces = {
    road: { height: () => 0, grip: () => 0.86, drag: () => 0.032 },
    grass: { height: () => 0, grip: () => 0.52, drag: () => 0.13 },
  }
  const make = (over) => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    life: 30,
    length: 0.2,
    radius: 0.04,
    spinX: 2,
    spinY: 1,
    spinZ: 3,
    phaseX: 0.4,
    phaseY: 0.9,
    phaseZ: 0.1,
    ...over,
  })
  const settle = (surface, casing, seconds) => {
    const casings = [casing]
    let hit = false
    let peakAfterHit = 0
    for (let i = 0; i < seconds * 60 && casings.length; i++) {
      stepCasings(casings, 1 / 60, surface)
      if (!casings.length) break
      const c = casings[0]
      if ((c.bounces ?? 0) > 0) hit = true
      if (hit) peakAfterHit = Math.max(peakAfterHit, c.y - c.radius)
    }
    return { casing: casings[0], peakAfterHit }
  }

  const roadDrop = settle(surfaces.road, make({ y: 3 }), 6)
  const grassDrop = settle(surfaces.grass, make({ y: 3 }), 6)
  assert.ok(roadDrop.casing.resting && grassDrop.casing.resting)
  assert.ok(roadDrop.casing.bounces >= 2, `road bounce count ${roadDrop.casing.bounces}`)
  assert.ok(roadDrop.peakAfterHit > 0.1 && roadDrop.peakAfterHit < 1, `first rebound ${roadDrop.peakAfterHit} m`)
  assert.ok(
    roadDrop.peakAfterHit > grassDrop.peakAfterHit,
    `firmer road rebounds higher (${roadDrop.peakAfterHit} vs ${grassDrop.peakAfterHit})`,
  )

  const roadRoll = settle(surfaces.road, make({ y: 0.15, vx: 4 }), 6)
  const grassRoll = settle(surfaces.grass, make({ y: 0.15, vx: 4 }), 6)
  assert.ok(roadRoll.casing.resting && grassRoll.casing.resting)
  assert.ok(roadRoll.casing.x > grassRoll.casing.x * 1.15, `road ${roadRoll.casing.x} m vs grass ${grassRoll.casing.x} m`)
})

test('Casings settle on the raised road deck or on the forest floor beneath it', () => {
  const forest = {
    height: groundHeight,
    grip: () => 0.86,
    drag: () => 0.032,
  }
  assert.ok(
    Math.abs(groundHeight(0, 10) - terrainHeight(0, 10) - trailDeckHeight) < 1e-9,
    'the road at x=0 sits on the deck above the terrain',
  )
  for (const [x, z, onDeck] of [
    [0, 10, true],
    [6.2, 10, false],
  ]) {
    const casings = [
      {
        x,
        y: groundHeight(x, z) + 0.8,
        z,
        vx: 0.6,
        vy: 0,
        vz: 0.2,
        age: 0,
        life: 30,
        length: 0.2,
        radius: 0.04,
        spinX: 3,
        spinY: 1,
        spinZ: 4,
        phaseX: 0.2,
        phaseY: 0.5,
        phaseZ: 0.3,
      },
    ]
    for (let i = 0; i < 600 && casings.length; i++) stepCasings(casings, 1 / 60, forest)
    const casing = casings[0]
    assert.ok(casing && casing.resting, `casing settles at x=${x}`)
    assert.ok(Math.abs(casing.y - casing.radius - groundHeight(casing.x, casing.z)) < 1e-9)
    if (onDeck) {
      assert.ok(Math.abs(casing.x) < 4.75, 'still on the deck')
      assert.ok(casing.y - casing.radius - terrainHeight(casing.x, casing.z) > trailDeckHeight * 0.9)
    } else {
      assert.ok(Math.abs(casing.x) > 5.2, 'still on the grass beside the road')
      assert.ok(Math.abs(groundHeight(casing.x, casing.z) - terrainHeight(casing.x, casing.z)) < 1e-9)
    }
  }
})

test('Ground casings keep resting until their lifetime expires, while water swallows them on contact', () => {
  const road = { height: () => 0, grip: () => 0.86, drag: () => 0.032 }
  const landed = [
    {
      x: 0,
      y: 0.5,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 1.2,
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
  for (let i = 0; i < 50; i++) stepCasings(landed, 1 / 60, road)
  assert.equal(landed.length, 1, 'still resting after its last bounce')
  assert.equal(landed[0].resting, true)
  for (let i = 0; i < 30; i++) stepCasings(landed, 1 / 60, road)
  assert.equal(landed.length, 0, 'fades once its lifetime ends')

  const wet = [
    {
      x: 0,
      y: 0.3,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 30,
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
  stepCasings(wet, 1 / 60, { height: () => 0 })
  assert.equal(wet.length, 1, 'not yet touching the sea')
  for (let i = 0; i < 30 && wet.length; i++) stepCasings(wet, 1 / 60, { height: () => 0 })
  assert.equal(wet.length, 0, 'sea contact still removes the case')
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
