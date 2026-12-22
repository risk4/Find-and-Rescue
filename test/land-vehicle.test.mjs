import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import {
  LandVehicle,
  landVehicleGunSpecs,
  landVehicleSpecs,
  landVehicleTurrets,
  isLandVehicleModel,
} from '../src/simulation/land-vehicle.ts'
import { ObstacleField } from '../src/simulation/forest-layout.ts'
import { groundHeight, terrainHeight, trailDeckHeight, trailHalfWidth } from '../src/simulation/terrain.ts'

const dt = 1 / 60
const flat = (grip = 0.8, drag = 0.04, obstacles) => ({ height: () => 0, grip: () => grip, drag: () => drag, obstacles })
const run = (vehicle, seconds, control, world) => {
  const steps = Math.round(seconds / dt)
  for (let i = 0; i < steps; i++) vehicle.step(dt, typeof control === 'function' ? control(i * dt) : control, world)
}

test('land vehicle catalog contains the requested forest vehicles', () => {
  assert.deepEqual(Object.keys(landVehicleSpecs), ['f150', 'humvee', 'lynx-kf41', 'm2-bradley'])
  assert.equal(landVehicleSpecs.f150.armed, false)
  assert.ok(Object.entries(landVehicleSpecs).filter(([id]) => id !== 'f150').every(([, spec]) => spec.armed))
  assert.equal(isLandVehicleModel('lynx-kf41'), true)
  assert.equal(isLandVehicleModel('boat'), false)
  assert.equal(isLandVehicleModel('bmp3'), false)
  assert.equal(landVehicleGunSpecs.f150, undefined)
  for (const id of ['humvee', 'lynx-kf41', 'm2-bradley']) {
    assert.equal(new LandVehicle(id).gun, landVehicleGunSpecs[id])
    assert.ok(landVehicleGunSpecs[id].range > 500 && landVehicleGunSpecs[id].rpm > 300)
  }
})

test('land vehicle guns carry real-world ready magazines and a reload pause', () => {
  // Humvee M2HB: one 100-round .50 BMG ammunition can.
  // Lynx KF41 MK30-2/ABM: 200 rounds ready in the Lance 2.0 turret.
  // M2 Bradley M242: 300 rounds in the two ready boxes (of 900 carried).
  assert.equal(landVehicleGunSpecs.humvee.magazine, 100)
  assert.equal(landVehicleGunSpecs['lynx-kf41'].magazine, 200)
  assert.equal(landVehicleGunSpecs['m2-bradley'].magazine, 300)
  for (const id of ['humvee', 'lynx-kf41', 'm2-bradley']) {
    const spec = landVehicleGunSpecs[id]
    assert.ok(Number.isInteger(spec.magazine) && spec.magazine > 0, `${id} magazine`)
    assert.ok(Number.isFinite(spec.reload) && spec.reload > 0, `${id} reload`)
    assert.ok(spec.reload < 15, `${id} reload pause stays short enough for play`)
  }
  assert.ok(landVehicleGunSpecs['m2-bradley'].reload >= landVehicleGunSpecs.humvee.reload)
})

test('armed land vehicles carry full-circle turrets and rotate their muzzles around the ring', () => {
  assert.equal(landVehicleTurrets.f150, undefined)
  for (const id of ['humvee', 'lynx-kf41', 'm2-bradley']) {
    const vehicle = new LandVehicle(id)
    const turret = vehicle.turret
    const gun = vehicle.gun
    assert.ok(turret, `${id} has a turret`)
    assert.ok(gun, `${id} is armed`)
    assert.equal(turret, landVehicleTurrets[id])
    assert.equal(turret.arc.azimuth, Math.PI, `${id} turret covers a full 360 degrees`)
    assert.ok(turret.traverse > 0.5, `${id} turret traverses at a useful speed`)
    assert.ok(gun.muzzle[2] < turret.pivot[2], `${id} muzzle sits ahead of the ring`)

    vehicle.place(0, 0, 0)
    vehicle.step(dt, { thrust: 0, turn: 0 }, flat())
    // Starboard target: the turret slews through 90 degrees and stops on the bearing.
    let error = vehicle.traverseTurret([1, 0, 0], dt)
    assert.ok(error > 0 && vehicle.turretYaw > 0 && vehicle.turretYaw < Math.PI / 2, `${id} slews gradually`)
    for (let i = 0; i < 300 && Math.abs(error) > 1e-9; i++) error = vehicle.traverseTurret([1, 0, 0], dt)
    assert.ok(Math.abs(vehicle.turretYaw - Math.PI / 2) < 1e-9, `${id} stops on the starboard bearing`)
    const pivot = vehicle.local(new Vector3(), ...turret.pivot)
    const muzzle = vehicle.turretLocal(new Vector3(), ...gun.muzzle)
    assert.ok(muzzle.x > pivot.x + 0.8, `${id} muzzle swings to starboard`)
    assert.ok(vehicle.turretDirection(new Vector3(), ...gun.direction).x > 0.95, `${id} bore points to starboard`)

    // Rear target: the turret keeps turning across the full circle to the rear hemisphere.
    const rear = [0, -0.05, 1]
    error = vehicle.traverseTurret(rear, dt)
    for (let i = 0; i < 300 && Math.abs(error) > 1e-9; i++) error = vehicle.traverseTurret(rear, dt)
    assert.ok(Math.abs(Math.abs(vehicle.turretYaw) - Math.PI) < 1e-9, `${id} reaches the rear bearing`)
    vehicle.turretLocal(muzzle, ...gun.muzzle)
    assert.ok(muzzle.z > pivot.z + 0.8, `${id} muzzle swings behind the hull`)
    assert.ok(vehicle.turretDirection(new Vector3(), ...gun.direction).z > 0.95, `${id} bore points behind the hull`)

    vehicle.centerTurret(0.25)
    assert.ok(Math.abs(vehicle.turretYaw) < Math.PI - 0.25, `${id} recentres when idle`)
    vehicle.place(0, 0, 0)
    assert.equal(vehicle.turretYaw, 0, `${id} recentres on placement`)
  }
})

