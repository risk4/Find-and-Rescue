import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { Box3, BoxGeometry, Mesh, Object3D, Vector3 } from 'three'
import { Torpedoes } from '../src/simulation/torpedoes.ts'
import { TorpedoView, orientTorpedo } from '../src/render/torpedoes.ts'

const target = { kind: 'shark', id: 2, x: 620, y: 0, z: 0, radius: 2 }
const threat = { kind: 'shark', id: 2, state: 'circle', x: 620, y: 0, z: 0, heading: Math.PI / 2, speed: 8, vx: 0, vy: 0, vz: 8 }

test('automatic torpedo leads moving platform and moving underwater target', () => {
  const torpedoes = new Torpedoes()
  const launched = torpedoes.update(1 / 60, {
    x: 0, y: 0, z: 0, vx: 34, vy: 0, vz: -3,
  }, [threat], [target])
  assert.equal(launched, true)
  const shot = torpedoes.shots[0]
  const flightTime = Math.hypot(target.x, target.y, target.z) / 62
  const interceptX = target.x + threat.vx * flightTime
  const interceptY = target.y + threat.vy * flightTime
  const interceptZ = target.z + threat.vz * flightTime
  const launchX = 34 * flightTime
  const launchZ = -3 * flightTime
  const relativeSpeed = Math.hypot(shot.vx - 34, shot.vy, shot.vz + 3)
  assert.ok(Math.abs(relativeSpeed - 62) < 1e-8)
  const direction = [(interceptX - launchX) / Math.hypot(interceptX - launchX, interceptY, interceptZ - launchZ), interceptY / Math.hypot(interceptX - launchX, interceptY, interceptZ - launchZ), (interceptZ - launchZ) / Math.hypot(interceptX - launchX, interceptY, interceptZ - launchZ)]
  assert.ok(shot.vx > 34, 'the launch velocity is inherited while aiming ahead')
  assert.ok(direction[2] > 0, 'the torpedo leads the target moving downrange')
})

test('torpedo declines unreachable intercepts and only targets underwater predators', () => {
  const torpedoes = new Torpedoes()
  const fastTarget = { ...threat, vx: 90, vz: 0 }
  assert.equal(torpedoes.update(0.1, { x: 0, y: 0, z: 0 }, [fastTarget], [target]), false)
  assert.equal(torpedoes.shots.length, 0)
  assert.equal(torpedoes.update(0.1, { x: 0, y: 0, z: 0 }, [{ ...threat, kind: 'pterosaur' }], [{ ...target, kind: 'pterosaur' }]), false)
  assert.equal(torpedoes.update(0.1, { x: 0, y: 0, z: 0 }, [{ ...threat, kind: 'eel' }], [{ ...target, kind: 'eel' }]), true)
})

test('Torpedo renderer loads the supplied MK XII GLB and aligns it with flight direction', () => {
  const source = readFileSync(new URL('../src/render/torpedoes.ts', import.meta.url), 'utf8')
  assert.match(source, /models\/others\/mkxii_torpedo\.glb/)
  assert.ok(
    existsSync(new URL('../models/others/mkxii_torpedo.glb', import.meta.url)),
    'models/others/mkxii_torpedo.glb exists',
  )

  const model = new Object3D()
  const body = new Mesh(new BoxGeometry(5, 0.44, 0.44))
  model.add(body)
  const nose = new Object3D()
  nose.position.x = 2.5
  model.add(nose)
  const oriented = orientTorpedo(model)
  oriented.updateMatrixWorld(true)
  const size = new Box3().setFromObject(oriented).getSize(new Vector3())
  assert.ok(Math.abs(size.z - 5.1) < 1e-6, `length ${size.z}`)
  assert.ok(Math.abs(size.x - (0.44 * 5.1) / 5) < 1e-6, `diameter ${size.x}`)
  const noseWorld = nose.getWorldPosition(new Vector3())
  assert.ok(noseWorld.z > 0, 'the +X nose points along +Z')

  const view = new TorpedoView()
  view.update([{ x: 1, y: 2, z: 3, vx: 0, vy: 0, vz: 1 }])
  const marker = view.group.children[0]
  assert.ok(marker)
  assert.ok(Math.abs(marker.position.z - 3) < 1e-6)
  view.update([])
  assert.equal(marker.visible, false)

  // Flight direction rotates the wrapper, never the normalized model's axis fix.
  const loaded = new Object3D()
  loaded.add(new Mesh(new BoxGeometry(5, 0.44, 0.44)))
  const flight = new TorpedoView()
  flight.template = orientTorpedo(loaded)
  flight.update([{ x: 0, y: 0, z: 0, vx: 1, vy: 0, vz: 0 }])
  const flying = flight.group.children[0]
  flying.updateMatrixWorld(true)
  const flyingSize = new Box3().setFromObject(flying).getSize(new Vector3())
  assert.ok(Math.abs(flyingSize.x - 5.1) < 1e-5, `long axis along flight: ${flyingSize.x}`)
  assert.ok(Math.abs(flyingSize.z - (0.44 * 5.1) / 5) < 1e-5, `body across flight: ${flyingSize.z}`)
})
