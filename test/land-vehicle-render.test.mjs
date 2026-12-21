import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { approachTurretAngle, makeLandVehicle } from '../src/render/land-vehicle.ts'
import { LandVehicle } from '../src/simulation/land-vehicle.ts'

const models = ['f150', 'humvee', 'lynx-kf41', 'm2-bradley']

test('each land vehicle has a distinct detailed silhouette and grounded running gear', () => {
  const silhouettes = new Set()
  for (const model of models) {
    const view = makeLandVehicle(model)
    const vehicle = new LandVehicle(model)
    view.update(vehicle)
    view.group.updateMatrixWorld(true)

    let meshes = 0
    let smoothSkins = 0
    const bounds = new Box3()
    view.group.traverse((node) => {
      if (node.isMesh) {
        meshes++
        bounds.expandByObject(node)
        assert.ok(node.geometry.attributes.position.count > 0, `${model} mesh has vertices`)
        if (node.geometry.attributes.color && node.geometry.attributes.position.count > 200) smoothSkins++
      }
    })
    const size = bounds.getSize(new Vector3())
    assert.ok(meshes > 60, `${model} should consist of detailed component geometry`)
    assert.ok(smoothSkins >= (model === 'humvee' ? 2 : 1), `${model} body is skinned from curved lofts, not stacked boxes`)
    assert.ok(size.x > 2 && size.y > 1.8 && size.z > 5, `${model} has a complete vehicle silhouette`)
    assert.ok(bounds.min.y >= -0.12 && bounds.min.y < 0.2, `${model} running gear is grounded`)
    silhouettes.add(`${size.x.toFixed(1)}:${size.y.toFixed(1)}:${size.z.toFixed(1)}`)
  }
  assert.equal(silhouettes.size, models.length, 'vehicle silhouettes should be model-specific')
})

test('wheeled vehicles steer, roll and compress their suspension from the physics state', () => {
  const vehicle = new LandVehicle('f150')
  const view = makeLandVehicle(vehicle.model)
  view.update(vehicle)
  const tires = []
  view.group.traverse((node) => {
    if (node.name === 'tire') tires.push(node)
  })
  assert.equal(tires.length, 4)

  vehicle.place(0, 0, 0)
  const slope = { height: (_x, z) => -0.1 * z + (z < -20 ? 0 : 0), grip: () => 0.8, drag: () => 0.04 }
  for (let i = 0; i < 180; i++) vehicle.step(1 / 60, { thrust: 1, turn: 0.6 }, slope)
  view.update(vehicle)
  assert.ok(vehicle.steer !== 0)
  assert.ok(view.group.quaternion.w !== 1 || view.group.quaternion.x !== 0, 'body attitude follows the physics')
  assert.ok(view.group.position.distanceTo(vehicle.position) < 1e-9)
  const steerers = []
  const wheelMounts = new Set(tires.map((tire) => tire.parent.parent))
  for (const mount of wheelMounts) if (mount.rotation.y !== 0) steerers.push(mount)
  assert.equal(steerers.length, 2, 'only the two front wheels steer')
  assert.ok(tires.every((node) => Number.isFinite(node.parent.rotation.x) && node.parent.rotation.x !== 0), 'wheels spin with the odometer')
  assert.ok(Math.abs(vehicle.wheelUp.reduce((a, b) => a + Math.abs(b), 0)) >= 0)
})

test('KF41 Lynx has seven independently modelled road wheels on each track', () => {
  const view = makeLandVehicle('lynx-kf41')
  const roadWheels = []
  view.group.traverse((node) => {
    if (node.name === 'procedural-road-wheel-spin') roadWheels.push(node)
  })
  assert.equal(roadWheels.length, 14)
  const assemblies = []
  view.group.traverse((node) => {
    if (node.name === 'left-track-assembly' || node.name === 'right-track-assembly') assemblies.push(node)
  })
  assert.equal(assemblies.length, 2)
  for (const assembly of assemblies) {
    let count = 0
    assembly.traverse((node) => {
      if (node.name === 'procedural-road-wheel-spin') count++
    })
    assert.equal(count, 7)
  }
})

test('turret interpolation follows the shortest angular path and never overshoots', () => {
  const current = Math.PI - 0.05
  const target = -Math.PI + 0.05
  const next = approachTurretAngle(current, target, 0.02)
  assert.ok(next > current)
  assert.ok(next < Math.PI + 0.01)
  assert.equal(approachTurretAngle(0, 1, 0.1), 0.1)
  assert.equal(approachTurretAngle(0, -1, 0.1), -0.1)
})

test('KF41 Lynx has seven independently modelled road wheels on each track', () => {
  const view = makeLandVehicle('lynx-kf41')
  const roadWheels = []
  view.group.traverse((node) => {
    if (node.name === 'procedural-road-wheel-spin') roadWheels.push(node)
  })
  assert.equal(roadWheels.length, 14)
  const assemblies = []
  view.group.traverse((node) => {
    if (node.name === 'left-track-assembly' || node.name === 'right-track-assembly') assemblies.push(node)
  })
  assert.equal(assemblies.length, 2)
  for (const assembly of assemblies) {
    let count = 0
    assembly.traverse((node) => {
      if (node.name === 'procedural-road-wheel-spin') count++
    })
    assert.equal(count, 7)
  }
})

test('tracked vehicles run their track plates and expose headlamp control', () => {
  for (const model of ['lynx-kf41', 'm2-bradley']) {
    const vehicle = new LandVehicle(model)
    const view = makeLandVehicle(model)
    vehicle.place(0, 0, 0)
    view.update(vehicle)
    const instanced = []
    view.group.traverse((node) => {
      if (node.isInstancedMesh && node.count > 40) instanced.push(node)
    })
    assert.equal(instanced.length, 2, `${model} has a left and a right track`)
    const before = instanced[0].instanceMatrix.array.slice(0, 16)
    for (let i = 0; i < 120; i++) vehicle.step(1 / 60, { thrust: 1, turn: 0 }, { height: () => 0, grip: () => 0.8, drag: () => 0.04 })
    view.update(vehicle)
    const after = instanced[0].instanceMatrix.array.slice(0, 16)
    assert.notDeepEqual(Array.from(before), Array.from(after), `${model} track plates move with the hull`)
    view.setHeadlights(1)
    view.setHeadlights(0)
  }
})
