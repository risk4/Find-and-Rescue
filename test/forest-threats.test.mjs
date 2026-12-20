import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chase } from '../src/simulation/camera.ts'
import {
  ForestThreats,
  forestBounds,
  forestMissionSeconds,
  forestThreatKinds,
  forestThreatSpecs,
  maxForestThreats,
  waveComposition,
} from '../src/simulation/forest-threats.ts'
import { stepTracers } from '../src/simulation/guns.ts'
import { LandVehicle } from '../src/simulation/land-vehicle.ts'
import { groundHeight } from '../src/simulation/terrain.ts'
import { pickTarget } from '../src/rescue/autofire.ts'

function advance(threats, seconds, player = { x: 0, z: 0 }) {
  const events = []
  const step = 1 / 30
  for (let t = 0; t < seconds; t += step) events.push(...threats.update(step, player))
  return events
}

test('Forest threat catalog covers wolves, bears, tigers, zombies and a mythic giant', () => {
  assert.deepEqual([...forestThreatKinds].sort(), ['bear', 'giant', 'tiger', 'wolf', 'zombie'])
  for (const kind of forestThreatKinds) {
    const spec = forestThreatSpecs[kind]
    assert.equal(spec.id, kind)
    assert.ok(spec.health > 0 && spec.speed > 0 && spec.damage > 0)
    assert.ok(spec.attackRange > 0 && spec.radius > 0 && spec.height > 0)
    assert.ok(spec.pack >= 1)
  }
  assert.ok(forestThreatSpecs.giant.health > forestThreatSpecs.bear.health)
  assert.ok(forestThreatSpecs.tiger.speed > forestThreatSpecs.zombie.speed)
  assert.equal(waveComposition(1).length, 4)
  assert.ok(waveComposition(4).includes('giant'))
  assert.deepEqual(waveComposition(7), waveComposition(1), 'waves cycle')
  assert.equal(forestMissionSeconds, 120)
  assert.ok(maxForestThreats >= 12 && forestBounds.x > 0 && forestBounds.z > 0)
})

test('First forest wave spawns a deterministic pack a safe distance from the player', () => {
  const a = new ForestThreats(0x1234)
  const b = new ForestThreats(0x1234)
  assert.equal(a.count, 0)
  const eventsA = advance(a, 3)
  const eventsB = advance(b, 3)
  const waveA = eventsA.filter((event) => event.type === 'wave')
  const waveB = eventsB.filter((event) => event.type === 'wave')
  assert.equal(waveA.length, 1)
  assert.deepEqual(waveA, waveB)
  assert.equal(a.wave, 1)
  assert.equal(a.count, 4)
  assert.deepEqual(a.list.map((threat) => threat.kind), ['wolf', 'wolf', 'wolf', 'bear'])
  assert.deepEqual(
    a.list.map((threat) => [threat.id, threat.kind, threat.x, threat.z]),
    b.list.map((threat) => [threat.id, threat.kind, threat.x, threat.z]),
  )
  for (const threat of a.list) {
    assert.ok(Math.hypot(threat.x, threat.z) > 32)
    assert.ok(Math.abs(threat.x) <= forestBounds.x && Math.abs(threat.z) <= forestBounds.z)
    assert.equal(threat.y, groundHeight(threat.x, threat.z))
    assert.equal(threat.health, forestThreatSpecs[threat.kind].health)
  }
  assert.equal(a.targets().length, 4)
  for (const target of a.targets()) {
    const spec = forestThreatSpecs[target.kind]
    const source = a.list.find((threat) => threat.id === target.id)
    assert.ok(source)
    assert.equal(target.y, source.y + spec.height * 0.55)
    assert.equal(target.radius, spec.radius)
  }
})

test('Forest threats chase, attack on a cooldown and report scaled damage', () => {
  const threats = new ForestThreats(7, 1.5)
  advance(threats, 3)
  const wolf = threats.list.find((threat) => threat.kind === 'wolf')
  assert.ok(wolf)
  wolf.x = 1.4
  wolf.z = 0
  wolf.cooldown = 0
  const first = threats.update(0.1, { x: 0, z: 0 }).filter((event) => event.type === 'attack')
  assert.equal(first.length, 1)
  assert.equal(first[0].id, wolf.id)
  assert.equal(first[0].kind, 'wolf')
  assert.ok(Math.abs(first[0].damage - forestThreatSpecs.wolf.damage * 1.5) < 1e-9)
  assert.equal(wolf.state, 'attack')
  assert.equal(wolf.speed, 0)

  const cooling = threats.update(0.2, { x: 0, z: 0 }).filter((event) => event.type === 'attack')
  assert.equal(cooling.length, 0)
  const later = threats.update(forestThreatSpecs.wolf.attackInterval, { x: 0, z: 0 })
  assert.equal(later.filter((event) => event.type === 'attack').length, 1)

  const walker = threats.list.find((threat) => threat.id !== wolf.id)
  assert.ok(walker)
  const before = Math.hypot(walker.x, walker.z)
  advance(threats, 1)
  assert.ok(Math.hypot(walker.x, walker.z) < before, 'chasing threats close in on the player')

  // A fresh mission can adopt a different difficulty damage scale.
  threats.reset(0.5)
  assert.equal(threats.count, 0)
  assert.equal(threats.kills, 0)
  advance(threats, 3)
  const scaled = threats.list.find((threat) => threat.kind === 'wolf')
  assert.ok(scaled)
  scaled.x = 0.8
  scaled.z = 0
  scaled.cooldown = 0
  const scaledHit = threats.update(0.1, { x: 0, z: 0 }).find((event) => event.type === 'attack')
  assert.ok(scaledHit)
  assert.ok(Math.abs(scaledHit.damage - forestThreatSpecs.wolf.damage * 0.5) < 1e-9)
})

