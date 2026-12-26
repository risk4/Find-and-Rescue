import { test } from 'node:test'
import assert from 'node:assert/strict'
import { N, Sea } from '../src/ocean/spectrum.ts'
import { Chase } from '../src/simulation/camera.ts'
import { Vessel } from '../src/simulation/vessel.ts'
import { Wash } from '../src/ocean/wake.ts'
import { Lightning } from '../src/atmosphere/lightning.ts'
import { Vector3, Vector4 } from 'three'

const levelSea = { height: () => 0 }

test('The touch ruler, pinch and wheel share the same camera zoom and reset', () => {
  const camera = new Chase()
  const initial = camera.zoomRatio
  assert.ok(initial > 0.58 && initial < 0.6)
  camera.zoomRatio = -0.2
  assert.equal(camera.zoomRatio, 0)
  camera.zoom(-Math.log(2))
  assert.ok(Math.abs(camera.zoomRatio - Math.log(2) / Math.log(55 / 8.8)) < 1e-12)
  camera.zoomRatio = 0.73
  assert.ok(Math.abs(camera.zoomRatio - 0.73) < 1e-12)
  camera.zoomRatio = 1.2
  assert.ok(Math.abs(camera.zoomRatio - 1) < 1e-12)
  camera.reset()
  assert.equal(camera.zoomRatio, initial)
})

test('Cubic sampling wraps both axes and matches the shader basis at a crest', () => {
  const { swell } = new Sea()
  const span = swell.band.span
  const halfCell = span / (2 * N)
  // A single nonzero knot has weight 4/6 in each direction at its centre.
  swell.data[0] = 9
  assert.ok(Math.abs(swell.smoothHeight(0, 0) - 4) < 1e-9)
  assert.ok(Math.abs(swell.smoothHeight(span, -span) - 4) < 1e-9)
  assert.equal(swell.smoothHeight(halfCell, 0), swell.smoothHeight(-halfCell, 0))
  // Moving the same knot with a constant displacement must move the peak.
  for (let i = 1; i < swell.data.length; i += 4) swell.data[i] = halfCell
  assert.ok(Math.abs(swell.smoothHeight(halfCell, 0) - 4) < 1e-9)
})

test('Wash stays behind in world space, then clears when the propeller stops', () => {
  const boat = new Vessel()
  const wash = new Wash()
  const pos = new Vector3()
  const world = { uStern: { value: pos }, uAxis: { value: new Vector4(1, 0, 8, 0) } }
  const pic = wash.texture.image
  const strength = (x, z) => {
    const i = Math.floor((x - wash.origin.x) * pic.width * wash.invSize)
    const j = Math.floor((z - wash.origin.y) * pic.height * wash.invSize)
    return pic.data[(j * pic.width + i) * 4]
  }
  wash.update(0, boat, world)
  assert.ok(strength(0, 8) > 100)
  assert.equal(strength(0, -12), 0)
  pos.set(8, 0, -12)
  world.uAxis.value.set(0, 1, 8, 0)
  wash.update(1, boat, world)
  assert.ok(strength(0, 8) > 50 && strength(8, -12) > 180)
  boat.speed = 0
  wash.update(14, boat, world)
  assert.ok(pic.data.every((v) => v === 0))
})

test('Lightning, scene exposure, delayed thunder and disabling effects stay in sync', () => {
  const eye = new Vector3(10, 4, 15),
    target = new Vector3()
  const world = {
    uLight: { value: new Vector3(0, 0.2, -1).normalize() },
    uBolt: { value: new Vector3() },
    uFlash: { value: 0 },
  }
  const storm = new Lightning(world)
  assert.equal(storm.update(0.05, eye, target), 0)
  const delay = storm.update(0.65, eye, target)
  assert.ok(delay > 2 && delay < 2.2)
  assert.equal(storm.update(0.77, eye, target), 0)
  assert.ok(storm.mesh.visible && world.uFlash.value > 0.85 && world.uFlash.value < 1.1)
  assert.ok(storm.mesh.geometry.getAttribute('position').count > 500)
  assert.equal(storm.update(2.5, eye, target), 0)
  assert.equal(world.uFlash.value, 0)
  storm.enabled = false
  assert.equal(storm.update(16, eye, target), 0)
  assert.equal(storm.mesh.visible, false)
  assert.equal(world.uFlash.value, 0)
  storm.mesh.geometry.dispose()
  storm.mesh.material.dispose()
})

test('The transform preserves variance, direction and continuity across band edges', () => {
  const sea = new Sea()
  sea.update(1.1, 1 / 60)
  for (const band of sea.bands) {
    const h = band.data.filter((_, i) => i % 4 === 0)
    const rms = Math.sqrt(h.reduce((s, y) => s + y * y, 0) / h.length)
    const mean = h.reduce((s, y) => s + y, 0) / h.length
    assert.ok(Math.abs(mean) < 1e-6)
    assert.ok(rms > band.band.rms * 0.74 && rms < band.band.rms * 1.43)
    const span = band.band.span
    const cell = span / N
    assert.equal(band.height(32 * cell, 0, 0), band.data[32 * 4])
    assert.ok(
      Math.abs(band.height(-13.02, -6.11) - band.height(-13.02 + span, -6.11 - span)) < 1e-7,
    )
    assert.ok(band.white.every((w) => w >= 0 && w <= 1))
  }
  const before = sea.height(-5, 7)
  sea.update(1.13, 1 / 30)
  assert.notEqual(sea.height(-5, 7), before)
  assert.ok(Math.abs(sea.height(-5, 7) - before) < 1.3)
})

