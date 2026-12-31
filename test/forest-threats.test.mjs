import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { Chase } from '../src/simulation/camera.ts'
import {
  ForestThreats,
  forestAirSupportCost,
  forestBlastFalloff,
  forestBounds,
  forestMissionSeconds,
  forestRepairCost,
  forestRepairFuelCost,
  forestRepairIntegrityCost,
  forestThreatCap,
  forestThreatKinds,
  forestThreatPoints,
  forestThreatSpecs,
  forestTowBlastCenter,
  forestTowBlastEdge,
  forestTowBlastRadius,
  forestWaveInterval,
  maxForestThreats,
  waveComposition,
} from '../src/simulation/forest-threats.ts'
import { Gun, stepTracers } from '../src/simulation/guns.ts'
import { AnimationClip, Vector3, VectorKeyframeTrack } from 'three'
import { LandVehicle } from '../src/simulation/land-vehicle.ts'
import { makeForestThreatView, paintAlertBadge, removeRootMotion } from '../src/render/forest-threats.ts'
import { groundHeight, trailCenterX } from '../src/simulation/terrain.ts'
import { pickTarget } from '../src/rescue/autofire.ts'

function advance(threats, seconds, player = { x: 0, z: 0 }) {
  const events = []
  const step = 1 / 30
  for (let t = 0; t < seconds; t += step) events.push(...threats.update(step, player))
  return events
}

test('Forest threat catalog covers beasts, undead, a brute monster and a grim reaper', () => {
  assert.deepEqual([...forestThreatKinds].sort(), ['bear', 'giant', 'monster', 'reaper', 'tiger', 'wolf', 'zombie'])
  for (const kind of forestThreatKinds) {
    const spec = forestThreatSpecs[kind]
    assert.equal(spec.id, kind)
    assert.ok(spec.health > 0 && spec.speed > 0 && spec.damage > 0)
    assert.ok(spec.attackRange > 0 && spec.radius > 0 && spec.height > 0)
    assert.ok(spec.pack >= 1)
    assert.ok(spec.label.length > 0)
  }
  assert.ok(forestThreatSpecs.giant.health > forestThreatSpecs.bear.health)
  assert.ok(forestThreatSpecs.monster.health > forestThreatSpecs.bear.health)
  assert.ok(forestThreatSpecs.monster.health < forestThreatSpecs.giant.health)
  assert.ok(forestThreatSpecs.reaper.speed > forestThreatSpecs.bear.speed)
  assert.ok(forestThreatSpecs.reaper.damage > forestThreatSpecs.bear.damage)
  assert.ok(forestThreatSpecs.tiger.speed > forestThreatSpecs.zombie.speed)
  const openingSizes = [1, 2, 3, 4, 5, 6].map((wave) => waveComposition(wave).length)
  assert.deepEqual(openingSizes, [4, 5, 6, 7, 8, 9])
  assert.ok(waveComposition(4).includes('giant'))
  assert.ok(waveComposition(4).includes('monster'), 'the brute monster debuts alongside the giant')
  assert.ok(waveComposition(4).includes('reaper'), 'the reaper joins the fourth wave')
  let previousSize = 0
  const seen = new Set()
  for (let wave = 1; wave <= 20; wave++) {
    const composition = waveComposition(wave)
    for (const kind of composition) seen.add(kind)
    assert.ok(composition.length > previousSize, `wave ${wave} should bring more threats than the previous wave`)
    previousSize = composition.length
  }
  for (const kind of forestThreatKinds) {
    assert.ok(seen.has(kind), `${kind} appears during the opening waves`)
  }
  assert.equal(waveComposition(15).length, 18)
  assert.equal(waveComposition(20).length, 23, 'the final wave of the mission is the largest')
  assert.ok(waveComposition(20).length > waveComposition(15).length, 'late waves keep growing all mission long')
  assert.equal(waveComposition(30).length, 24, 'overtime waves stay within the per-wave cap')
  assert.ok(waveComposition(12).some((kind) => kind === 'monster' || kind === 'reaper'))
  assert.equal(forestMissionSeconds, 300)
  assert.ok(maxForestThreats >= 32 && forestBounds.x > 0 && forestBounds.z > 0)
})

