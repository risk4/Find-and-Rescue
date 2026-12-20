import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { makeLandVehicle } from '../src/render/land-vehicle.ts'
import { LandVehicle } from '../src/simulation/land-vehicle.ts'

const models = ['f150', 'humvee', 'bmp3', 'lynx-kf41', 'm2-bradley']

test('each land vehicle has a distinct detailed silhouette and grounded running gear', () => {
  const silhouettes = new Set()
  for (const model of models) {
    const view = makeLandVehicle(model)
    const vehicle = new LandVehicle(model)
    view.update(vehicle)
    view.group.updateMatrixWorld(true)

    let meshes = 0
    const bounds = new Box3()
    view.group.traverse((node) => {
      if (node.isMesh) {
        meshes++
        bounds.expandByObject(node)
        assert.ok(node.geometry.attributes.position.count > 0, `${model} mesh has vertices`)
      }
    })
    const size = bounds.getSize(new Vector3())
    assert.ok(meshes > 120, `${model} should consist of detailed component geometry`)
    assert.ok(size.x > 2 && size.y > 1.8 && size.z > 5, `${model} has a complete vehicle silhouette`)
    assert.ok(bounds.min.y >= -0.12 && bounds.min.y < 0.2, `${model} running gear is grounded`)
    silhouettes.add(`${size.x.toFixed(1)}:${size.y.toFixed(1)}:${size.z.toFixed(1)}`)
  }
  assert.equal(silhouettes.size, models.length, 'vehicle silhouettes should be model-specific')
})

test('land vehicle renderer updates suspension attitude and rolling wheel components', () => {
  const vehicle = new LandVehicle('f150')
  const view = makeLandVehicle(vehicle.model)
  view.update(vehicle)
  const wheels = []
  view.group.traverse((node) => {
    if (node.name === 'tire') wheels.push(node)
  })
  assert.equal(wheels.length, 4)
  vehicle.position.x = 0
  vehicle.position.z = 0
  view.update(vehicle)
  vehicle.position.x = 40
  vehicle.position.z = -1
  view.update(vehicle)
  assert.ok(Number.isFinite(view.group.position.y))
  assert.ok(view.group.rotation.x !== 0 || view.group.rotation.z !== 0)
  assert.ok(wheels.every((node) => Number.isFinite(node.rotation.x)))
})
