import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ObstacleField,
  forestSpecies,
  generateForestLayout,
  makeObstacleField,
} from '../src/simulation/forest-layout.ts'
import { groundHeight, surfaceDrag, surfaceGrip, trailBlend, trailCenterX } from '../src/simulation/terrain.ts'

test('forest layout is deterministic per seed and thinner in compact mode', () => {
  const a = generateForestLayout(1234)
  const b = generateForestLayout(1234)
  const c = generateForestLayout(4321)
  assert.deepEqual(a.trees.slice(0, 20), b.trees.slice(0, 20))
  assert.equal(a.trees.length, b.trees.length)
  assert.notDeepEqual(a.trees.slice(0, 5), c.trees.slice(0, 5))
  const compact = generateForestLayout(1234, true)
  assert.ok(compact.trees.length < a.trees.length * 0.6)
  assert.ok(a.trees.length > 500, 'a dense forest')
  assert.ok(a.trees.some((tree) => Math.abs(tree.x) > 800), 'far field extends well beyond the initial trail')
  assert.ok(a.trees.some((tree) => Math.abs(tree.z) > 1500), 'forest continues beyond the old z boundary')
  const presets = new Set(forestSpecies.map((s) => s.preset))
  for (const tree of a.trees) {
    assert.ok(presets.has(tree.preset))
    assert.ok(Number.isFinite(tree.x + tree.y + tree.z) && tree.radius > 0.2 && tree.radius < 1)
    assert.equal(tree.y, groundHeight(tree.x, tree.z))
  }
})

test('the trail stays clear of trunks and every solid obstacle is registered for collision', () => {
  const layout = generateForestLayout(0x51f0e57)
  const field = makeObstacleField(layout)
  for (let z = -480; z <= 480; z += 4) {
    assert.equal(field.blocked(trailCenterX(z), z, 1.3), false, `trail blocked at z=${z}`)
  }
  for (const tree of layout.trees) assert.ok(Math.abs(tree.x - trailCenterX(tree.z)) >= 6, 'no trunk on the road')
  const solidRocks = layout.rocks.filter((rock) => rock.solid).length
  assert.equal(layout.obstacles.length, layout.trees.length + solidRocks)
  for (const tree of layout.trees.slice(0, 40)) assert.ok(field.blocked(tree.x, tree.z, 0))
  assert.ok(layout.rocks.some((rock) => !rock.solid), 'small stones are passable')
})

test('obstacle field finds neighbours, blockage and clear line of sight', () => {
  const field = new ObstacleField([
    { x: 10, z: 0, r: 1 },
    { x: -40, z: 30, r: 0.5 },
  ])
  const seen = []
  field.near(10.5, 0.5, 2, (o) => seen.push(o))
  assert.equal(seen.length, 1)
  assert.equal(field.blocked(10, 1.8, 1), true)
  assert.equal(field.blocked(10, 3, 1), false)
  assert.equal(field.blocked(-40, 30.2, 0), true)
  assert.equal(field.clearFraction(0, 0, 0, 20, 0.5), 1)
  const fraction = field.clearFraction(0, 0, 20, 0, 0.5)
  assert.ok(fraction > 0.3 && fraction < 0.5, `line of sight stops before the trunk: ${fraction}`)
  assert.equal(field.clearFraction(3, 3, 3, 3), 1)
  // Negative coordinates and distant cells hash without collisions.
  const wide = new ObstacleField([
    { x: -3000, z: -3000, r: 1 },
    { x: 3000, z: 3000, r: 1 },
  ])
  assert.equal(wide.blocked(-3000, -3000), true)
  assert.equal(wide.blocked(3000, -3000), false)
})

test('surface friction and rolling resistance favour the trail over the forest floor', () => {
  assert.equal(trailBlend(0, 0), 1)
  assert.equal(trailBlend(20, 0), 0)
  for (let z = -300; z <= 300; z += 60) {
    const cx = trailCenterX(z)
    assert.ok(surfaceGrip(cx, z) > surfaceGrip(cx + 30, z))
    assert.ok(surfaceDrag(cx, z) < surfaceDrag(cx + 30, z))
    assert.ok(surfaceGrip(cx + 30, z) > 0.3 && surfaceGrip(cx, z) < 1)
  }
  let soft = Infinity
  let firm = -Infinity
  for (let x = 10; x < 120; x += 7) {
    for (let z = -200; z < 200; z += 9) {
      soft = Math.min(soft, surfaceGrip(x, z))
      firm = Math.max(firm, surfaceGrip(x, z))
    }
  }
  assert.ok(firm - soft > 0.08, 'mud patches are noticeably slippery')
})
