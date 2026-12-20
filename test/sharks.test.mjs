import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Rescue } from '../src/rescue/rescue.ts'
import {
  SHARK_DORSAL_TIP,
  Sharks,
  sharkLift,
  sharkTargetParts,
  sharkVisibleSamples,
} from '../src/rescue/sharks.ts'
import { stepTracers } from '../src/simulation/guns.ts'
import { boatSpecs } from '../src/simulation/models.ts'

const victim = (overrides = {}) => ({
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  saved: false,
  lost: false,
  ...overrides,
})

const sea = { height: () => 0 }

function advance(sharks, observer, seconds) {
  const events = []
  for (let i = 0; i < seconds * 30; i++) events.push(...sharks.update(1 / 30, observer, sea))
  return events
}

test('A shark circles its victim, telegraphs a lunge and can claim an unprotected swimmer', () => {
  const target = victim()
  const sharks = new Sharks(9, [target])
  const observer = { x: 100, z: 0 }
  const events = advance(sharks, observer, 55)
  assert.ok(events.some((event) => event.type === 'threat'))
  assert.ok(events.some((event) => event.type === 'lunge'))
  assert.ok(events.some((event) => event.type === 'bite'))
  assert.equal(target.saved, false)
  assert.equal(target.lost, false, 'the simulation reports the bite; Rescue records the loss')
})

test('A close rescue craft repels the shark, keeping unarmed rescue craft viable', () => {
  const target = victim()
  const sharks = new Sharks(11, [target])
  const events = advance(sharks, { x: 20, z: 0 }, 55)
  assert.equal(events.some((event) => event.type === 'threat'), false)
  assert.equal(events.some((event) => event.type === 'bite'), false)
})

test('Sharks are targetable, take ballistic damage and leave the target list when killed', () => {
  const target = victim()
  const sharks = new Sharks(13, [target])
  sharks.update(1 / 30, { x: 100, z: 0 }, sea)
  assert.equal(sharks.targets.length, sharkTargetParts.length)
  const id = sharks.targets[0].id
  const wounded = sharks.hit(id, 1)
  assert.equal(wounded.type, 'wounded')
  assert.equal(wounded.health, 3)
  assert.equal(sharks.sharks[id].state, 'circle')
  assert.equal(sharks.hit(id, 1).type, 'wounded')
  assert.equal(sharks.hit(id, 1).type, 'wounded')
  const killed = sharks.hit(id, 1)
  assert.equal(killed.type, 'killed')
  assert.equal(sharks.sharks[id].state, 'dead')
  assert.equal(sharks.hit(id, 1), null, 'a dead shark cannot report another hit')
  sharks.update(1 / 30, { x: 100, z: 0 }, sea)
  assert.equal(sharks.targets.length, 0)
  assert.equal(sharks.activeCount, 0)
})

test('Shark hit volumes follow the rendered body lift, heading and visible dorsal fin', () => {
  const target = victim()
  const sharks = new Sharks(17, [target])
  sharks.update(1 / 30, { x: 100, z: 0 }, sea)
  const shark = sharks.sharks[0]
  shark.heading = Math.PI / 2
  sharks.update(0, { x: 100, z: 0 }, sea)

  const baseY = sea.height(shark.x, shark.z) + sharkLift(shark)
  const sine = Math.sin(shark.heading)
  const cosine = Math.cos(shark.heading)
  for (const part of sharkTargetParts) {
    const expectedX = shark.x + part.localX * cosine - part.localZ * sine
    const expectedY = baseY + part.localY
    const expectedZ = shark.z + part.localX * sine + part.localZ * cosine
    assert.ok(
      sharks.targets.some(
        (candidate) =>
          Math.abs(candidate.x - expectedX) < 1e-6 &&
          Math.abs(candidate.y - expectedY) < 1e-6 &&
          Math.abs(candidate.z - expectedZ) < 1e-6 &&
          Math.abs(candidate.radius - part.radius) < 1e-6,
      ),
      `target follows shark-local part ${part.localZ}`,
    )
  }

  const dorsal = sharks.targets.find(
    (candidate) =>
      candidate.radius === 0.44 && Math.abs(candidate.y - (baseY + 0.58)) < 1e-6,
  )
  assert.ok(dorsal, 'the visible dorsal fin has its own target volume')
  assert.ok(dorsal.y + dorsal.radius >= baseY + SHARK_DORSAL_TIP - 1e-6)
  assert.ok(dorsal.y - dorsal.radius <= baseY + SHARK_DORSAL_TIP)
})