test('Forest threat cap and wave cadence escalate with survival time', () => {
  assert.equal(forestThreatCap(0), 8)
  assert.ok(forestThreatCap(150) > forestThreatCap(0))
  assert.equal(forestThreatCap(forestMissionSeconds), maxForestThreats)
  let previousCap = 0
  for (let t = 0; t <= forestMissionSeconds; t += 10) {
    const cap = forestThreatCap(t)
    assert.ok(cap >= previousCap, `threat cap never drops at ${t}s`)
    previousCap = cap
  }
  assert.equal(forestWaveInterval(0), 24)
  assert.ok(forestWaveInterval(150) < forestWaveInterval(0))
  assert.equal(forestWaveInterval(forestMissionSeconds), 8)
  let previousInterval = Infinity
  for (let t = 0; t <= forestMissionSeconds; t += 10) {
    const interval = forestWaveInterval(t)
    assert.ok(interval <= previousInterval, `waves arrive at least as fast at ${t}s`)
    previousInterval = interval
  }

  const threats = new ForestThreats(0x51f0)
  let openingCount = 0
  for (let i = 0; i < 600; i++) {
    for (const event of threats.update(0.5, { x: 0, z: 0 })) {
      if (event.type === 'wave' && event.wave === 1) openingCount = event.count
    }
  }
  assert.equal(openingCount, 4)
  assert.ok(threats.count > openingCount * 4, 'late mission sustains far more active threats')
  assert.equal(threats.count, maxForestThreats)
})

