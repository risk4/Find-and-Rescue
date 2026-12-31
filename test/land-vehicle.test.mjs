import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import {
  LandVehicle,
  landVehicleGunSpecs,
  landVehicleSecondaryGuns,
  landVehicleSpecs,
  landVehicleTowSpecs,
  landVehicleTurrets,
  isLandVehicleModel,
  stepTowMissiles,
} from '../src/simulation/land-vehicle.ts'
import { Gun } from '../src/simulation/guns.ts'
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

test('Turret rings slew stably onto a target hovering close overhead', () => {
  for (const id of ['humvee', 'lynx-kf41', 'm2-bradley']) {
    const vehicle = new LandVehicle(id)
    vehicle.place(0, 0, 0)
    vehicle.step(dt, { thrust: 0, turn: 0 }, flat())
    const turret = vehicle.turret
    const pivot = vehicle.local(new Vector3(), ...turret.pivot)
    // Rhamph attack position directly behind the ring, a few metres away:
    // aiming at the target itself converges where a muzzle-relative bearing would not.
    let error = vehicle.traverseTurretToward(pivot.x, pivot.z + 3.3, dt)
    for (let i = 0; i < 300 && Math.abs(error) > 1e-9; i++) {
      error = vehicle.traverseTurretToward(pivot.x, pivot.z + 3.3, dt)
    }
    assert.ok(Math.abs(error) < 1e-9, `${id} ring settles on the target bearing`)
    assert.ok(Math.abs(Math.abs(vehicle.turretYaw) - Math.PI) < 1e-6, `${id} ring faces a target 3.3 m behind`)
    // A target straight over the ring has no horizontal bearing: hold yaw and report ready.
    const yaw = vehicle.turretYaw
    assert.equal(vehicle.traverseTurretToward(pivot.x, pivot.z, dt), 0)
    assert.equal(vehicle.turretYaw, yaw)
  }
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
    assert.ok(turret.arc.raised >= Math.PI / 2 - 1e-9, `${id} turret elevates straight up for overhead flyers`)
    assert.ok(turret.arc.depressed <= -Math.PI / 2 + 1e-9, `${id} turret depresses to engage dives underneath`)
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

test('only the M2 Bradley carries the coaxial M240C and twin BGM-71 TOW launcher', () => {
  const coax = landVehicleSecondaryGuns['m2-bradley']
  const tow = landVehicleTowSpecs['m2-bradley']
  assert.ok(coax, 'Bradley has a coaxial machine gun')
  assert.ok(tow, 'Bradley has a TOW launcher')
  for (const id of ['f150', 'humvee', 'lynx-kf41']) {
    assert.equal(landVehicleSecondaryGuns[id], undefined, `${id} has no coaxial gun`)
    assert.equal(landVehicleTowSpecs[id], undefined, `${id} has no TOW launcher`)
    const vehicle = new LandVehicle(id)
    assert.equal(vehicle.secondaryGun, undefined)
    assert.equal(vehicle.tow, undefined)
    assert.equal(vehicle.towLauncherState, undefined)
  }
  // M240C 7.62 mm coaxial: 800-round ready belt, 650 rpm, 6 s reload.
  assert.equal(coax.name, 'M240C 7.62 mm')
  assert.match(coax.caliber, /7\.62/)
  assert.equal(coax.magazine, 800)
  assert.equal(coax.reload, 6)
  assert.equal(coax.rpm, 650)
  assert.equal(coax.speed, 853)
  assert.equal(coax.range, 900)
  assert.ok(coax.muzzle[0] > 0 && coax.muzzle[0] < 1, 'coaxial muzzle sits right of the main gun')
  assert.ok(coax.muzzle[2] < -1, 'coaxial muzzle protrudes from the mantlet')
  assert.ok(coax.casing.port[1] < coax.muzzle[1], 'cases eject below the bore')
  // Twin BGM-71 TOW: two ready missiles, 12 s reload, 1.2 s between launches.
  assert.equal(tow.name, 'BGM-71 TOW')
  assert.match(tow.caliber, /152 mm HEAT/)
  assert.equal(tow.magazine, 2)
  assert.equal(tow.reload, 12)
  assert.equal(tow.cooldown, 1.2)
  assert.equal(tow.speed, 300)
  assert.equal(tow.range, 900)
  assert.equal(tow.damage, 250)
  assert.ok(tow.muzzle[0] < 0, 'launcher sits on the turret left side')
  assert.ok(tow.direction[2] < -0.9, 'launcher faces forward')

  const bradley = new LandVehicle('m2-bradley')
  assert.equal(bradley.secondaryGun, coax)
  assert.equal(bradley.tow, tow)
  assert.deepEqual(bradley.towLauncherState, { missiles: 2, cooldownRemaining: 0, reloadRemaining: 0 })
})

test('the M240C fires at its belt-fed cadence from the coaxial port and reloads', () => {
  const bradley = new LandVehicle('m2-bradley')
  bradley.place(0, 0, 0)
  bradley.step(dt, { thrust: 0, turn: 0 }, flat())
  const spec = bradley.secondaryGun
  const gun = new Gun(spec)
  const mount = {
    get attitude() {
      return bradley.attitude
    },
    get velocity() {
      return bradley.velocity
    },
    local(out, x, y, z) {
      return bradley.turretLocal(out, x, y, z)
    },
  }
  const tracers = []
  const casings = []
  let fired = 0
  for (let i = 0; i < 60; i++) fired += gun.update(dt, mount, true, tracers, casings)
  assert.ok(fired >= 9 && fired <= 12, `650 rpm gives about 11 rounds in one second, got ${fired}`)
  assert.equal(gun.rounds, 800 - fired)
  assert.equal(tracers.length, fired)
  assert.equal(casings.length, fired)
  assert.ok(Math.abs(gun.muzzle.x - spec.muzzle[0]) < 1e-6)
  assert.ok(Math.abs(gun.muzzle.y - spec.muzzle[1]) < 1e-6)
  assert.ok(Math.abs(gun.muzzle.z - spec.muzzle[2]) < 1e-6)
  assert.equal(tracers[0].damage, 1 + Math.round(spec.tone * 3))
  assert.ok(Math.abs(Math.hypot(tracers[0].vx, tracers[0].vy, tracers[0].vz) - spec.speed) < 1e-6)

  // Hold the trigger until the belt empties; the gun then reloads for 6 s.
  let guard = 0
  while (!gun.reloading && guard < 10000) {
    gun.update(dt, mount, true, tracers, casings)
    guard++
  }
  assert.ok(gun.reloading, 'empty belt starts reloading')
  assert.ok(Math.abs(gun.reloadRemaining - 6) < 1e-9)
  for (let i = 0; i < 300; i++) gun.update(dt, mount, true, tracers, casings)
  assert.equal(gun.reloading, true)
  assert.ok(Math.abs(gun.reloadRemaining - 1) < 1e-9)
  assert.equal(gun.rounds, 0, 'trigger held on an empty belt fires nothing')
  for (let i = 0; i < 70; i++) gun.update(dt, mount, false, tracers, casings)
  assert.equal(gun.reloading, false)
  assert.equal(gun.rounds, 800, 'reloaded to a full belt')
  assert.equal(gun.update(dt, mount, true, tracers, casings), 1, 'fresh belt fires immediately')
  assert.equal(gun.rounds, 799)
})

test('Bradley twin TOW launcher fires, cools down, empties and reloads from stowage', () => {
  const bradley = new LandVehicle('m2-bradley')
  bradley.place(0, 0, 0)
  bradley.step(dt, { thrust: 0, turn: 0 }, flat())
  const mount = {
    local(out, x, y, z) {
      return bradley.turretLocal(out, x, y, z)
    },
  }
  const spec = bradley.tow
  const state = bradley.towLauncherState
  assert.ok(spec && state)
  assert.equal(spec.muzzles?.length, 2, 'the Bradley TOW launcher has twin launch tubes')
  assert.deepEqual(spec.muzzles[0], spec.muzzle, 'the primary muzzle is the first launch tube')
  assert.ok(spec.muzzles[1][0] > spec.muzzles[0][0], 'the second tube sits beside the first')
  assert.ok(spec.muzzles[1][1] > 2.8 && spec.muzzles[1][2] < 0, 'the tubes sit high on the turret front')

  const first = bradley.fireTow(mount, 11, 60, 2.5, -120)
  assert.ok(first, 'first missile launches')
  assert.equal(first.id, 11)
  assert.equal(first.damage, spec.damage)
  assert.ok(Math.abs(first.x - spec.muzzle[0]) < 1e-6)
  assert.ok(Math.abs(first.y - spec.muzzle[1]) < 1e-6)
  assert.ok(Math.abs(first.z - spec.muzzle[2]) < 1e-6)
  assert.ok(Math.abs(Math.hypot(first.vx, first.vy, first.vz) - spec.speed) < 1e-6)
  assert.ok(first.vz < -290, 'missile leaves the forward-facing launcher')
  assert.ok(Math.abs(first.life - spec.range / spec.speed) < 1e-9)
  assert.deepEqual([first.targetX, first.targetY, first.targetZ], [60, 2.5, -120])
  assert.equal(state.missiles, 1)
  assert.equal(state.cooldownRemaining, spec.cooldown)
  assert.equal(state.reloadRemaining, 0)

  // The second tube is on cooldown right after the first launch.
  assert.equal(bradley.fireTow(mount, 12, 50, 2, -90), null)
  bradley.updateSecondaryWeapons(spec.cooldown - 0.05)
  assert.equal(bradley.fireTow(mount, 12, 50, 2, -90), null)
  bradley.updateSecondaryWeapons(0.06)
  assert.equal(state.cooldownRemaining, 0)

  // Rotating the turret swings the launcher and its missile launch point,
  // and the missile leaves along the tube's new bearing rather than world -Z.
  bradley.turretYaw = Math.PI / 2
  const second = bradley.fireTow(mount, 12, 50, 2, -90)
  assert.ok(second, 'second tube fires after the cooldown')
  const expectedSecond = mount.local(new Vector3(), ...spec.muzzles[1])
  assert.ok(Math.abs(second.x - expectedSecond.x) < 1e-6, `second tube x=${second.x}`)
  assert.ok(Math.abs(second.y - expectedSecond.y) < 1e-6, `second tube y=${second.y}`)
  assert.ok(Math.abs(second.z - expectedSecond.z) < 1e-6, `second tube z=${second.z}`)
  assert.ok(second.x > 0.7, `turret traverse moves the launcher to x=${second.x}`)
  assert.ok(second.vx > 290 && Math.abs(second.vz) < 10, `launch velocity follows turret, got ${second.vx}, ${second.vz}`)
  assert.equal(state.missiles, 0)
  assert.equal(state.reloadRemaining, spec.reload)

  // The empty launcher cannot fire while reloading, then refills both tubes.
  assert.equal(bradley.fireTow(mount, 13, 0, 0, 0), null)
  bradley.updateSecondaryWeapons(spec.reload - 0.1)
  assert.ok(Math.abs(state.reloadRemaining - 0.1) < 1e-9)
  assert.equal(state.missiles, 0)
  assert.equal(bradley.fireTow(mount, 13, 0, 0, 0), null)
  bradley.updateSecondaryWeapons(0.11)
  assert.equal(state.reloadRemaining, 0)
  assert.equal(state.missiles, 2)
  assert.ok(bradley.fireTow(mount, 14, 0, 0, 0), 'reloaded launcher fires again')

  // A rotated hull carries the launcher and its launch velocity with it.
  const turned = new LandVehicle('m2-bradley')
  turned.place(0, 0, Math.PI / 2)
  turned.step(dt, { thrust: 0, turn: 0 }, flat())
  const turnedMissile = turned.fireTow(
    { local: (out, x, y, z) => turned.turretLocal(out, x, y, z) },
    15,
    100,
    2,
    0,
  )
  assert.ok(turnedMissile, 'turned Bradley fires')
  assert.ok(turnedMissile.vx > 290 && Math.abs(turnedMissile.vz) < 10, `launch velocity follows hull, got ${turnedMissile.vx}, ${turnedMissile.vz}`)

  // Non-Bradley vehicles have no launcher to fire or advance.
  const humvee = new LandVehicle('humvee')
  humvee.updateSecondaryWeapons(1)
  assert.equal(humvee.fireTow(mount, 1, 0, 0, -10), null)
})

test('TOW missiles home onto a locked threat with a capped turn rate and apply warhead damage', () => {
  const makeMissile = (overrides) => ({
    id: 7,
    x: 0,
    y: 2.2,
    z: 0,
    vx: 0,
    vy: -6,
    vz: -300,
    age: 0,
    life: 3,
    damage: 250,
    targetX: 0,
    targetY: 2.2,
    targetZ: -100,
    ...overrides,
  })
  const target = (x = 30, z = -80, radius = 1.3, vx = 0) => [{ id: 7, x, y: 2.2, z, radius, vx }]

  // A hard right-hand target cannot snap the missile around in one step.
  const turning = [makeMissile({ targetX: 80, targetY: 2.2, targetZ: 0 })]
  assert.equal(stepTowMissiles(turning, dt, target(80, 0), () => 0), 1)
  const missile = turning[0]
  assert.ok(missile.vx > 0 && missile.vx < 40, `capped lateral turn, vx=${missile.vx}`)
  assert.ok(missile.vz < -290, 'the missile mostly keeps its forward momentum')

  // Off-axis locked target is intercepted while the target updates its position.
  const shots = [makeMissile()]
  const impacts = []
  let targetX = 30
  for (let i = 0; i < 600 && shots.length > 0; i++) {
    targetX -= 0.02
    stepTowMissiles(shots, dt, target(targetX, -80, 1.3, -1.2), () => 0, (impact) => impacts.push(impact))
  }
  assert.equal(shots.length, 0, 'missile resolved')
  assert.equal(impacts.length, 1)
  assert.equal(impacts[0].hit, true)
  assert.equal(impacts[0].targetId, 7)
  assert.equal(impacts[0].damage, 250)
  assert.ok(impacts[0].z < -40, 'hit occurred downrange near the target')

  // Without a target in flight the missile dives and explodes on the ground.
  const groundShots = [makeMissile({ id: 0, x: 0, y: 1, z: 0, vx: 0, vy: -80, vz: 0, targetY: -100 })]
  const groundHits = []
  stepTowMissiles(groundShots, dt, [], () => 0, (impact) => groundHits.push(impact))
  assert.equal(groundShots.length, 0)
  assert.equal(groundHits[0].hit, false)
  assert.equal(groundHits[0].y, 0)

  // A fast frame step can cover more ground than a small threat is wide;
  // the swept segment must still catch a pass-through hit.
  const fast = [makeMissile({ id: 7, y: 2.2, vy: 0, targetX: 0, targetY: 2.2, targetZ: -2 })]
  const fastHits = []
  stepTowMissiles(fast, 1 / 30, [{ id: 7, x: 0, y: 2.2, z: -2, radius: 0.9 }], () => -100, (impact) => fastHits.push(impact))
  assert.equal(fast.length, 0, 'swept hit removes the missile')
  assert.equal(fastHits.length, 1)
  assert.equal(fastHits[0].hit, true)
  assert.ok(fastHits[0].z > -3.5 && fastHits[0].z <= -0.49, `impact lies on the swept segment, z=${fastHits[0].z}`)

  // A missile that misses or outlives its fuel burns out at its flight limit.
  const expired = [makeMissile({ id: 0, x: 0, y: 500, z: 0, vx: 0, vy: 0, vz: -300, life: 0.02, targetY: 500, targetZ: -1000 })]
  const expiries = []
  stepTowMissiles(expired, 0.05, [], () => 0, (impact) => expiries.push(impact))
  assert.equal(expired.length, 0)
  assert.equal(expiries[0].hit, false)
  assert.ok(expiries[0].z < -10)

  // A live missile stays pooled and non-positive steps do nothing.
  const live = [makeMissile()]
  assert.equal(stepTowMissiles(live, 0, target(30), () => 0), 0)
  assert.equal(stepTowMissiles(live, -1, target(30), () => 0), 0)
  assert.equal(live.length, 1)
  assert.equal(stepTowMissiles(live, dt, target(30), () => 0), 1)
  assert.equal(live.length, 1)
  assert.ok(live[0].age > 0)
})
