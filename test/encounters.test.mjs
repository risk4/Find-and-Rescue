import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Lightning } from '../src/atmosphere/lightning.ts'
import { RogueWave } from '../src/ocean/rogue.ts'
import { Sea } from '../src/ocean/spectrum.ts'
import { Chase } from '../src/simulation/camera.ts'
import { Encounters, OffshoreField } from '../src/simulation/encounters.ts'
import { Vessel } from '../src/simulation/vessel.ts'

const eye = new Vector3(11, 5, 14)
const still = { height: () => 0 }
function weather(seed) {
  const world = {
    uLight: { value: new Vector3(-1, 1, -1).normalize() },
    uBolt: { value: new Vector3() },
    uFlash: { value: 0 },
  }
  return { storm: new Lightning(world, true, seed), world }
}

test('Cruise, full throttle and reverse cover 1.75 times the original distance in one minute', () => {
  // Baseline speeds and signed distances measured in calm water.
  for (const [thrust, speed, z] of [
    [0, 8.49125199657, -481.421475064],
    [1, 12.19692146191, -698.249797137],
    [-1, -5.27384564739, 320.636883781],
  ]) {
    const boat = new Vessel()
    for (let i = 0; i < 3600; i++) boat.step(1 / 60, still, { thrust, turn: 0 })
    assert.ok(Math.abs(boat.speed / speed - 1.75) < 1e-7)
    assert.ok(Math.abs(boat.position.z / z - 1.75) < 1e-7)
  }
})

test('The same patch of sea has the same occupants regardless of the route taken to it', () => {
  const here = new Vector3(-57, 0, -9)
  for (const kind of ['whale', 'jellyfish', 'abyss']) {
    const a = new OffshoreField(kind, 373)
    const b = new OffshoreField(kind, 373)
    a.sample(20, here)
    const anchor = a.center.clone()
    if (kind === 'abyss') assert.equal(anchor.y, -182)
    b.sample(20, here.clone().multiplyScalar(280))
    b.sample(20, anchor)
    assert.equal(b.visibility, 1)
    assert.deepEqual(b.center, anchor)
    assert.equal(b.angle, a.angle)
    b.sample(21, anchor)
    const distance = anchor.distanceTo(b.center)
    if (kind === 'whale') assert.ok(distance > 8 && distance < 10)
    if (kind === 'jellyfish') assert.ok(Math.abs(distance - 1.52) < 1e-5)
    if (kind === 'abyss') assert.equal(distance, 0)
    a.sample(21, anchor.clone().add(new Vector3(3, 0, -2)))
    assert.deepEqual(a.center, b.center)
    a.sample(21, anchor.clone().add(new Vector3(2200, 0, -7800)))
    a.sample(20, anchor)
    assert.deepEqual(a.center, anchor)
  }
})

test('Leaving a field does not relocate it or queue a repeat. Different seas can be empty', () => {
  const origin = new Vector3(),
    visited = { whale: 0, jellyfish: 0, abyss: 0 }
  let empty = 0
  for (let seed = 1; seed <= 300; seed++) {
    const events = new Encounters(new RogueWave(), seed)
    events.update(20, origin)
    let visible = false
    for (const kind of Object.keys(visited)) {
      if (events[kind].visibility > 0) {
        visited[kind]++
        visible = true
      }
    }
    if (!visible) empty++
  }
  assert.ok(empty > 60)
  for (const count of Object.values(visited)) assert.ok(count > 0 && count < 170)
  // A cell swap can only happen while the old and new inhabitants are out of range.
  const events = new Encounters(new RogueWave(), 39)
  const old = {}
  for (let i = 0; i < 4600; i++) {
    events.update(i * 0.05, origin.set(i - 2100, 0, -i * 0.57))
    for (const name of Object.keys(visited)) {
      const now = events[name]
      const last = old[name]
      if (last && last.center.distanceTo(now.center) > 10) {
        assert.equal(last.visibility, 0)
        assert.equal(now.visibility, 0)
      }
      old[name] = { center: now.center.clone(), visibility: now.visibility }
    }
  }
})

