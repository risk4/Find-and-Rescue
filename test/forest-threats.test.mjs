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
  forestArmorDamage,
  forestThreatCap,
  forestThreatKinds,
  forestThreatModeSpecs,
  forestThreatModes,
  forestThreatPoints,
  forestThreatSpecs,
  forestTowBlastCenter,
  forestTowBlastEdge,
  forestTowBlastRadius,
  forestTurretAimTolerance,
  forestWaveInterval,
  isForestThreatMode,
  maxForestThreats,
  maxVehicleThreats,
  waveComposition,
} from '../src/simulation/forest-threats.ts'
import { Gun, stepTracers } from '../src/simulation/guns.ts'
import { AnimationClip, Vector3, VectorKeyframeTrack } from 'three'
import {
  LandVehicle,
  landVehicleGunSpecs,
  landVehicleSecondaryGuns,
  landVehicleTowSpecs,
} from '../src/simulation/land-vehicle.ts'
import { makeForestThreatView, paintAlertBadge, removeRootMotion } from '../src/render/forest-threats.ts'
import { groundHeight, trailCenterX } from '../src/simulation/terrain.ts'
import { pickTarget, threatVelocity } from '../src/rescue/autofire.ts'
import { createA10StrikePlan } from '../src/simulation/a10-strike.ts'

function advance(threats, seconds, player = { x: 0, z: 0 }) {
  const events = []
  const step = 1 / 30
  for (let t = 0; t < seconds; t += step) events.push(...threats.update(step, player))
  return events
}