test('Prominent rendered shark parts remain inside a viable target volume', () => {
  const target = victim()
  const sharks = new Sharks(18, [target])
  sharks.update(1 / 30, { x: 100, z: 0 }, sea)
  const shark = sharks.sharks[0]
  shark.heading = Math.PI / 2
  sharks.update(0, { x: 100, z: 0 }, sea)

  const baseY = sea.height(shark.x, shark.z) + sharkLift(shark)
  const sine = Math.sin(shark.heading)
  const cosine = Math.cos(shark.heading)
  for (const sample of sharkVisibleSamples) {
    const x = shark.x + sample.localX * cosine - sample.localZ * sine
    const y = baseY + sample.localY
    const z = shark.z + sample.localX * sine + sample.localZ * cosine
    assert.ok(
      sharks.targets.some(
        (candidate) =>
          Math.hypot(candidate.x - x, candidate.y - y, candidate.z - z) <=
          candidate.radius + 1e-6,
      ),
      `${sample.name} is covered by a shark target`,
    )
  }

  const view = readFileSync(new URL('../src/rescue/shark-view.ts', import.meta.url), 'utf8')
  assert.match(view, /sharkSections/)
  assert.match(view, /sharkPectoralProfile/)
  assert.match(view, /sharkTailUpperProfile/)
})

test('The RB-S III gun has a slight depression for shooting the visible shark body', () => {
  assert.ok(boatSpecs.rbs3.gun.direction[1] < 0)
})

test('The shark caudal fin flaps around its local X axis', () => {
  const source = readFileSync(new URL('../src/rescue/shark-view.ts', import.meta.url), 'utf8')
  assert.match(source, /view\.tail\.rotation\.x\s*=/)
  assert.doesNotMatch(source, /view\.tail\.rotation\.y\s*=/)
})

test('A close craft makes the shark visibly retreat and clears the active-threat count', () => {
  const target = victim()
  const sharks = new Sharks(19, [target])
  sharks.update(1 / 30, { x: 20, z: 0 }, sea)
  const shark = sharks.sharks[0]
  assert.equal(shark.state, 'repel')
  const before = Math.hypot(shark.x - target.x, shark.z - target.z)
  advance(sharks, { x: 20, z: 0 }, 1)
  const after = Math.hypot(shark.x - target.x, shark.z - target.z)
  assert.ok(after > before, 'the shark moves away from the swimmer')
  assert.equal(sharks.threatCount, 0)
})

test('Only winding-up and lunging sharks are counted as active HUD threats', () => {
  const target = victim()
  const sharks = new Sharks(23, [target])
  sharks.update(1 / 30, { x: 100, z: 0 }, sea)
  assert.equal(sharks.threatCount, 0)
  sharks.sharks[0].attackDelay = 0
  sharks.update(1 / 30, { x: 100, z: 0 }, sea)
  assert.equal(sharks.sharks[0].state, 'windup')
  assert.equal(sharks.threatCount, 1)
})

test('Tracer collision sweeps through a shark instead of missing a fast target', () => {
  const tracers = [
    {
      x: 0,
      y: 0,
      z: 0,
      vx: 1000,
      vy: 0,
      vz: 0,
      age: 0,
      life: 1,
      width: 0.1,
      damage: 3,
    },
  ]
  const hits = []
  const splashes = []
  stepTracers(
    tracers,
    0.02,
    { height: () => -1000 },
    (...args) => splashes.push(args),
    {
      list: [{ id: 4, x: 10, y: 0, z: 0, radius: 1.5 }],
      hit: (target, ...args) => hits.push({ target, args }),
    },
  )
  assert.equal(tracers.length, 0)
  assert.equal(splashes.length, 0)
  assert.equal(hits.length, 1)
  assert.equal(hits[0].target.id, 4)
  assert.ok(hits[0].args[0] > 8.4 && hits[0].args[0] < 8.6)
  assert.equal(hits[0].args[7], 3)
})

