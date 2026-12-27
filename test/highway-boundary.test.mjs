import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crossesHighwayBarrier, highwayBarrierZ } from '../src/simulation/highway-boundary.ts'
import { trailCenterX } from '../src/simulation/terrain.ts'

test('highway barrier catches a normal crossing in either direction', () => {
  const northX = trailCenterX(highwayBarrierZ)
  const southX = trailCenterX(-highwayBarrierZ)
  assert.equal(crossesHighwayBarrier(northX, highwayBarrierZ - 20, northX, highwayBarrierZ + 30), true)
  assert.equal(crossesHighwayBarrier(southX, -highwayBarrierZ + 20, southX, -highwayBarrierZ - 30), true)
})

test('highway barrier catches a fast vehicle that crosses the whole barrier between frames', () => {
  const z0 = highwayBarrierZ - 20
  const z1 = highwayBarrierZ + 20
  const x0 = trailCenterX(z0)
  const x1 = trailCenterX(z1)
  assert.equal(crossesHighwayBarrier(x0, z0, x1, z1), true)
})

test('highway barrier does not block travel outside the road corridor', () => {
  const z0 = highwayBarrierZ - 20
  const z1 = highwayBarrierZ + 20
  assert.equal(crossesHighwayBarrier(trailCenterX(z0) + 15, z0, trailCenterX(z1) + 15, z1), false)
  assert.equal(crossesHighwayBarrier(0, 100, 0, 200), false)
})