test('Disabling encounters clears all active fields and keeps their route when restored', () => {
  const here = new Vector3(-57, 0, -17)
  for (const [seed, kind] of [[9, 'whale'], [53, 'jellyfish'], [153, 'abyss']]) {
    const wave = new RogueWave()
    const events = new Encounters(wave, seed)
    events.update(0, here)
    const atStart = events[kind].center.clone()
    assert.ok(events[kind].visibility > 0.9)
    events.setEnabled(false)
    events.update(1, here)
    for (const field of [events.whale, events.jellyfish, events.abyss]) assert.equal(field.visibility, 0)
    events.setEnabled(true)
    events.update(0, here)
    assert.deepEqual(events[kind].center, atStart)
    assert.ok(events[kind].visibility > 0.9)
  }
})

test('A paused boat rebases on removing a passing crest without horizontal drift', () => {
  const rogue = new RogueWave()
  const events = new Encounters(rogue, 3)
  const boat = new Vessel()
  const sea = { rogue }
  let t = 0
  while (t < 300 && rogue.height(0, 0) < 100) events.update(++t, boat.position)
  boat.followWave(sea)
  const high = boat.position.clone()
  assert.ok(high.y > 100)
  events.setEnabled(false)
  boat.followWave(sea)
  assert.equal(events.rumble, 0)
  assert.equal(rogue.amplitude, 0)
  assert.deepEqual(boat.position, new Vector3())
  events.setEnabled(true)
  events.update(t, boat.position)
  boat.followWave(sea)
  assert.deepEqual(boat.position, high)
})

test('Switching encounters off hides ruins without stopping lightning or replaying a strike', () => {
  const a = weather(5 ^ 0x243f6a88)
  const b = weather(5 ^ 0x243f6a88)
  const focus = new Vector3()
  let cut = false
  for (let i = 0; i < 720; i++) {
    const t = i / 60
    a.storm.update(t, eye, focus)
    const disable = !cut && a.storm.reveal > 0.2
    if (disable) cut = true
    b.storm.update(t, eye, focus, !disable)
    assert.equal(a.world.uFlash.value, b.world.uFlash.value)
    if (cut) {
      assert.equal(b.storm.reveal, 0)
      assert.equal(b.storm.pressure, 0)
    }
  }
  assert.ok(cut)
})

test('Watching in opposite directions leaves the weather and the time of a strong stroke unchanged', () => {
  const a = weather(4),
    b = weather(4)
  const p = new Vector3(3, 0, -9)
  const other = new Vector3(-5, 9, -23)
  let strong = 0,
    ordinary = 0
  for (let i = 0; i <= 3500; i++) {
    const t = i / 10
    const delay = a.storm.update(t, eye, p)
    assert.equal(delay, b.storm.update(t, other, p))
    assert.deepEqual(a.storm.mesh.position, b.storm.mesh.position)
    assert.equal(a.world.uFlash.value, b.world.uFlash.value)
    assert.equal(a.storm.reveal, b.storm.reveal)
    if (delay > 0) {
      if (delay < 1.1) strong++
      else ordinary++
    }
  }
  assert.ok(strong > 0 && ordinary > strong)
})

test('Strong lightning discharges only once, fades, and cannot cause a delayed reveal when disabled', () => {
  const { storm, world } = weather(5 ^ 0x243f6a88)
  const p = new Vector3()
  const flashes = []
  let thunder = 0,
    discharge = Infinity
  for (let i = 0; i <= 780; i++) {
    const t = i / 60
    const delay = storm.update(t, eye, p)
    if (delay > 0 && t > 6) {
      assert.ok(delay < 1.1)
      thunder++
      discharge = t
      assert.equal(storm.update(t, eye, p), 0)
    }
    if (t >= 6.5) flashes.push(world.uFlash.value)
    if (t < 7 || t > 12) assert.equal(storm.reveal, 0)
    if (t >= discharge + 1.7 && t < discharge + 1.8) {
      assert.ok(world.uFlash.value < 0.026)
      assert.equal(storm.reveal, 1)
    }
  }
  assert.equal(thunder, 1)
  const high = Math.max(...flashes)
  assert.ok(high > 2)
  const peak = flashes.indexOf(high)
  assert.ok(flashes.slice(0, peak).every((n, i) => n <= flashes[i + 1]))
  assert.ok(flashes.slice(peak + 1).every((n, i) => n <= flashes[i + peak]))
  const muted = weather(5 ^ 0x243f6a88).storm
  for (let i = 0; i < 600; i++) muted.update(i / 60, eye, p)
  assert.ok(muted.reveal > 0)
  muted.enabled = false
  muted.update(10, eye, p)
  assert.equal(muted.reveal, 0)
  assert.equal(muted.pressure, 0)
  muted.enabled = true
  muted.update(10.01, eye, p)
  assert.equal(muted.reveal, 0)
})

