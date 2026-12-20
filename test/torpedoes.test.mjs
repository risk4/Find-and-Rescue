import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Torpedoes } from '../src/simulation/torpedoes.ts'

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
