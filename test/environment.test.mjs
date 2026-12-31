import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialEnvironment } from '../src/simulation/environment.ts'
import { initialForestThreatMode, initialLandVehicle } from '../src/simulation/controls.ts'

test('environment URL option selects the requested isolated environment', () => {
  assert.equal(initialEnvironment(new URLSearchParams('environment=forest')), 'forest')
  assert.equal(initialEnvironment(new URLSearchParams('environment=sea')), 'sea')
  assert.equal(initialEnvironment(new URLSearchParams('environment=unknown')), 'sea')
  assert.equal(initialEnvironment(new URLSearchParams()), 'sea')
})

test('forest vehicle URL option selects a land vehicle and rejects unknown ids', () => {
  assert.equal(initialLandVehicle(new URLSearchParams('vehicle=humvee')), 'humvee')
  assert.equal(initialLandVehicle(new URLSearchParams('vehicle=bmp3')), 'f150')
  assert.equal(initialLandVehicle(new URLSearchParams('vehicle=lynx-kf41')), 'lynx-kf41')
  assert.equal(initialLandVehicle(new URLSearchParams('vehicle=m2-bradley')), 'm2-bradley')
  // Without a valid override the default F-150 is used, even with no storage.
  assert.equal(initialLandVehicle(new URLSearchParams()), 'f150')
  assert.equal(initialLandVehicle(new URLSearchParams('vehicle=boat')), 'f150')
})

test('forest threat mode URL option picks creatures, combat vehicles or a mix', () => {
  assert.equal(initialForestThreatMode(new URLSearchParams('forestThreats=creature')), 'creature')
  assert.equal(initialForestThreatMode(new URLSearchParams('forestThreats=vehicle')), 'vehicle')
  assert.equal(initialForestThreatMode(new URLSearchParams('forestThreats=mixed')), 'mixed')
  // Unknown values fall back to the creature roster.
  assert.equal(initialForestThreatMode(new URLSearchParams('forestThreats=zombies')), 'creature')
  assert.equal(initialForestThreatMode(new URLSearchParams()), 'creature')
})