test('land vehicle accelerates, steers and caps damage', () => {
  const vehicle = new LandVehicle('f150')
  for (let i = 0; i < 120; i++) vehicle.step(1 / 60, { thrust: 1, turn: 0.5 })
  assert.ok(vehicle.speed > 5)
  assert.ok(vehicle.position.length() > 1)
  assert.notEqual(vehicle.heading, 0)
  vehicle.hit(0.7)
  vehicle.hit(0.8)
  assert.equal(vehicle.damage, 1)
})

test('every vehicle reaches close to its top speed and brakes within the tyres\' grip', () => {
  for (const [model, spec] of Object.entries(landVehicleSpecs)) {
    const vehicle = new LandVehicle(model)
    vehicle.place(0, 0, 0)
    run(vehicle, 40, { thrust: 1, turn: 0 }, flat())
    assert.ok(vehicle.speed > spec.maxSpeed * 0.88 && vehicle.speed <= spec.maxSpeed, `${model} top speed ${vehicle.speed}`)
    const entry = vehicle.speed
    const start = vehicle.position.z
    let braking = 0
    while (vehicle.speed > 0.2 && braking < 30) {
      vehicle.step(dt, { thrust: -1, turn: 0 }, flat())
      braking += dt
    }
    assert.ok(vehicle.speed <= 0.2, `${model} stops`)
    const distance = Math.abs(vehicle.position.z - start)
    // Tyres supply at most mu * g of braking; rolling resistance and drag add a
    // little on top, so the stop cannot be much shorter than v² / (2 (mu g + 1)).
    assert.ok(distance > (entry * entry) / (2 * (0.8 * 9.81 * 1.05 + 1)), `${model} cannot out-brake its tyres`)
    assert.ok(distance < (entry * entry) / (2 * 3), `${model} brakes decisively`)
    // Holding the brake after standstill selects reverse instead of sticking.
    run(vehicle, 2, { thrust: -1, turn: 0 }, flat())
    assert.ok(vehicle.speed < -1, `${model} reverses`)
  }
})

test('rolling resistance slows a coasting vehicle and soft ground slows it more', () => {
  const coast = (drag) => {
    const vehicle = new LandVehicle('f150')
    vehicle.place(0, 0, 0)
    run(vehicle, 12, { thrust: 1, turn: 0 }, flat(0.8, drag))
    const before = vehicle.speed
    run(vehicle, 3, { thrust: 0, turn: 0 }, flat(0.8, drag))
    return before - vehicle.speed
  }
  assert.ok(coast(0.04) > 0.5)
  assert.ok(coast(0.14) > coast(0.04) + 0.5)
})