test('Forest threat catalog covers creatures, flying rhamphorhynchus and combat vehicles', () => {
  assert.deepEqual(
    [...forestThreatKinds].sort(),
    ['bear', 'giant', 'merkava', 'monster', 'reaper', 'rhamph', 't90', 'tiger', 'wolf', 'zombie'],
  )
  for (const kind of forestThreatKinds) {
    const spec = forestThreatSpecs[kind]
    assert.equal(spec.id, kind)
    assert.ok(spec.category === 'creature' || spec.category === 'vehicle')
    assert.ok(spec.health > 0 && spec.speed > 0 && spec.damage > 0)
    assert.ok(spec.attackRange > 0 && spec.radius > 0 && spec.height > 0)
    assert.ok(spec.pack >= 1)
    assert.ok(spec.label.length > 0)
    if (spec.category === 'vehicle') {
      assert.equal(spec.ranged, true)
      assert.ok(spec.attackRange > 40, `${kind} engages from tank range`)
      assert.ok(spec.shellSpeed > 0 && spec.blastRadius > 0)
      assert.ok(spec.armor, `${kind} carries an armour profile`)
      assert.equal(spec.armor.rifle, 0, `${kind} shrugs off rifle-calibre fire`)
      assert.equal(spec.armor['heavy-mg'], 0, `${kind} shrugs off heavy machine-gun fire`)
      assert.equal(spec.armor.ram, 0, `${kind} cannot be destroyed by ramming`)
      assert.equal(spec.armor.tow, 1)
      assert.ok(spec.armor.autocannon > 0 && spec.armor.autocannon < 1, `${kind} autocannon damage is reduced`)
    } else {
      assert.equal(spec.ranged, undefined)
      assert.equal(spec.armor, undefined, `${kind} is unarmoured and takes full weapon damage`)
    }
  }
  // The rhamphorhynchus is the flying creature; T-90 and Merkava are vehicles.
  assert.ok(forestThreatSpecs.rhamph.hover >= 4)
  assert.equal(forestThreatSpecs.rhamph.category, 'creature')
  assert.equal(forestThreatSpecs.t90.category, 'vehicle')
  assert.equal(forestThreatSpecs.merkava.category, 'vehicle')
  for (const kind of forestThreatKinds) {
    if (kind !== 'rhamph') assert.equal(forestThreatSpecs[kind].hover, undefined)
  }
  assert.ok(forestThreatSpecs.giant.health > forestThreatSpecs.bear.health)
  assert.ok(forestThreatSpecs.monster.health > forestThreatSpecs.bear.health)
  assert.ok(forestThreatSpecs.monster.health < forestThreatSpecs.giant.health)
  assert.ok(forestThreatSpecs.merkava.health > forestThreatSpecs.t90.health)
  assert.ok(forestThreatSpecs.t90.health > forestThreatSpecs.monster.health)
  assert.ok(forestThreatSpecs.reaper.speed > forestThreatSpecs.bear.speed)
  assert.ok(forestThreatSpecs.reaper.damage > forestThreatSpecs.bear.damage)
  assert.ok(forestThreatSpecs.tiger.speed > forestThreatSpecs.zombie.speed)
  assert.ok(forestThreatSpecs.rhamph.speed > forestThreatSpecs.tiger.speed, 'the flyer is the fastest creature')
  const openingSizes = [1, 2, 3, 4, 5, 6].map((wave) => waveComposition(wave).length)
  assert.deepEqual(openingSizes, [4, 5, 6, 7, 8, 9])
  assert.ok(waveComposition(2).includes('rhamph'), 'the flying rhamphorhynchus joins the second wave')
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
  for (const kind of forestThreatKinds.filter((id) => forestThreatSpecs[id].category === 'creature')) {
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

test('Forest threat modes pick creatures, combat vehicles or a mix of both', () => {
  assert.deepEqual(forestThreatModes, ['creature', 'vehicle', 'mixed'])
  for (const mode of forestThreatModes) {
    assert.equal(isForestThreatMode(mode), true)
    assert.equal(forestThreatModeSpecs[mode].id, mode)
    assert.ok(forestThreatModeSpecs[mode].label.length > 0)
    assert.ok(forestThreatModeSpecs[mode].description.length > 0)
    assert.ok(forestThreatModeSpecs[mode].waveNotice.length > 0)
  }
  assert.equal(isForestThreatMode('sea'), false)
  assert.equal(isForestThreatMode(undefined), false)

  let previousVehicleSize = 0
  for (let wave = 1; wave <= 9; wave++) {
    const creatures = waveComposition(wave, 'creature')
    const vehicles = waveComposition(wave, 'vehicle')
    const mixed = waveComposition(wave, 'mixed')
    assert.deepEqual(waveComposition(wave), creatures, 'creature waves remain the default')
    assert.ok(creatures.every((kind) => forestThreatSpecs[kind].category === 'creature'))
    assert.ok(vehicles.every((kind) => forestThreatSpecs[kind].category === 'vehicle'))
    assert.ok(vehicles.length > previousVehicleSize, `tank wave ${wave} grows over the previous wave`)
    previousVehicleSize = vehicles.length
    assert.equal(mixed.length, creatures.length, 'mixed waves keep the creature size curve')
    assert.ok(mixed.some((kind) => forestThreatSpecs[kind].category === 'vehicle'))
    assert.ok(mixed.some((kind) => forestThreatSpecs[kind].category === 'creature'))
  }
  assert.deepEqual(waveComposition(1, 'vehicle'), ['t90', 't90'])
  assert.ok(waveComposition(2, 'vehicle').includes('merkava'), 'Merkavas join from the second tank wave')
  assert.equal(waveComposition(9, 'vehicle').length, maxVehicleThreats)
  assert.equal(waveComposition(30, 'vehicle').length, maxVehicleThreats, 'tank waves stay capped')
  assert.ok(maxVehicleThreats < maxForestThreats)
  assert.equal(waveComposition(1, 'mixed').length, waveComposition(1, 'creature').length)
  assert.ok(waveComposition(1, 'mixed').includes('t90'))
  assert.ok(waveComposition(1, 'mixed').includes('wolf'))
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
  assert.equal(forestThreatCap(0, 'vehicle'), 3)
  assert.equal(forestThreatCap(forestMissionSeconds, 'vehicle'), maxVehicleThreats)
  let previousVehicleCap = 0
  for (let t = 0; t <= forestMissionSeconds; t += 10) {
    const cap = forestThreatCap(t, 'vehicle')
    assert.ok(cap >= previousVehicleCap, `vehicle cap never drops at ${t}s`)
    assert.ok(cap <= maxVehicleThreats)
    previousVehicleCap = cap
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

test('M2 Bradley guns engage and destroy a rhamphorhynchus flying and diving overhead', () => {
  const dt = 1 / 60
  const ground = { height: groundHeight, grip: () => 0.8, drag: () => 0.04 }
  // Spawns cover a rhamph approaching from behind, almost straight overhead and from the flank.
  for (const spawn of [[0, 30], [4, 4], [25, 0]]) {
    const vehicle = new LandVehicle('m2-bradley')
    vehicle.place(0, 0, 0)
    vehicle.step(dt, { thrust: 0, turn: 0 }, ground)
    const threats = new ForestThreats(0x2f6e2b1d, 1, 'creature')
    const flyer = threats.seedAmbient('rhamph', spawn[0], spawn[1], Math.atan2(-spawn[0], spawn[1]) || 0)
    const gun = new Gun(vehicle.gun, 7)
    const coax = new Gun(vehicle.secondaryGun, 9)
    const gunSpec = vehicle.gun
    const carrier = {
      attitude: vehicle.attitude,
      velocity: vehicle.velocity,
      local: (out, x, y, z) => vehicle.turretLocal(out, x, y, z),
    }
    const muzzle = new Vector3()
    const tracers = []
    const casings = []
    let blocked = 0
    let hits = 0
    let killedAt = -1
    for (let tick = 0; tick < 360 && flyer.health > 0; tick++) {
      const t = tick * dt
      threats.update(dt, vehicle.position, false)
      const targets = threats.targets().map((target) => {
        const threat = threats.list.find((item) => item.id === target.id)
        return threat ? { ...target, vx: threat.vx, vz: threat.vz } : target
      })
      vehicle.turretLocal(muzzle, ...gunSpec.muzzle)
      const pick = pickTarget(
        {
          x: muzzle.x,
          y: muzzle.y,
          z: muzzle.z,
          heading: vehicle.heading,
          speed: gunSpec.speed,
          range: gunSpec.range,
          arc: vehicle.turret.arc,
        },
        threats.list,
        targets,
      )
      if (pick.fire) {
        const error = vehicle.traverseTurretToward(pick.fire.targetX, pick.fire.targetZ, dt)
        if (Math.abs(error) <= 0.035) {
          gun.update(dt, carrier, true, tracers, casings, pick.fire.dir)
          coax.update(dt, carrier, true, tracers, casings, pick.fire.dir)
        }
      } else {
        vehicle.centerTurret(dt)
        if (pick.blocked) blocked++
      }
      stepTracers(tracers, dt, ground, undefined, {
        list: targets,
        hit(target, _x, _y, _z, _vx, _vy, _vz, _width, damage, round) {
          if (target.id !== flyer.id) return
          hits++
          const event = threats.hit(target.id, damage, round)
          if (event?.type === 'killed' && killedAt < 0) killedAt = t
        },
      })
    }
    assert.equal(blocked, 0, `the Bradley never reports the rhamph from ${spawn} as blocked`)
    assert.ok(gun.shots > 0 && coax.shots > 0, `both the 25 mm and 7.62 mm guns fire from ${spawn}`)
    assert.ok(hits > 0, `Bradley rounds hit the rhamph from ${spawn}`)
    assert.ok(!threats.list.some((item) => item.kind === 'rhamph'), `the rhamph from ${spawn} is destroyed`)
    assert.ok(killedAt >= 0 && killedAt < 6, `the rhamph from ${spawn} falls within six seconds`)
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
  assert.ok(forestThreatPoints.tiger < forestThreatPoints.rhamph && forestThreatPoints.rhamph < forestThreatPoints.bear)
  assert.ok(forestThreatPoints.monster < forestThreatPoints.t90)
  assert.ok(forestThreatPoints.t90 < forestThreatPoints.merkava)
  assert.ok(forestThreatPoints.merkava < forestThreatPoints.giant)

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

test('Forest threat mode roster controls which kinds each wave spawns', () => {
  const vehicles = new ForestThreats(0x77, 1, 'vehicle')
  assert.equal(vehicles.mode, 'vehicle')
  advance(vehicles, 3)
  assert.equal(vehicles.count, 2)
  assert.deepEqual(vehicles.list.map((threat) => threat.kind), ['t90', 't90'])
  assert.ok(vehicles.list.every((threat) => forestThreatSpecs[threat.kind].category === 'vehicle'))
  for (const threat of vehicles.list) {
    assert.ok(threat.cooldown > 0.5, 'tanks take a moment to aim before the first shot')
    assert.equal(threat.y, groundHeight(threat.x, threat.z))
  }

  const mixed = new ForestThreats(0x77, 1, 'mixed')
  assert.equal(mixed.mode, 'mixed')
  advance(mixed, 3)
  assert.equal(mixed.count, 4)
  assert.ok(mixed.list.some((threat) => forestThreatSpecs[threat.kind].category === 'vehicle'))
  assert.ok(mixed.list.some((threat) => forestThreatSpecs[threat.kind].category === 'creature'))

  const creatures = new ForestThreats(0x77)
  assert.equal(creatures.mode, 'creature')
  advance(creatures, 3)
  assert.ok(creatures.list.every((threat) => forestThreatSpecs[threat.kind].category === 'creature'))

  // Switching the roster mid-run changes the next wave; reset can pick a new one.
  creatures.setMode('vehicle')
  assert.equal(creatures.mode, 'vehicle')
  creatures.reset(1, 'mixed')
  assert.equal(creatures.mode, 'mixed')
  assert.equal(creatures.count, 0)
})

test('Combat vehicles keep their distance and fire shells at the player vehicle', () => {
  const ranged = forestThreatKinds.filter((kind) => forestThreatSpecs[kind].ranged)
  assert.deepEqual(ranged.sort(), ['merkava', 't90'])
  const threats = new ForestThreats(11)
  const tank = threats.seedAmbient('t90', 0, -60, Math.PI)
  const far = threats.seedAmbient('merkava', 0, 200, Math.PI)
  tank.cooldown = 0
  const events = threats.update(0.1, { x: 0, z: 0 })
  const shot = events.find((event) => event.type === 'attack' && event.id === tank.id)
  assert.ok(shot, 'a tank in range opens fire')
  assert.equal(shot.ranged, true)
  assert.equal(shot.kind, 't90')
  assert.equal(shot.targetX, 0)
  assert.equal(shot.targetZ, 0)
  assert.ok(Math.abs(shot.damage - forestThreatSpecs.t90.damage) < 1e-9)
  assert.equal(shot.blastRadius, forestThreatSpecs.t90.blastRadius)
  assert.ok(shot.travel > 0.18 && shot.travel < 1, 'the shell needs time to fly')
  assert.equal(tank.state, 'attack')
  assert.equal(tank.speed, 0)
  assert.ok(tank.cooldown > 3, 'the next shell waits for the reload')

  assert.equal(
    threats.update(0.5, { x: 0, z: 0 }).filter((event) => event.type === 'attack').length,
    0,
    'no second shell during the reload',
  )

  // The out-of-range Merkava closes in instead of shooting immediately.
  assert.equal(far.state, 'chase')
  assert.ok(far.speed > 0)
  const farBefore = Math.abs(far.z)
  for (let i = 0; i < 20; i++) threats.update(0.1, { x: 0, z: 0 })
  assert.ok(Math.abs(far.z) < farBefore, 'out-of-range tanks drive toward the player')

  // Difficulty scales shell damage too.
  const hard = new ForestThreats(3, 1.5)
  const hardTank = hard.seedAmbient('merkava', 0, -80, Math.PI)
  hardTank.cooldown = 0
  const hardShot = hard.update(0.1, { x: 0, z: 0 }).find((event) => event.type === 'attack')
  assert.ok(hardShot?.ranged)
  assert.ok(Math.abs(hardShot.damage - forestThreatSpecs.merkava.damage * 1.5) < 1e-9)
})

test('Enemy tanks traverse their turrets at real-world slew speeds instead of swinging the hull', () => {
  const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))
  // Real turret rings: T-90M ~17 deg/s (360 deg in 21 s), Merkava Mk IV ~30 deg/s (360 deg in 12 s).
  const expectedDegPerSec = { t90: [12, 25], merkava: [24, 36] }
  for (const kind of ['t90', 'merkava']) {
    const spec = forestThreatSpecs[kind]
    assert.ok(spec.turretTraverse > 0, `${kind} has a powered turret ring`)
    const degPerSec = (spec.turretTraverse * 180) / Math.PI
    const [minDeg, maxDeg] = expectedDegPerSec[kind]
    assert.ok(
      degPerSec >= minDeg && degPerSec <= maxDeg,
      `${kind} turret slews at a realistic ${degPerSec.toFixed(1)} deg/s`,
    )
    const threats = new ForestThreats(11)
    const tank = threats.seedAmbient(kind, 0, -60, Math.PI)
    const hullHeading = tank.heading
    // The player circles behind the tank inside firing range (a full 180-degree slew).
    const player = { x: 0, z: -100 }
    for (let i = 0; i < 6; i++) threats.update(1 / 60, player)
    assert.equal(tank.state, 'attack')
    assert.equal(tank.heading, hullHeading, `${kind} hull stays steady while firing`)
    assert.ok(Math.abs(tank.turretYaw) > 0, `${kind} turret starts slewing toward the player behind the hull`)
    // One second of slewing turns the turret exactly one traverse-rate's worth.
    const before = tank.turretYaw
    for (let i = 0; i < 60; i++) threats.update(1 / 60, player)
    const slew = Math.abs(wrap(tank.turretYaw - before))
    assert.ok(
      Math.abs(slew - spec.turretTraverse) < 0.02,
      `${kind} slews at ${degPerSec.toFixed(1)} deg/s, not an arcade snap`,
    )
    // A target behind the hull takes several seconds to bring under the gun.
    const desired = Math.atan2(player.x - tank.x, -(player.z - tank.z))
    const targetYaw = wrap(desired - hullHeading)
    const remaining = Math.abs(wrap(targetYaw - tank.turretYaw))
    assert.ok(remaining / spec.turretTraverse > 4, `${kind} turret needs real time to settle`)
    for (let i = 0; i < Math.ceil((remaining / spec.turretTraverse + 0.2) * 60); i++) {
      threats.update(1 / 60, player)
    }
    assert.equal(tank.heading, hullHeading, `${kind} hull never swings during the attack`)
    assert.ok(
      Math.abs(wrap(tank.heading + tank.turretYaw - desired)) < 1e-6,
      `${kind} turret points at the player`,
    )
    // Swinging to the tank's left slews the turret back across the hull at the same rate.
    const otherSide = { x: 30, z: 0 }
    const otherDesired = Math.atan2(otherSide.x - tank.x, -(otherSide.z - tank.z))
    const otherTarget = wrap(otherDesired - hullHeading)
    const beforeBack = tank.turretYaw
    const backSeconds = Math.abs(wrap(otherTarget - beforeBack)) / spec.turretTraverse
    for (let i = 0; i < 30; i++) threats.update(1 / 60, otherSide)
    const turned = Math.abs(wrap(tank.turretYaw - beforeBack))
    assert.equal(tank.heading, hullHeading)
    assert.ok(Math.abs(turned - spec.turretTraverse * 0.5) < 0.02, `${kind} turret tracks across at its rated speed`)
    for (let i = 0; i < Math.ceil((backSeconds + 0.2) * 60); i++) threats.update(1 / 60, otherSide)
    assert.ok(Math.abs(wrap(tank.heading + tank.turretYaw - otherDesired)) < 1e-6)
  }
})

test('Enemy tank main guns use realistic reload cycles and wait for the turret to lay on target', () => {
  const t90 = forestThreatSpecs.t90
  const merkava = forestThreatSpecs.merkava
  // T-90M carousel autoloader ~7-8 s; Merkava Mk IV loader ~6-9 s.
  assert.ok(t90.attackInterval >= 7 && t90.attackInterval <= 8, `T-90 reload ${t90.attackInterval} s`)
  assert.ok(
    merkava.attackInterval >= 6 && merkava.attackInterval <= 9,
    `Merkava reload ${merkava.attackInterval} s`,
  )

  const threats = new ForestThreats(13)
  const tank = threats.seedAmbient('t90', 0, -60, Math.PI)
  tank.turretYaw = 1.2
  tank.cooldown = 0
  let elapsed = 0
  let firedAt = -1
  for (let i = 0; i < 600; i++) {
    elapsed += 1 / 60
    const events = threats.update(1 / 60, { x: 0, z: 0 })
    if (events.some((event) => event.type === 'attack' && event.id === tank.id)) {
      firedAt = elapsed
      break
    }
  }
  // 1.2 rad of turret traverse at 0.30 rad/s takes about 4 s even with the gun loaded.
  const slewTime = (1.2 - forestTurretAimTolerance) / t90.turretTraverse
  assert.ok(firedAt > slewTime - 0.1, `tank holds fire while the turret is still slewing (${firedAt} s)`)
  assert.ok(firedAt < slewTime + 0.3, `tank fires once the turret settles (${firedAt} s)`)
  assert.ok(Math.abs(tank.cooldown - t90.attackInterval) < 0.05, 'the full reload cycle starts on firing')
  assert.ok(tank.cooldown > 7, 'the next shell waits for the real reload cycle')

  // No shell for the next several seconds of reload.
  elapsed = 0
  for (let i = 0; i < 400; i++) {
    elapsed += 1 / 60
    const events = threats.update(1 / 60, { x: 0, z: 0 })
    assert.equal(
      events.filter((event) => event.type === 'attack' && event.id === tank.id).length,
      0,
      `no shell ${elapsed.toFixed(2)} s into the ${t90.attackInterval} s reload`,
    )
  }
  // Reload completes while the player flanks the tank; it fires only after the turret catches up.
  const flank = { x: 30, z: 0 }
  const reloadLeft = tank.cooldown
  assert.ok(Math.abs(reloadLeft - (t90.attackInterval - 400 / 60)) < 0.05)
  let flankElapsed = 0
  let reloadDoneAt = -1
  let flankShotAt = -1
  for (let i = 0; i < 1200; i++) {
    flankElapsed += 1 / 60
    const events = threats.update(1 / 60, flank)
    if (reloadDoneAt < 0 && tank.cooldown <= 0) reloadDoneAt = flankElapsed
    if (events.some((event) => event.type === 'attack' && event.id === tank.id)) {
      flankShotAt = flankElapsed
      break
    }
  }
  // 400 frames = 6.667 s already spent reloading, so the 7.5 s reload finishes ~0.83 s into the flank.
  assert.ok(reloadDoneAt > reloadLeft - 0.05 && reloadDoneAt < reloadLeft + 0.1, 'reload keeps running while the turret slews')
  assert.ok(flankShotAt > reloadDoneAt + 0.4, 'the loaded gun waits for the turret to reach the new flank target')
  const desired = Math.atan2(flank.x - tank.x, -(flank.z - tank.z))
  const offTarget = Math.atan2(
    Math.sin(tank.heading + tank.turretYaw - desired),
    Math.cos(tank.heading + tank.turretYaw - desired),
  )
  assert.ok(
    Math.abs(offTarget) <= forestTurretAimTolerance + 1e-6,
    'the flank shot only leaves once the turret is laid on target',
  )
})

test('Combat vehicles demand anti-tank weapons and several hits, not a few rounds', () => {
  const towDamage = landVehicleTowSpecs['m2-bradley'].damage
  assert.ok(towDamage > 0)

  // TOW hits needed per tank; neither tank may fall to a single missile.
  const towShots = {}
  for (const kind of ['t90', 'merkava']) {
    const spec = forestThreatSpecs[kind]
    const shots = Math.ceil(spec.health / (towDamage * spec.armor.tow))
    towShots[kind] = shots
    assert.ok(shots >= 2, `${kind} survives a single TOW (${spec.health} health vs ${towDamage} damage)`)
    const threats = new ForestThreats(41)
    const tank = threats.seedAmbient(kind, 0, -60, 0)
    for (let i = 1; i < shots; i++) {
      const wounded = threats.hit(tank.id, towDamage, 'tow')
      assert.equal(wounded?.type, 'hit', `${kind} survives TOW hit ${i}`)
      assert.ok(tank.health > 0)
    }
    // Rifle, heavy MG and ramming all glance off and never lower health.
    const healthBefore = tank.health
    for (const [weapon, damage] of [
      ['rifle', 1],
      ['heavy-mg', 2],
      ['ram', 180],
    ]) {
      const deflected = threats.hit(tank.id, damage, weapon)
      assert.equal(deflected?.type, 'deflected', `${weapon} bounces off the ${kind}`)
      assert.equal(deflected?.damage, 0)
      assert.equal(tank.health, healthBefore)
    }
    const ram = threats.ram(tank.id, 180)
    assert.equal(ram?.type, 'deflected', 'ramming cannot destroy a tank')
    assert.equal(tank.health, healthBefore)
    assert.equal(threats.kills, 0)
    assert.equal(threats.points, 0)

    const kill = threats.hit(tank.id, towDamage, 'tow')
    assert.equal(kill?.type, 'killed', `${kind} is destroyed by TOW hit ${shots}`)
    assert.equal(kill?.kind, kind)
    assert.equal(threats.kills, 1)
    assert.equal(threats.points, forestThreatPoints[kind])
  }
  assert.equal(towShots.t90, 2, 'a T-90M3 takes two TOW missiles')
  assert.equal(towShots.merkava, 3, 'a Merkava Mark IV takes three TOW missiles')

  // Every forest gun advertises its calibre family so armour resolves correctly.
  assert.equal(landVehicleGunSpecs.humvee.roundClass, 'heavy-mg')
  assert.equal(landVehicleGunSpecs['lynx-kf41'].roundClass, 'autocannon')
  assert.equal(landVehicleGunSpecs['m2-bradley'].roundClass, 'autocannon')
  assert.equal(landVehicleSecondaryGuns['m2-bradley'].roundClass, 'rifle')

  // Autocannon rounds barely scratch vehicle armour: hundreds are required.
  const cannonDamage = 1 + Math.round(landVehicleGunSpecs['m2-bradley'].tone * 3)
  const lynxDamage = 1 + Math.round(landVehicleGunSpecs['lynx-kf41'].tone * 3)
  assert.equal(cannonDamage, lynxDamage)
  for (const [kind, expectedHits] of [
    ['t90', 250],
    ['merkava', 500],
  ]) {
    const spec = forestThreatSpecs[kind]
    const hits = Math.ceil(spec.health / (cannonDamage * spec.armor.autocannon))
    assert.equal(hits, expectedHits, `${kind} needs ${expectedHits} autocannon hits`)
    const threats = new ForestThreats(43)
    const tank = threats.seedAmbient(kind, 0, -60, 0)
    for (let i = 0; i < 10; i++) {
      assert.equal(threats.hit(tank.id, cannonDamage, 'autocannon')?.type, 'hit')
    }
    assert.ok(
      tank.health > tank.maxHealth - 25,
      `ten autocannon hits barely dent a ${kind} (health ${tank.health}/${tank.maxHealth})`,
    )
    for (let i = 10; i < hits - 1; i++) threats.hit(tank.id, cannonDamage, 'autocannon')
    assert.ok(threats.list.some((item) => item.id === tank.id), `${kind} still stands on hit ${hits - 1}`)
    const last = threats.hit(tank.id, cannonDamage, 'autocannon')
    assert.equal(last?.type, 'killed', `${kind} falls on autocannon hit ${hits}`)
  }

  // Unarmoured creatures still take full damage from the same weapon families.
  const creatures = new ForestThreats(45)
  const bear = creatures.seedAmbient('bear', 0, -30, 0)
  const bearStart = bear.health
  const bitten = creatures.hit(bear.id, 2, 'heavy-mg')
  assert.equal(bitten?.type, 'hit')
  assert.equal(bear.health, bearStart - 2)
  assert.equal(forestArmorDamage(forestThreatSpecs.t90, 3, 'rifle'), 0)
  assert.equal(forestArmorDamage(forestThreatSpecs.t90, 3, 'autocannon'), 2)
  assert.equal(forestArmorDamage(forestThreatSpecs.merkava, 3, 'autocannon'), 1.5)
  assert.equal(forestArmorDamage(forestThreatSpecs.t90, 250, 'tow'), 250)
  assert.equal(forestArmorDamage(forestThreatSpecs.t90, 1e9), 1e9, 'scripted kills bypass armour')
})

test('Tracers carry their calibre family and bounce off tank armour', () => {
  const ground = { height: groundHeight, grip: () => 0.8, drag: () => 0.04 }
  for (const [model, roundClass] of [
    ['humvee', 'heavy-mg'],
    ['lynx-kf41', 'autocannon'],
    ['m2-bradley', 'autocannon'],
  ]) {
    const vehicle = new LandVehicle(model)
    vehicle.place(0, 0, 0)
    vehicle.step(1 / 60, { thrust: 0, turn: 0 }, ground)
    const spec = vehicle.gun
    assert.equal(spec.roundClass, roundClass)
    const weapon = new Gun(spec)
    const carrier = {
      attitude: vehicle.attitude,
      velocity: vehicle.velocity,
      local: (out, x, y, z) => vehicle.turretLocal(out, x, y, z),
    }
    const tracers = []
    weapon.update(1 / 60, carrier, true, tracers, undefined, [0, -0.04, -1])
    assert.ok(tracers.length > 0, `${model} fires a tracer`)
    assert.equal(tracers[0].round, roundClass, `${model} tracer carries its calibre family`)
    assert.equal(tracers[0].damage, 1 + Math.round(spec.tone * 3))
  }

  const threats = new ForestThreats(47)
  const tank = threats.seedAmbient('t90', 0, -40, 0)
  const body = threats.targets().find((target) => target.id === tank.id)
  const hitWith = (round, damage) => {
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
        damage,
        round,
      },
    ]
    let hit = null
    stepTracers(tracers, 0.03, { height: groundHeight }, undefined, {
      list: threats.targets(),
      hit(target, _x, _y, _z, _vx, _vy, _vz, _width, dmg, tracerRound) {
        hit = { kind: target.kind, round: tracerRound, event: threats.hit(target.id, dmg, tracerRound) }
      },
    })
    return hit
  }
  const rifle = hitWith('rifle', 1)
  assert.equal(rifle.round, 'rifle')
  assert.equal(rifle.event?.type, 'deflected')
  const hmg = hitWith('heavy-mg', 2)
  assert.equal(hmg.round, 'heavy-mg')
  assert.equal(hmg.event?.type, 'deflected')
  assert.equal(tank.health, tank.maxHealth, 'machine-gun tracers leave the tank at full health')
  const cannon = hitWith('autocannon', 3)
  assert.equal(cannon.round, 'autocannon')
  assert.equal(cannon.event?.type, 'hit')
  assert.ok(Math.abs(tank.health - (tank.maxHealth - 2)) < 1e-9)
})

test('TOW splash uses the warhead armour multiplier against nearby vehicles', () => {
  const threats = new ForestThreats(49)
  const target = threats.seedAmbient('t90', 0, -40, 0)
  const neighbor = threats.seedAmbient('merkava', 5.5, -40, 0)
  const before = neighbor.health
  const splash = threats.blast(0, -40, forestTowBlastRadius, 250, target.id)
  const event = splash.find((item) => item.id === neighbor.id)
  assert.ok(event, 'the blast reaches a tank parked beside the target')
  const distance = Math.max(0, 5.5 - forestThreatSpecs.merkava.radius)
  const expected = 250 * forestBlastFalloff(distance) * forestThreatSpecs.merkava.armor.tow
  assert.ok(Math.abs(event.damage - expected) < 1e-9)
  assert.ok(Math.abs(neighbor.health - (before - expected)) < 1e-9)
  assert.ok(event.damage < 250, 'splash never exceeds a direct TOW hit')
  assert.equal(neighbor.maxHealth, 750)
})

test('Flying rhamphorhynchus hovers above the terrain and dives to attack', () => {
  const spec = forestThreatSpecs.rhamph
  assert.ok(spec.hover >= 4)
  const threats = new ForestThreats(5)
  const flyer = threats.seedAmbient('rhamph', 0, -50, 0)
  assert.ok(Math.abs(flyer.y - (groundHeight(0, -50) + spec.hover)) < 1e-9)
  const events = threats.update(0.1, { x: 0, z: 0 })
  assert.equal(flyer.state, 'chase')
  assert.equal(events.filter((event) => event.type === 'attack').length, 0)
  assert.ok(flyer.y - groundHeight(flyer.x, flyer.z) > spec.hover - 0.5, 'the flyer stays well above the ground')
  const target = threats.targets().find((item) => item.id === flyer.id)
  assert.ok(target)
  assert.ok(target.y > groundHeight(flyer.x, flyer.z) + 4, 'its hit volume is lifted into the air')

  // Once close enough, it swoops down and attacks in melee.
  flyer.x = 2
  flyer.z = 0
  flyer.cooldown = 0
  const dive = threats.update(0.05, { x: 0, z: 0 })
  assert.equal(flyer.state, 'attack')
  assert.ok(flyer.y - groundHeight(flyer.x, flyer.z) < spec.hover * 0.5, 'it drops toward the vehicle to strike')
  const bite = dive.find((event) => event.type === 'attack' && event.id === flyer.id)
  assert.ok(bite)
  assert.equal(bite.ranged, undefined)
  assert.ok(Math.abs(bite.damage - spec.damage) < 1e-9)

  const view = makeForestThreatView()
  view.update(threats.list, 1, 1 / 60)
  const root = view.group.children.slice(18).find((node) => node.children.some((child) => child.type === 'Sprite'))
  assert.ok(root)
  const ring = root.children.find((child) => child.type === 'Mesh' && child.geometry?.type === 'RingGeometry')
  assert.ok(ring)
  assert.equal(ring.visible, false, 'flying threats do not paint a ground ring in mid-air')
})

test('Auto-fire solves velocity for the new flying and vehicle threats', () => {
  const mount = {
    x: 0,
    y: groundHeight(0, 0) + 2.5,
    z: 0,
    heading: 0,
    speed: 900,
    range: 800,
  }
  for (const kind of ['rhamph', 't90', 'merkava']) {
    const threats = new ForestThreats(2)
    const threat = threats.seedAmbient(kind, 0, -40, 0)
    threat.vx = 3
    threat.vz = -2
    const targets = threats.targets()
    const pick = pickTarget(mount, [threat], targets)
    assert.ok(pick.fire, `${kind} can be auto-targeted`)
    assert.equal(pick.fire.kind, kind)
    assert.deepEqual(threatVelocity({ ...threat, kind }), [3, 0, -2])
  }
})

test('A-10 strike plans bombs for tanks as well as heavy creatures', () => {
  const plan = createA10StrikePlan(
    [
      { id: 1, kind: 't90', x: 0, y: 0, z: -20, radius: 3, height: 2.4 },
      { id: 2, kind: 'merkava', x: 10, y: 0, z: -20, radius: 3.2, height: 3.2 },
      { id: 3, kind: 'wolf', x: 20, y: 0, z: -20, radius: 0.9, height: 1.5 },
      { id: 4, kind: 'zombie', x: 30, y: 0, z: -20, radius: 0.9, height: 1.9 },
    ],
    { x: 0, z: 0 },
  )
  for (const kind of ['t90', 'merkava']) {
    const assignment = plan.assignments.find((item) => item.kind === kind)
    assert.equal(assignment?.method, 'bomb', `${kind} is bombed by the A-10`)
  }
  for (const kind of ['wolf', 'zombie']) {
    const assignment = plan.assignments.find((item) => item.kind === kind)
    assert.equal(assignment?.method, 'gun', `${kind} is strafed by the A-10`)
  }
})

test('Rhamphorhynchus and both combat vehicles use their GLB models with correct orientation', () => {
  const view = readFileSync(new URL('../src/render/forest-threats.ts', import.meta.url), 'utf8')
  assert.match(view, /url: 'models\/forest-threats\/low-poly_rhamphorhynchus_idle\.glb'/)
  assert.match(view, /moveClip: 'rhamphoidle\.0001'/)
  assert.match(view, /scale: 30/)
  assert.match(view, /url: 'models\/forest-threats\/russian_t-90m3\.glb'/)
  assert.match(view, /url: 'models\/forest-threats\/merkava_mark_iv\.glb'/)
  assert.match(view, /rotationY: Math\.PI \/ 2/)
  assert.match(view, /case 'rhamph':\s*return makeRhamph\(\)/)
  assert.match(view, /case 't90':\s*return makeTank\('t90'\)/)
  assert.match(view, /case 'merkava':\s*return makeTank\('merkava'\)/)
  for (const name of ['low-poly_rhamphorhynchus_idle.glb', 'russian_t-90m3.glb', 'merkava_mark_iv.glb']) {
    assert.ok(existsSync(new URL(`../models/forest-threats/${name}`, import.meta.url)))
  }

  const threats = new ForestThreats(0x88)
  threats.seedAmbient('rhamph', 0, -30, 0)
  threats.seedAmbient('t90', 6, -30, 0)
  threats.seedAmbient('merkava', -6, -30, 0)
  const view3d = makeForestThreatView()
  view3d.update(threats.list, 0.4, 1 / 60)
  const roots = view3d.group.children.slice(18)
  assert.equal(roots.length, 3, 'all three new threats build renderable placeholders without a DOM')
  for (const root of roots) {
    assert.ok(root.children.some((child) => child.type === 'Sprite'))
  }
})

test('Enemy tank turrets and road wheels animate independently of the hull', () => {
  const threats = new ForestThreats(0x88)
  const tank = threats.seedAmbient('t90', 6, -30, 0)
  tank.turretYaw = 0.6
  tank.speed = 8
  const view = makeForestThreatView()
  view.update(threats.list, 0.5, 0.1)
  let turret = null
  const wheels = []
  view.group.traverse((node) => {
    if (node.name === 'threatTurretPivot') turret = node
    else if (node.name === 'threatWheelPivot') wheels.push(node)
  })
  assert.ok(turret, 'the tank has a turret pivot separate from the hull')
  assert.equal(wheels.length, 12, 'six road wheels per side')
  assert.ok(Math.abs(turret.rotation.y + 0.6) < 1e-9, 'turret yaw is rendered relative to the hull')
  assert.ok(wheels.every((wheel) => wheel.rotation.x < -0.1), 'road wheels roll while the tank drives')
  const rolled = wheels[0].rotation.x
  tank.speed = 0
  view.update(threats.list, 0.6, 0.1)
  assert.equal(wheels[0].rotation.x, rolled, 'wheels stop when the tank halts')
  tank.state = 'attack'
  tank.turretYaw = -0.4
  view.update(threats.list, 0.7, 0.1)
  assert.ok(Math.abs(turret.rotation.y - 0.4) < 1e-9)
  let root = turret
  while (root.parent && root.parent !== view.group) root = root.parent
  assert.equal(root.rotation.x, 0, 'tanks do not rock their hull while firing')

  const viewSource = readFileSync(new URL('../src/render/forest-threats.ts', import.meta.url), 'utf8')
  assert.match(viewSource, /prepareTankModel\(model, kind\)/)
  assert.match(viewSource, /function rigT90\(/)
  assert.match(viewSource, /function rigMerkava\(/)
  assert.match(viewSource, /function splitT90Wheels\(/)
  assert.match(viewSource, /entry\.turret\.rotation\.y = -threat\.turretYaw/)
  assert.match(viewSource, /wheel\.pivot\.rotation\[wheel\.axis\] = wheel\.angle \* wheel\.sign/)
})