test('Strong swell groups have twice the vertical range of the lull without doubling the chop', () => {
  const sea = new Sea()
  const rms = (band) => {
    const heights = band.data.filter((_, i) => i % 4 === 0)
    return Math.sqrt(heights.reduce((sum, h) => sum + h * h, 0) / heights.length)
  }
  sea.update(12, 1 / 60)
  const lull = rms(sea.swell)
  const shortWaves = rms(sea.chop)
  sea.update(0, 1 / 60)
  const peak = rms(sea.swell)
  assert.ok(peak > 2.6 && peak < 3)
  assert.ok(peak > 1.9 * lull && peak < 2.3 * lull)
  assert.ok(rms(sea.chop) < 1.35 * shortWaves)
})

test('Throttle, drag, reversal and rudder sign', () => {
  const left = new Vessel(),
    right = new Vessel()
  for (let i = 0; i < 140; i++) {
    left.step(1 / 60, levelSea, { thrust: 1, turn: -1 })
    right.step(1 / 60, levelSea, { thrust: 1, turn: 1 })
  }
  assert.ok(left.position.x < -6 && right.position.x > 6)
  assert.ok(left.heading < -0.7 && right.heading > 0.7)
  assert.ok(left.speed > 10 && right.speed > 10)
  const speed = left.speed
  for (let i = 0; i < 130; i++) left.step(1 / 60, levelSea, { thrust: 0, turn: 0 })
  assert.ok(left.speed < speed && left.speed > 0)
  for (let i = 0; i < 360; i++) left.step(1 / 60, levelSea, { thrust: -1, turn: 0 })
  assert.ok(left.speed < -4)
  const h = left.heading
  for (let i = 0; i < 80; i++) left.step(1 / 60, levelSea, { thrust: -1, turn: 1 })
  assert.ok(left.heading < h)
})

test('Repeated predator damage progressively weakens boat propulsion and steering', () => {
  const healthy = new Vessel()
  const damaged = new Vessel()
  damaged.hit(0.9)
  for (let i = 0; i < 60 * 10; i++) {
    healthy.step(1 / 60, levelSea, { thrust: 1, turn: 1 })
    damaged.step(1 / 60, levelSea, { thrust: 1, turn: 1 })
  }
  assert.ok(damaged.speed < healthy.speed * 0.75, `damaged ${damaged.speed} vs ${healthy.speed}`)
  assert.ok(damaged.speed > healthy.speed * 0.35)
  assert.ok(damaged.heading < healthy.heading * 0.9)
})

test('Heave and roll settle at different angles on the same ramp', () => {
  const boat = new Vessel()
  const sea = { height: (x, z) => 0.39 * x - 0.12 * z }
  for (let i = 0; i < 160; i++) boat.step(1 / 60, sea, { thrust: 0, turn: 0 })
  assert.ok(boat.roll > 0.19 && boat.roll < 0.45)
  assert.ok(boat.pitch > 0.1 && boat.pitch < 0.28)
  assert.ok(Math.abs(boat.attitude.length() - 1) < 1e-6)
})

test('A full storm group never ejects the hull. The orbit stays above water with a level horizon', () => {
  const sea = new Sea(),
    boats = [new Vessel(), new Vessel(), new Vessel()]
  const cameras = boats.map(() => new Chase())
  const point = new Vector3(),
    up = new Vector3()
  let high = -Infinity,
    low = Infinity,
    peak = 0,
    peakRoll = 0
  for (let frame = 0; frame < 1240; frame++) {
    const t = 2.3 + frame / 30
    sea.update(t, 1 / 30)
    for (let i = 0; i < 3; i++) {
      const boat = boats[i],
        orbit = cameras[i]
      boat.step(1 / 30, sea, {
        thrust: i === 0 ? 0 : 1,
        turn: i === 2 ? Math.sin(0.0149 * frame) : 0,
      })
      if (i === 2 && frame % 80 === 0) {
        orbit.pan(218, -97)
        orbit.zoom(frame % 480 === 0 ? 0.86 : -0.25)
      }
      orbit.update(boat, sea, 1 / 30)
      const c = orbit.camera
      const pos = c.position
      assert.ok(pos.y > sea.height(pos.x, pos.z) + 0.84)
      assert.ok(Math.abs(up.set(1, 0, 0).applyQuaternion(c.quaternion).y) < 1e-6)
      let closest = Infinity
      for (const z of [-5.5, -3, 0, 3, 5.66]) {
        boat.local(point, 0, 0, z)
        closest = Math.min(closest, point.y - sea.height(point.x, point.z))
      }
      assert.ok(closest < 1.35, `Hull detached at ${t}s`)
      assert.ok(Number.isFinite(boat.position.y))
      high = Math.max(high, boat.position.y)
      low = Math.min(low, boat.position.y)
      peak = Math.max(peak, boat.impact)
      peakRoll = Math.max(peakRoll, Math.abs(boat.roll))
    }
  }
  assert.ok(high - low > 7.5)
  assert.ok(peak > 0.75)
  assert.ok(peakRoll > 0.22 && peakRoll < 0.96)
})