test('gravity slows a climb, speeds a descent and a parking brake holds a stopped vehicle', () => {
  const ramp = { height: (_x, z) => -0.15 * z, grip: () => 0.8, drag: () => 0.04 }
  const attempt = (heading) => {
    const vehicle = new LandVehicle('f150')
    vehicle.place(0, 0, heading)
    run(vehicle, 8, { thrust: 1, turn: 0 }, ramp)
    return vehicle
  }
  const up = attempt(0)
  const down = attempt(Math.PI)
  assert.ok(up.speed < down.speed - 4, `uphill ${up.speed} downhill ${down.speed}`)
  assert.ok(up.pitch > 0.1 && down.pitch < -0.1, 'body tilts with the slope')

  const hill = { height: (_x, z) => -0.3 * z, grip: () => 0.8, drag: () => 0.03 }
  const parked = new LandVehicle('f150')
  parked.place(0, 0, 0)
  run(parked, 4, { thrust: 0, turn: 0 }, hill)
  assert.ok(Math.abs(parked.speed) < 1, `parked vehicle holds, speed ${parked.speed}`)
})

test('cornering is limited by grip: a slippery surface understeers and slides', () => {
  const corner = (grip) => {
    const vehicle = new LandVehicle('f150')
    vehicle.place(0, 0, 0)
    run(vehicle, 8, { thrust: 1, turn: 0 }, flat(0.86))
    run(vehicle, 1.5, { thrust: 0, turn: 1 }, flat(grip))
    return vehicle
  }
  const dry = corner(0.86)
  const icy = corner(0.25)
  assert.ok(dry.yawRate > icy.yawRate * 4, `yaw dry ${dry.yawRate} icy ${icy.yawRate}`)
  // On ice the front tyres cannot turn the car: it keeps going straight.
  assert.ok(icy.heading < dry.heading / 3, `heading dry ${dry.heading} icy ${icy.heading}`)
  assert.ok(icy.speed > dry.speed, 'cornering scrubs speed only where the tyres can bite')
  // Turning right at speed rolls the body to the outside (left side down) and
  // the car drifts to the outside of the corner.
  assert.ok(dry.roll > 0.03)
  assert.ok(dry.lateral < -0.5, `dry lateral ${dry.lateral}`)
})

test('tracked vehicles pivot on the spot while wheeled ones need forward motion', () => {
  const tank = new LandVehicle('m2-bradley')
  tank.place(0, 0, 0)
  run(tank, 2, { thrust: 0, turn: 1 }, flat())
  assert.ok(tank.yawRate > 0.5 && tank.heading > 0.8, `heading ${tank.heading}`)
  assert.ok(Math.abs(tank.speed) < 0.2)
  assert.ok(tank.odometerLeft > tank.odometerRight + 0.5 - 1e-6 || tank.odometerLeft - tank.odometerRight > 0.5)

  const truck = new LandVehicle('f150')
  truck.place(0, 0, 0)
  run(truck, 2, { thrust: 0, turn: 1 }, flat())
  assert.ok(Math.abs(truck.yawRate) < 0.05 && Math.abs(truck.heading) < 0.1)
})

test('suspension absorbs a drop, stays above the bump stop and settles', () => {
  const vehicle = new LandVehicle('f150')
  vehicle.place(0, 0, 0)
  vehicle.step(dt, { thrust: 0, turn: 0 }, flat())
  vehicle.position.y = 1.2
  let lowest = Infinity
  for (let i = 0; i < 180; i++) {
    vehicle.step(dt, { thrust: 0, turn: 0 }, flat())
    lowest = Math.min(lowest, vehicle.position.y)
    for (const travel of vehicle.wheelUp) assert.ok(travel >= -0.22 && travel <= 0.3)
  }
  assert.ok(lowest > -0.3, `bottomed out at ${lowest}`)
  assert.ok(Math.abs(vehicle.position.y) < 0.02 && Math.abs(vehicle.pitch) < 0.01)
  assert.ok(vehicle.load > 0.9 && vehicle.load < 1.1)
})

test('vehicles rest on the raised trail deck and roll over its shoulder without sinking', () => {
  for (const model of Object.keys(landVehicleSpecs)) {
    const vehicle = new LandVehicle(model)
    vehicle.place(0, 0, 0)
    run(vehicle, 2, { thrust: 0, turn: 0 })
    assert.ok(Math.abs(vehicle.position.y - trailDeckHeight) < 0.02, `${model} rests on the trail deck at y=${vehicle.position.y}`)
    assert.ok(Math.abs(vehicle.pitch) < 0.01 && Math.abs(vehicle.roll) < 0.01, `${model} sits flat on the deck`)

    // Just off the road shoulder the deck drops away: the same vehicle must sit at floor level.
    vehicle.place(6.6, 0, 0)
    run(vehicle, 2, { thrust: 0, turn: 0 })
    assert.ok(Math.abs(vehicle.position.y - terrainHeight(6.6, 0)) < 0.05, `${model} rests at grass level y=${vehicle.position.y}`)
  }

  // Driving from the grass across the shoulder onto the trail climbs the ramp
  // smoothly: the vehicle stays close to the surface and never steps abruptly.
  const truck = new LandVehicle('f150')
  truck.place(-8, 0, Math.PI / 2)
  let worstRoll = 0
  let maxGap = 0
  let reachedRoad = false
  for (let i = 0; i < 150; i++) {
    truck.step(dt, { thrust: 1, turn: 0 })
    const surface = groundHeight(truck.position.x, truck.position.z)
    maxGap = Math.max(maxGap, Math.abs(truck.position.y - surface))
    worstRoll = Math.max(worstRoll, Math.abs(truck.roll))
    if (truck.position.x > trailHalfWidth) reachedRoad = true
  }
  assert.ok(reachedRoad, `truck reached x=${truck.position.x}`)
  assert.ok(worstRoll < 0.08, `shoulder roll ${worstRoll} rad stays gentle`)
  assert.ok(maxGap < 0.35, `suspension stayed within ${maxGap} m of the surface`)
  assert.ok(Math.abs(truck.position.y - groundHeight(truck.position.x, truck.position.z)) < 0.2)
})

