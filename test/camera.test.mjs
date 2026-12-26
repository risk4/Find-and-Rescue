import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Quaternion, Vector3 } from 'three'
import { Chase } from '../src/simulation/camera.ts'
import { Vessel } from '../src/simulation/vessel.ts'
import { LandVehicle } from '../src/simulation/land-vehicle.ts'

test('POV camera sits at the helm and looks forward along the craft heading', () => {
  const camera = new Chase()
  camera.setCraft('boat', 'rescue')
  camera.resize(16 / 9)
  const vessel = new Vessel('rescue')
  vessel.position.set(12, 1.5, -4)
  vessel.heading = Math.PI / 2
  vessel.attitude.setFromAxisAngle(new Vector3(0, 1, 0), -vessel.heading)

  assert.equal(camera.cameraMode, 'chase')
  assert.equal(camera.toggleMode(), 'pov')
  assert.equal(camera.isPov, true)
  camera.update(vessel, null, 1 / 60)

  const eye = new Vector3(0, 3.12, -2.45).applyQuaternion(vessel.attitude).add(vessel.position)
  assert.ok(camera.camera.position.distanceTo(eye) < 1e-6)
  const forward = new Vector3(0, 0, -1).applyQuaternion(camera.camera.quaternion)
  const heading = new Vector3(Math.sin(vessel.heading), 0, -Math.cos(vessel.heading))
  assert.ok(forward.dot(heading) > 0.9999)

  camera.zoom(-1)
  const zoom = camera.zoomRatio
  assert.ok(zoom > 0.8)
  camera.pan(120, -60)
  for (let i = 0; i < 90; i++) camera.update(vessel, null, 1 / 60)
  const turned = new Vector3(0, 0, -1).applyQuaternion(camera.camera.quaternion)
  assert.ok(turned.dot(heading) < 0.9, 'dragging turns the POV view away from the bow')

  camera.reset()
  camera.update(vessel, null, 1 / 60)
  const recentered = new Vector3(0, 0, -1).applyQuaternion(camera.camera.quaternion)
  assert.ok(recentered.dot(heading) > 0.9999, 'reset recenters the POV view')
  assert.ok(Math.abs(camera.zoomRatio - zoom) < 1e-12, 'POV recenter keeps the chosen zoom')

  assert.equal(camera.toggleMode(), 'chase')
  assert.equal(camera.isPov, false)
  camera.reset()
  assert.ok(Math.abs(camera.zoomRatio - Math.log(55 / 18.65) / Math.log(55 / 8.8)) < 1e-12)
})

test('POV camera inherits craft pitch and roll and uses the active vehicle eye height', () => {
  const camera = new Chase()
  camera.resize(16 / 9)
  const vehicle = new LandVehicle('f150')
  vehicle.position.set(4, 2, 7)
  vehicle.heading = 0
  const attitude = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.2)
  vehicle.attitude.copy(attitude)
  camera.setCraft('land-vehicle', 'f150')
  camera.setMode('pov')
  camera.update(vehicle, null, 1 / 60)
  assert.ok(camera.camera.position.y > vehicle.position.y + 1.5)
  assert.ok(
    Math.abs(camera.camera.quaternion.dot(attitude)) > 0.999,
    'camera orientation follows the chassis attitude',
  )

  camera.setCraft('land-vehicle', 'lynx-kf41')
  camera.update(vehicle, null, 1 / 60)
  assert.ok(
    camera.camera.position.y > vehicle.position.y + 2,
    'each vehicle uses its own cockpit / hatch height',
  )
})

test('POV hides only the active hull and keeps the helicopter hoist visible', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  const heli = readFileSync(new URL('../src/helicopter/helicopter.ts', import.meta.url), 'utf8')
  assert.match(heli, /\/\*\* Airframe only; the rescue hoist hangs separately so POV can hide the hull\. \*\/\s*hull,/)
  assert.match(main, /boat\.group\.visible = craft === 'boat' && !camera\.isPov/)
  assert.match(main, /copter\.object\.visible = craft === 'helicopter'/)
  assert.match(main, /copter\.hull\.visible = !camera\.isPov/)
  assert.match(main, /landView\.group\.visible = !camera\.isPov/)
})