test('Rogue crests advance across fixed points in the sea with a steep face and a longer backslope', () => {
  const r = new RogueWave()
  r.setWeather(983)
  assert.equal(r.height(0, 0), 0)
  let last = Infinity
  for (let t = 0; t < 600; t += 0.5) {
    r.update(t, 0, 0)
    if (r.amplitude < 115) continue
    const d = r.distance - r.bend(0)
    if (Math.abs(d) < 310) {
      const at = (offset) => r.height(r.x + r.nx * (d + offset), r.z + r.nz * (d + offset))
      if (Math.abs(last - d) < 70) assert.ok(d < last)
      last = d
      assert.ok(at(0) > 95)
      assert.ok(at(-149) < -6)
      assert.ok(at(100) > at(-100))
      assert.ok(r.velocity(r.x + (d - 50) * r.nx, r.z + (d - 50) * r.nz) > 19)
      assert.ok(r.velocity(r.x + (d + 123) * r.nx, r.z + (d + 123) * r.nz) < -10)
    }
  }
  assert.ok(Number.isFinite(last))
})

test('A real crossing carries the hull past 100 m without forcing zoom or losing steering', () => {
  const sea = new Sea(),
    boat = new Vessel(),
    camera = new Chase()
  const events = new Encounters(sea.rogue, 3)
  camera.resize(16 / 9)
  boat.position.set(-57, 0, -9)
  const dt = 1 / 30
  let high = -Infinity,
    maxSlide = 0,
    oldY = 0
  const zoom = camera.zoomRatio
  for (let frame = 0; frame < 65 * 30; frame++) {
    const t = frame * dt
    events.update(t, boat.position)
    sea.update(t + 2.3, dt)
    boat.step(dt, sea, { thrust: t > 39 ? 1 : 0, turn: t > 39 && t < 41 ? 0.5 : 0 })
    camera.update(boat, sea, dt)
    const { x, y, z } = boat.position,
      c = camera.camera.position
    high = Math.max(high, y)
    if (frame > 0) maxSlide = Math.max(maxSlide, Math.abs(y - oldY))
    oldY = y
    assert.ok(c.y > sea.height(c.x, c.z) + 0.96)
    assert.ok(Math.abs(y - sea.height(x, z)) < 3.7)
    assert.ok(Math.abs(boat.attitude.length() - 1) < 1e-6)
    assert.equal(camera.zoomRatio, zoom)
  }
  assert.ok(high > 100)
  assert.ok(maxSlide < 3.5)
  assert.ok(boat.heading > 0.08)
})

test('Camera state and helm are identical on the same journey with and without nearby wildlife', () => {
  for (const seed of [9, 53, 153]) {
    const a = new Vessel(),
      b = new Vessel(),
      left = new Chase(),
      right = new Chase()
    const sea = { height: () => 0, rogue: new RogueWave() }
    const events = new Encounters(sea.rogue, seed)
    for (let i = 0; i < 400; i++) {
      const input = { thrust: 1, turn: i > 110 && i < 160 ? 1 : 0 }
      events.update(i / 30, a.position)
      for (const camera of [left, right]) {
        if (i === 131) camera.pan(-85, 189)
        if (i === 243) camera.zoom(0.54)
      }
      a.step(1 / 30, sea, input)
      b.step(1 / 30, still, input)
      left.update(a, sea, 1 / 30)
      right.update(b, still, 1 / 30)
      assert.deepEqual(left.camera.position, right.camera.position)
      assert.ok(left.camera.quaternion.equals(right.camera.quaternion))
      assert.equal(left.zoomRatio, right.zoomRatio)
    }
  }
})