test('a vehicle cannot drive through a tree: it stops, takes damage and reports the impact', () => {
  const tree = { x: 0, z: -60, r: 0.5 }
  const world = flat(0.86, 0.03, new ObstacleField([tree]))
  const truck = new LandVehicle('f150')
  truck.place(0, 0, 0)
  let nearest = Infinity
  run(truck, 12, (_t) => ({ thrust: 1, turn: 0 }), world)
  nearest = Math.min(nearest, truck.position.z)
  const { spec } = truck
  const frontCircle = truck.position.z - (spec.length / 2 - spec.radius)
  assert.ok(frontCircle >= tree.z + tree.r + spec.radius - 0.05, `front reached ${frontCircle}`)
  assert.ok(nearest > tree.z, 'centre never passes the trunk')
  assert.ok(truck.damage > 0.1, `damage ${truck.damage}`)
  assert.ok(truck.takeImpact() > 15)
  assert.equal(truck.takeImpact(), 0, 'impact is reported once')
  assert.ok(Math.abs(truck.speed) < 2)

  // Glancing along a trunk at low speed scrapes without hurting the vehicle.
  const crawler = new LandVehicle('f150')
  crawler.place(1.4, 0, 0)
  run(crawler, 5, { thrust: 0.2, turn: 0 }, flat(0.86, 0.03, new ObstacleField([{ x: 0, z: -4, r: 0.5 }])))
  assert.ok(crawler.damage < 0.01)
})

test('a heavy tracked vehicle takes far less crash damage than a pickup at the same speed', () => {
  const crash = (model) => {
    const vehicle = new LandVehicle(model)
    vehicle.place(0, 0, 0)
    vehicle.speed = 20
    run(vehicle, 3, { thrust: 0, turn: 0 }, flat(0.86, 0.03, new ObstacleField([{ x: 0, z: -30, r: 0.6 }])))
    return vehicle.damage
  }
  assert.ok(crash('f150') > crash('m2-bradley') * 2)
})

test('the full throttle-and-steer envelope stays finite and grounded on real terrain at the largest step', () => {
  for (const model of Object.keys(landVehicleSpecs)) {
    const vehicle = new LandVehicle(model)
    vehicle.place(30, 0, 0.7)
    for (let i = 0; i < 900; i++) {
      vehicle.step(0.1, { thrust: Math.sin(i / 7), turn: Math.cos(i / 5) })
      assert.ok([vehicle.position.x, vehicle.position.y, vehicle.position.z, vehicle.heading, vehicle.pitch, vehicle.roll].every(Number.isFinite), model)
      assert.ok(Math.abs(vehicle.speed) <= landVehicleSpecs[model].maxSpeed * 1.5, `${model} speed ${vehicle.speed}`)
    }
    assert.ok(Math.abs(vehicle.position.y - groundHeight(vehicle.position.x, vehicle.position.z)) < 1.5, model)
  }
})

test('the vehicle leaves the ground over a crest and lands again', () => {
  const crest = { height: (_x, z) => (z < -40 && z > -46 ? 1.2 - Math.abs(z + 43) * 0.4 : 0), grip: () => 0.8, drag: () => 0.04 }
  const vehicle = new LandVehicle('humvee')
  vehicle.place(0, 0, 0)
  let airborne = 0
  for (let i = 0; i < 60 * 8; i++) {
    vehicle.step(dt, { thrust: 1, turn: 0 }, crest)
    if (vehicle.load < 0.02) airborne++
  }
  assert.ok(airborne > 3, 'wheels lose contact over the crest')
  assert.ok(vehicle.load > 0.5, 'and the vehicle is back on the ground afterwards')
})