test('Forest hits reduce health, kill removes the threat and waves respect the population cap', () => {
  const threats = new ForestThreats(99)
  advance(threats, 3)
  const target = threats.list[0]
  const max = target.maxHealth
  const wounded = threats.hit(target.id, 10)
  assert.equal(wounded?.type, 'hit')
  assert.equal(target.health, max - 10)
  const killed = threats.hit(target.id, 999)
  assert.equal(killed?.type, 'killed')
  assert.equal(killed?.kind, target.kind)
  assert.equal(threats.kills, 1)
  assert.ok(!threats.list.some((threat) => threat.id === target.id))
  assert.equal(threats.hit(target.id, 5), null)

  // Spawn wave after wave without letting the player clear anything.
  for (let i = 0; i < 180 && threats.wave < 6; i++) threats.update(0.5, { x: 0, z: 0 })
  assert.ok(threats.wave >= 4)
  assert.ok(threats.count <= maxForestThreats)
  assert.ok(threats.list.some((threat) => threat.kind === 'giant' || threat.kind === 'tiger'))
})

test('Auto-fire and tracers acknowledge forest threat kinds', () => {
  const threats = new ForestThreats(31)
  advance(threats, 3)
  const wolf = threats.list.find((threat) => threat.kind === 'wolf')
  assert.ok(wolf)
  // Put a single wolf straight ahead of the mount.
  for (const threat of threats.list) {
    if (threat !== wolf) {
      threat.x = 200
      threat.z = 200
    }
  }
  wolf.x = 0
  wolf.z = -35
  wolf.y = groundHeight(0, -35)
  wolf.state = 'chase'
  wolf.speed = 0
  wolf.vx = 0
  wolf.vz = 0
  const targets = threats.targets()
  const mount = {
    x: 0,
    y: groundHeight(0, 0) + 2.5,
    z: 0,
    heading: 0,
    speed: 900,
    range: 800,
  }
  const aim = pickTarget(mount, threats.list, targets)
  assert.ok(aim.fire)
  assert.equal(aim.fire.kind, 'wolf')
  assert.equal(aim.fire.id, wolf.id)
  assert.ok(Math.abs(Math.hypot(...aim.fire.dir) - 1) < 1e-9)

  const body = targets.find((target) => target.id === wolf.id)
  assert.ok(body)
  const tracers = [
    {
      x: body.x,
      y: body.y,
      z: body.z + 20,
      vx: 0,
      vy: 0,
      vz: -900,
      age: 0,
      life: 1,
      width: 0.1,
      damage: 9999,
    },
  ]
  let hit = null
  stepTracers(tracers, 0.03, { height: groundHeight }, undefined, {
    list: targets,
    hit(target, _x, _y, _z, _vx, _vy, _vz, _width, damage) {
      hit = { target, damage, event: threats.hit(target.id, damage) }
    },
  })
  assert.ok(hit)
  assert.equal(hit.target.kind, 'wolf')
  assert.equal(hit.event?.type, 'killed')
  assert.ok(!threats.list.some((threat) => threat.id === wolf.id))
  assert.equal(tracers.length, 0)
})

test('Forest chase camera tracks elevated terrain instead of clipping below it', () => {
  const camera = new Chase()
  camera.resize(16 / 9)
  const vehicle = new LandVehicle('f150')
  vehicle.position.set(60, 0, -120)
  vehicle.position.y = groundHeight(vehicle.position.x, vehicle.position.z)
  vehicle.heading = 0.35
  assert.ok(vehicle.position.y > 0.5, 'test point should be on elevated ground')
  const ground = { height: groundHeight }
  for (let i = 0; i < 120; i++) camera.update(vehicle, ground, 1 / 60)
  const { x, y, z } = camera.camera.position
  assert.ok(y > groundHeight(x, z) + 0.95)
  assert.ok(Math.abs(y - vehicle.position.y - 2.5) < 2.5)
})