test('A killed shark cannot produce another impact from rounds already in flight', () => {
  const target = victim()
  const sharks = new Sharks(29, [target])
  sharks.update(1 / 30, { x: 100, z: 0 }, sea)
  const dorsal = sharks.targets.find(
    (candidate) => candidate.radius === 0.44 && candidate.y > 0,
  )
  assert.ok(dorsal)
  const tracer = () => ({
    x: dorsal.x - 10,
    y: dorsal.y,
    z: dorsal.z,
    vx: 1000,
    vy: 0,
    vz: 0,
    age: 0,
    life: 1,
    width: 0.1,
    damage: 2,
  })
  const tracers = [tracer(), tracer(), tracer()]
  const events = []
  stepTracers(
    tracers,
    0.02,
    sea,
    undefined,
    {
      list: sharks.targets,
      hit: (candidate, ...args) => {
        const event = sharks.hit(candidate.id, args[7])
        if (event) events.push(event)
      },
    },
  )
  assert.deepEqual(
    events.map((event) => event.type),
    ['wounded', 'killed'],
  )
  assert.equal(sharks.sharks[0].state, 'dead')
  assert.equal(sharks.targets.length, 0)
})

test('Shark cues allocate an independent panner instead of the whale bus', () => {
  const source = readFileSync(new URL('../src/atmosphere/audio.ts', import.meta.url), 'utf8')
  const sharkCue = source.match(/shark\(kind: 'hit' \| 'attack' \| 'dead', pan = 0\) \{[\s\S]*?\n  \}/)
  assert.ok(sharkCue)
  assert.match(sharkCue[0], /createStereoPanner\(\)/)
  assert.match(sharkCue[0], /panner\.disconnect\(\)/)
  assert.doesNotMatch(sharkCue[0], /this\.sharkPan/)
  assert.doesNotMatch(sharkCue[0], /this\.below/)
})

test('Rescue records a shark-caught victim and can conclude a mixed outcome', () => {
  const rescue = new Rescue(7, 0, 0)
  rescue.victims.slice(1).forEach((v) => (v.saved = true))
  rescue.saved = 4
  const events = rescue.lose(0)
  assert.equal(rescue.lost, 1)
  assert.equal(rescue.victims[0].lost, true)
  assert.equal(rescue.complete, true)
  assert.equal(rescue.done, false)
  assert.ok(events.some((event) => event.type === 'lost'))
  assert.ok(events.some((event) => event.type === 'over' && event.lost === 1))
})

test('Source shell and HUD describe sharks as Indonesian targets and warnings', () => {
  const full = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const cut = full.indexOf('<!--\nThe MIT License')
  const html = cut === -1 ? full : full.slice(0, cut)
  const hud = readFileSync(new URL('../src/rescue/hud.ts', import.meta.url), 'utf8')
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  assert.ok(html.includes('Hiu mengitari korban'))
  assert.ok(html.includes('id="hud-threat"'))
  assert.ok(html.includes('id="announcer"'))
  assert.ok(html.includes('id="urgent-announcer"'))
  assert.ok(html.includes('aria-live="assertive"'))
  assert.ok(hud.includes('Hiu mendekati korban'))
  assert.ok(hud.includes('helpClose.focus'))
  assert.ok(hud.includes('helpOpener'))
  assert.ok(!hud.includes('menarik satu korban ke bawah'))
  assert.ok(!hud.includes('ia menarik korban ke bawah'))
  assert.ok(!readme.includes('menyeret korban ke bawah'))
})
