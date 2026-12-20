import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  LandVehicle,
  landVehicleGunSpecs,
  landVehicleSpecs,
  isLandVehicleModel,
} from '../src/simulation/land-vehicle.ts'

test('land vehicle catalog contains the requested forest vehicles', () => {
  assert.deepEqual(Object.keys(landVehicleSpecs), ['f150', 'humvee', 'bmp3', 'lynx-kf41', 'm2-bradley'])
  assert.equal(landVehicleSpecs.f150.armed, false)
  assert.ok(Object.entries(landVehicleSpecs).filter(([id]) => id !== 'f150').every(([, spec]) => spec.armed))
  assert.equal(isLandVehicleModel('lynx-kf41'), true)
  assert.equal(isLandVehicleModel('boat'), false)
  assert.equal(landVehicleGunSpecs.f150, undefined)
  for (const id of ['humvee', 'bmp3', 'lynx-kf41', 'm2-bradley']) {
    assert.equal(new LandVehicle(id).gun, landVehicleGunSpecs[id])
    assert.ok(landVehicleGunSpecs[id].range > 500 && landVehicleGunSpecs[id].rpm > 300)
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