test('A full forest mission sends strictly larger waves as time goes on', () => {
  const threats = new ForestThreats(0x51f0)
  const spawnedByWave = []
  const step = 0.5
  for (let t = 0; t < forestMissionSeconds; t += step) {
    // Waves stop once the A-10 finale begins in the last five seconds.
    const events = threats.update(step, { x: 0, z: 0 }, t < forestMissionSeconds - 5)
    for (const event of events) {
      if (event.type !== 'wave') continue
      spawnedByWave.push(event.count)
      // Clear each wave so the next one arrives at its full composition.
      for (const threat of [...threats.list]) threats.hit(threat.id, 1e9)
    }
  }
  assert.ok(spawnedByWave.length >= 18, `mission runs ${spawnedByWave.length} waves`)
  assert.equal(spawnedByWave[0], 4)
  for (let i = 1; i < spawnedByWave.length; i++) {
    assert.ok(
      spawnedByWave[i] > spawnedByWave[i - 1],
      `wave ${i + 1} brings ${spawnedByWave[i]} threats, more than wave ${i}'s ${spawnedByWave[i - 1]}`,
    )
  }
  assert.ok(spawnedByWave.at(-1) >= 20, 'the last wave before the A-10 finale is much larger than the opener')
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

test('Turrets on armed forest vehicles slew onto a rear threat before firing from the rotated muzzle', () => {
  const dt = 1 / 60
  const ground = { height: groundHeight, grip: () => 0.8, drag: () => 0.04 }
  for (const model of ['humvee', 'lynx-kf41', 'm2-bradley']) {
    const vehicle = new LandVehicle(model)
    vehicle.place(0, 0, 0)
    vehicle.step(dt, { thrust: 0, turn: 0 }, ground)
    const gun = vehicle.gun
    const turret = vehicle.turret
    assert.ok(gun && turret)
    // One wolf directly behind the stationary vehicle (world +Z; the hull faces -Z).
    const threatY = groundHeight(0, 32)
    const wolf = {
      kind: 'wolf',
      id: 901,
      state: 'chase',
      x: 0,
      y: threatY,
      z: 32,
      heading: Math.PI,
      speed: 0,
      vx: 0,
      vz: 0,
    }
    const parts = [
      {
        kind: 'wolf',
        id: 901,
        x: 0,
        y: threatY + forestThreatSpecs.wolf.height * 0.55,
        z: 32,
        radius: forestThreatSpecs.wolf.radius,
      },
    ]
    const carrier = {
      attitude: vehicle.attitude,
      velocity: vehicle.velocity,
      local: (out, x, y, z) => vehicle.turretLocal(out, x, y, z),
    }
    const weapon = new Gun(gun)
    const muzzle = new Vector3()
    const tracers = []
    let firingTick = -1
    for (let tick = 0; tick < 480 && firingTick < 0; tick++) {
      vehicle.turretLocal(muzzle, ...gun.muzzle)
      const pick = pickTarget(
        {
          x: muzzle.x,
          y: muzzle.y,
          z: muzzle.z,
          heading: vehicle.heading,
          speed: gun.speed,
          range: gun.range,
          arc: turret.arc,
        },
        [wolf],
        parts,
      )
      assert.ok(pick.fire, `${model} can solve a threat directly behind the hull`)
      const error = vehicle.traverseTurret(pick.fire.dir, dt)
      const firing = Math.abs(error) <= 0.035
      if (firing) firingTick = tick
      else assert.equal(weapon.update(dt, carrier, false, tracers, undefined, pick.fire.dir), 0)
      if (firing) weapon.update(dt, carrier, true, tracers, undefined, pick.fire.dir)
    }
    assert.ok(firingTick > 20, `${model} holds fire while the turret slews`)
    assert.ok(firingTick < 240, `${model} swings onto the rear target promptly`)
    assert.ok(Math.abs(Math.abs(vehicle.turretYaw) - Math.PI) < 0.036, `${model} turret reaches the rear`)
    assert.ok(tracers.length > 0, `${model} opens fire once aligned`)
    const first = tracers[0]
    assert.ok(first.vz > gun.speed * 0.75, `${model} round heads toward the rear target`)
    const expected = vehicle.turretLocal(new Vector3(), ...gun.muzzle)
    assert.ok(Math.hypot(first.x - expected.x, first.z - expected.z) < 0.02, `${model} round leaves the rotated muzzle`)
    assert.ok(expected.z > 0.5, `${model} rotated muzzle now sits behind the hull`)
  }
})

test('Forest chase camera tracks elevated terrain instead of clipping below it', () => {
  const camera = new Chase()
  camera.resize(16 / 9)
  const vehicle = new LandVehicle('f150')
  vehicle.position.set(trailCenterX(-120) + 60, 0, -120)
  vehicle.position.y = groundHeight(vehicle.position.x, vehicle.position.z)
  vehicle.heading = 0.35
  assert.ok(vehicle.position.y > 0.5, 'test point should be on elevated ground')
  const ground = { height: groundHeight }
  for (let i = 0; i < 120; i++) camera.update(vehicle, ground, 1 / 60)
  const { x, y, z } = camera.camera.position
  assert.ok(y > groundHeight(x, z) + 0.95)
  assert.ok(Math.abs(y - vehicle.position.y - 2.5) < 2.5)
})

test('Forest threat view renders a red threat ring and floating alert marker', () => {
  const threats = new ForestThreats(0x22)
  advance(threats, 3)
  const view = makeForestThreatView()
  view.update(threats.list, 1.2, 1 / 60)
  // First 18 children are impact spheres; remaining children are threat root groups.
  const threatRoots = view.group.children.slice(18)
  assert.equal(threatRoots.length, threats.list.length)
  for (const root of threatRoots) {
    assert.ok(root.children.some((child) => child.type === 'Mesh' && child.geometry?.type === 'RingGeometry'))
    assert.ok(root.children.some((child) => child.type === 'Sprite'))
  }
})

test('Forest threat warning ring depletes as the creature loses health', () => {
  const arcs = []
  const gradient = { addColorStop() {} }
  const ctx = {
    clearRect() {},
    createRadialGradient() {
      return gradient
    },
    beginPath() {},
    arc(_x, _y, radius, start, end) {
      arcs.push({ radius, start, end })
    },
    fill() {},
    stroke() {},
    fillText() {},
  }
  const healthArcs = () => arcs.filter((arc) => arc.radius === 43)

  paintAlertBadge(ctx, 1)
  const full = healthArcs().at(-1)
  assert.ok(Math.abs(full.end - full.start - Math.PI * 2) < 1e-6)

  arcs.length = 0
  paintAlertBadge(ctx, 0.5)
  const half = healthArcs().at(-1)
  assert.ok(Math.abs(half.end - half.start - Math.PI) < 1e-6)
  assert.ok(half.end - half.start < full.end - full.start)

  arcs.length = 0
  paintAlertBadge(ctx, 0)
  assert.equal(healthArcs().length, 1, 'empty health leaves only the dim ring track')

  const view = readFileSync(new URL('../src/render/forest-threats.ts', import.meta.url), 'utf8')
  assert.match(view, /updateAlertBadge\(\s*entry\.alert,\s*threat\.maxHealth > 0 \? threat\.health \/ threat\.maxHealth : 0,/)
})

test('TOW blast falloff fades with distance and reaches zero at the edge of the radius', () => {
  assert.equal(forestTowBlastRadius, 9.5)
  assert.ok(forestTowBlastCenter > forestTowBlastEdge && forestTowBlastEdge > 0)
  assert.equal(forestBlastFalloff(-2), forestTowBlastCenter, 'inside the body takes full centre damage')
  assert.equal(forestBlastFalloff(0), forestTowBlastCenter)
  assert.equal(forestBlastFalloff(forestTowBlastRadius), 0)
  assert.equal(forestBlastFalloff(forestTowBlastRadius + 4), 0)
  let previous = forestBlastFalloff(0)
  for (let distance = 0.5; distance < forestTowBlastRadius; distance += 0.5) {
    const current = forestBlastFalloff(distance)
    assert.ok(current < previous && current > 0, `falloff keeps shrinking at ${distance} m`)
    previous = current
  }
  assert.equal(forestBlastFalloff(4, 0), 0, 'a zero radius blast affects nothing')
})

test('TOW blast reaches every other threat around the impact and spares the fringe', () => {
  const threats = new ForestThreats(5)
  // No waves: place a pack at known distances from the impact point (0, -40).
  const giant = threats.seedAmbient('giant', 0, -40, 0)
  const bear = threats.seedAmbient('bear', 3, -40, 0)
  const tiger = threats.seedAmbient('tiger', 6, -40, 0)
  const wolf = threats.seedAmbient('wolf', 12, -40, 0)
  const zombie = threats.seedAmbient('zombie', 40, -40, 0)

  // Direct hit on the giant: it keeps its own full-damage result and the blast
  // is resolved against the rest of the pack around it.
  const splash = threats.blast(0, -40, forestTowBlastRadius, 250, giant.id)
  assert.deepEqual(
    splash.map((event) => [event.id, event.type, event.kind]),
    [
      [bear.id, 'killed', 'bear'],
      [tiger.id, 'hit', 'tiger'],
    ],
  )
  const tigerDistance = 6 - forestThreatSpecs.tiger.radius
  const tigerDamage = 250 * forestBlastFalloff(tigerDistance)
  assert.ok(Math.abs((splash[1].damage ?? 0) - tigerDamage) < 1e-9, 'splash damage scales with distance')
  assert.equal(threats.kills, 1)
  assert.equal(threats.list.includes(bear), false, 'the bear at the centre of the pack is destroyed')
  assert.ok(Math.abs(tiger.health - (forestThreatSpecs.tiger.health - tigerDamage)) < 1e-9)
  assert.ok(tiger.health > 0, 'the tiger on the fringe is wounded but survives')
  assert.equal(giant.health, forestThreatSpecs.giant.health, 'the directly hit target is not counted twice')
  assert.equal(wolf.health, forestThreatSpecs.wolf.health, 'a wolf outside the radius is untouched')
  assert.equal(zombie.health, forestThreatSpecs.zombie.health, 'distant threats are untouched')

  // A ground strike (no direct hit) still blasts the locked threat if it is
  // close enough, alongside the rest of the pack.
  const groundBlast = threats.blast(0, -40, forestTowBlastRadius, 250, 0)
  assert.deepEqual(
    groundBlast.map((event) => [event.id, event.type]),
    [
      [giant.id, 'hit'],
      [tiger.id, 'killed'],
    ],
  )
  assert.ok(giant.health > 0 && giant.health < forestThreatSpecs.giant.health)
  assert.equal(threats.kills, 2)
})

test('Eliminating forest threats awards points that fund the A-10 call-in', () => {
  assert.equal(forestAirSupportCost, 100)
  assert.deepEqual(Object.keys(forestThreatPoints).sort(), [...forestThreatKinds].sort())
  for (const kind of forestThreatKinds) assert.ok(forestThreatPoints[kind] > 0)
  assert.ok(forestThreatPoints.giant > forestThreatPoints.monster)
  assert.ok(forestThreatPoints.monster > forestThreatPoints.reaper)
  assert.ok(forestThreatPoints.reaper > forestThreatPoints.bear)
  assert.ok(forestThreatPoints.bear > forestThreatPoints.tiger)
  assert.ok(forestThreatPoints.tiger > forestThreatPoints.zombie)
  assert.ok(forestThreatPoints.zombie > forestThreatPoints.wolf)

  const threats = new ForestThreats(0x51f0)
  const wolf = threats.seedAmbient('wolf', 0, 0, 0)
  const bear = threats.seedAmbient('bear', 0, 0, 0)
  const giant = threats.seedAmbient('giant', 0, 0, 0)
  assert.equal(threats.points, 0)
  assert.equal(threats.spendPoints(forestAirSupportCost), false, 'cannot call air support with no points')
  assert.equal(threats.spendPoints(0), false, 'a zero-cost call is rejected')

  const wolfKill = threats.hit(wolf.id, 1e9)
  assert.equal(wolfKill?.type, 'killed')
  assert.equal(wolfKill?.points, forestThreatPoints.wolf)
  assert.equal(threats.points, forestThreatPoints.wolf)
  assert.equal(threats.spendPoints(forestAirSupportCost), false, 'one wolf is not enough for air support')

  // Blast eliminations award the same per-kind points as direct gunfire.
  const splash = threats.blast(0, 0, forestTowBlastRadius, 1e9)
  assert.deepEqual(
    splash.map((event) => [event.kind, event.type, event.points]),
    [
      ['bear', 'killed', forestThreatPoints.bear],
      ['giant', 'killed', forestThreatPoints.giant],
    ],
  )
  const earned = forestThreatPoints.wolf + forestThreatPoints.bear + forestThreatPoints.giant
  assert.equal(threats.points, earned)
  assert.ok(earned >= forestAirSupportCost)
  assert.equal(threats.spendPoints(forestAirSupportCost), true)
  assert.equal(threats.points, earned - forestAirSupportCost)
  assert.equal(threats.spendPoints(forestAirSupportCost), false, 'the next call needs fresh points')
  threats.reset()
  assert.equal(threats.points, 0)
})

test('Forest repair costs points for missing integrity and fuel', () => {
  assert.ok(forestRepairIntegrityCost > 0 && forestRepairFuelCost > 0)
  assert.ok(
    forestRepairIntegrityCost + forestRepairFuelCost < forestAirSupportCost,
    'a full repair should stay cheaper than calling the A-10',
  )
  assert.equal(forestRepairCost(0, 1), 0, 'a pristine, full vehicle needs no repair')
  assert.equal(forestRepairCost(0, 0.999), 0, 'sub-percent fuel drain still reads 100% and stays free')
  assert.equal(forestRepairCost(0.004, 1), 0, 'sub-percent scratches still read 100% and stay free')
  assert.equal(forestRepairCost(0, 0.95), 1, 'missing fuel scales with the fuel cost')
  assert.equal(forestRepairCost(0.12, 0.97), 8, 'damage and missing fuel combine into one rounded-up cost')
  assert.equal(forestRepairCost(0.5, 0.5), 40)
  assert.equal(forestRepairCost(1, 0), forestRepairIntegrityCost + forestRepairFuelCost)
  assert.ok(forestRepairCost(0.4, 0.6) > forestRepairCost(0.2, 0.6), 'worse integrity costs more')
  assert.ok(forestRepairCost(0.2, 0.3) > forestRepairCost(0.2, 0.6), 'less fuel costs more')
  assert.equal(forestRepairCost(-1, 2), 0, 'out-of-range values are clamped')
  assert.equal(forestRepairCost(Number.NaN, Number.NaN), 0)
})

test('Zombie uses the rigged walking GLB and its walk clip loops in place', () => {
  const view = readFileSync(new URL('../src/render/forest-threats.ts', import.meta.url), 'utf8')
  assert.match(view, /url: 'models\/forest-threats\/zombie_walking\.glb'/)
  assert.match(view, /moveClip: 0/)
  assert.match(view, /loader\.register\(\(parser\) => new SpecGlossMaterialPlugin\(parser\)\)/)
  assert.match(view, /removeRootMotion\(clip\)/)
  assert.doesNotMatch(view, /reachZombieArms|shamble/)
  assert.ok(existsSync(new URL('../models/forest-threats/zombie_walking.glb', import.meta.url)))
  assert.ok(!existsSync(new URL('../models/forest-threats/zombie.glb', import.meta.url)))

  const times = new Float32Array([0, 0.5, 1])
  const hips = new VectorKeyframeTrack('ZombieHips_01.position', times, new Float32Array([
    -1.5, 82.3, 0,
    -1.5, 84.3, 40,
    -1.5, 82.3, 80,
  ]))
  const head = new VectorKeyframeTrack('ZombieHead_07.position', times, new Float32Array([0, 2, 0, 0, 2.5, 1, 0, 2, 2]))
  const clip = new AnimationClip('mixamo.com', 1, [hips, head])
  removeRootMotion(clip)
  const walked = clip.tracks[0].values
  assert.ok(Math.abs(walked[2]) < 1e-5 && Math.abs(walked[5]) < 1e-5 && Math.abs(walked[8]) < 1e-5)
  for (const [index, expected] of [[1, 82.3], [4, 84.3], [7, 82.3]]) {
    assert.ok(Math.abs(walked[index] - expected) < 1e-4, 'vertical bob is preserved')
  }
  assert.deepEqual([...clip.tracks[1].values], [0, 2, 0, 0, 2.5, 1, 0, 2, 2], 'other bones are untouched')
})

test('Monster and reaper threats load their new GLB models with isolated meshes and clips', () => {
  const view = readFileSync(new URL('../src/render/forest-threats.ts', import.meta.url), 'utf8')
  assert.match(view, /url: 'models\/forest-threats\/monster\.glb'/)
  assert.match(view, /url: 'models\/forest-threats\/grim_reaper_monster\.glb'/)
  // The monster file is a diorama; only the brute mesh is kept.
  assert.match(view, /meshes: \['Object_11'\]/)
  assert.match(view, /if \(asset\.meshes\)/)
  assert.match(view, /node\.removeFromParent\(\)/)
  // The reaper animates between its run cycle and scythe attack.
  assert.match(view, /moveClip: 'run'/)
  assert.match(view, /attackClip: 'attack'/)
  assert.match(view, /poseClip: 'run'/)
  // Procedural stand-ins exist while the GLBs load and for document-less tests.
  assert.match(view, /case 'monster':\s*return makeMonster\(\)/)
  assert.match(view, /case 'reaper':\s*return makeReaper\(\)/)
  assert.ok(existsSync(new URL('../models/forest-threats/monster.glb', import.meta.url)))
  assert.ok(existsSync(new URL('../models/forest-threats/grim_reaper_monster.glb', import.meta.url)))

  const threats = new ForestThreats(0x77)
  const monster = threats.seedAmbient('monster', 0, -40, 0)
  const reaper = threats.seedAmbient('reaper', 6, -40, 0)
  assert.equal(monster.health, forestThreatSpecs.monster.health)
  assert.equal(reaper.health, forestThreatSpecs.reaper.health)
  const view3d = makeForestThreatView()
  view3d.update(threats.list, 0.6, 1 / 60)
  const roots = view3d.group.children.slice(18)
  assert.equal(roots.length, 2, 'both new threats build renderable placeholders without a DOM')
  for (const root of roots) {
    assert.ok(root.children.some((child) => child.type === 'Mesh' && child.geometry?.type === 'RingGeometry'))
    assert.ok(root.children.some((child) => child.type === 'Sprite'))
  }
})
