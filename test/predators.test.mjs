import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { Rescue, total } from '../src/rescue/rescue.ts'
import {
  Pterosaurs,
  pterosaurTargetParts,
  pterosaurVisibleSamples,
} from '../src/rescue/pterosaurs.ts'
import {
  Spinosauruses,
  spinosaurusLift,
  spinosaurusTargetParts,
  spinosaurusVisibleSamples,
} from '../src/rescue/spinosauruses.ts'
import {
  Eels,
  eelTargetParts,
  eelVisibleSamples,
} from '../src/rescue/eels.ts'
import {
  eelDorsalProfile,
  eelPectoralProfile,
  eelTailProfile,
} from '../src/rescue/eel-shape.ts'
import {
  spinosaurusSailProfile,
  spinosaurusSections,
  spinosaurusTailSections,
} from '../src/rescue/spinosaurus-shape.ts'
import {
  pterosaurCrestProfile,
  pterosaurKeelProfile,
  pterosaurSections,
  pterosaurWingProfile,
} from '../src/rescue/pterosaur-shape.ts'
import {
  isThreat,
  lead,
  pickTarget,
  threatKind,
  threatVelocity,
} from '../src/rescue/autofire.ts'
import { stepTracers } from '../src/simulation/guns.ts'
import { formatMissionTime } from '../src/rescue/hud.ts'
import { difficultySettings } from '../src/rescue/difficulty.ts'

const sea = { height: () => 0 }

const victim = (overrides = {}) => ({
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  saved: false,
  lost: false,
  ...overrides,
})

function advance(manager, observer, seconds) {
  const events = []
  for (let i = 0; i < seconds * 30; i++) {
    events.push(...manager.update(1 / 30, observer, sea))
  }
  return events
}

test('Pterosaur and Spinosaurus visible parts stay inside target volumes', () => {
  for (const [name, parts, samples] of [
    ['pterosaur', pterosaurTargetParts, pterosaurVisibleSamples],
    ['spinosaurus', spinosaurusTargetParts, spinosaurusVisibleSamples],
  ]) {
    assert.ok(parts.length >= 10, `${name} has overlapping body-part targets`)
    assert.ok(samples.length >= 8, `${name} exposes visible sample points`)
    for (const part of parts) {
      assert.ok(
        [part.localX, part.localY, part.localZ, part.radius].every(Number.isFinite),
        `${name} target part coordinates are finite`,
      )
      assert.ok(part.radius > 0.2, `${name} target part has a useful radius`)
    }
    for (const sample of samples) {
      const covered = parts.some((part) => {
        const d = Math.hypot(
          sample.localX - part.localX,
          sample.localY - part.localY,
          sample.localZ - part.localZ,
        )
        return d <= part.radius + 1e-9
      })
      assert.ok(covered, `${name} ${sample.name} is outside every target volume`)
    }
  }
})

test('Pterosaurs roam, dive at victims and craft, strike, and can be shot down', () => {
  const target = victim()
  const pterosaurs = new Pterosaurs(11, [target], 1)
  const events = advance(pterosaurs, { kind: 'boat', x: 1200, z: 0 }, 60)
  const threat = events.find((event) => event.type === 'threat')
  assert.ok(threat, 'a pterosaur telegraphs its dive')
  assert.equal(threat.target, 'victim')
  assert.ok(events.some((event) => event.type === 'strike'))
  const attack = events.find((event) => event.type === 'attack')
  assert.ok(attack, 'the pterosaur reaches its victim')
  assert.equal(attack.target, 'victim')
  assert.equal(attack.victim, 0)
  assert.ok(
    pterosaurs.targets.every((part) => part.kind === 'pterosaur'),
    'targets carry the pterosaur kind',
  )

  const rescue = new Rescue(5, 0, 0)
  const lost = rescue.lose(attack.victim)
  assert.ok(lost.some((event) => event.type === 'lost'))
  assert.equal(rescue.victims[attack.victim].lost, true, 'Rescue records the victim claimed by the attack')

  // A pterosaur with no swimmers left dives at the active craft instead.
  for (const kind of ['boat', 'helicopter']) {
    const hunter = new Pterosaurs(17, [], 1)
    const observer = { kind, x: 0, y: 24, z: 0 }
    const craftEvents = []
    for (let i = 0; i < 60 * 30; i++) {
      craftEvents.push(...hunter.update(1 / 30, observer, sea))
    }
    assert.ok(craftEvents.some((event) => event.type === 'threat' && event.target === kind))
    assert.ok(craftEvents.some((event) => event.type === 'attack' && event.target === kind))
  }

  // Damage is tracked per pterosaur; the kill removes every body volume.
  const target2 = victim()
  const gunTarget = new Pterosaurs(3, [target2], 1)
  gunTarget.update(1 / 30, { kind: 'boat', x: 900, z: 0 }, sea)
  assert.ok(gunTarget.targets.length > 0)
  const wounded = gunTarget.hit(0, 1)
  assert.equal(wounded.type, 'wounded')
  assert.equal(gunTarget.pterosaurs[0].health, 4)
  assert.equal(gunTarget.hit(0, 1).type, 'wounded')
  assert.equal(gunTarget.hit(0, 1).type, 'wounded')
  assert.equal(gunTarget.hit(0, 1).type, 'wounded')
  const killed = gunTarget.hit(0, 1)
  assert.equal(killed.type, 'killed')
  assert.equal(gunTarget.pterosaurs[0].state, 'falling')
  assert.equal(gunTarget.targets.length, 0)
  assert.equal(gunTarget.hit(0, 2), null)
  for (let i = 0; i < 30 * 6; i++) gunTarget.update(1 / 30, { kind: 'boat', x: 900, z: 0 }, sea)
  assert.equal(gunTarget.pterosaurs[0].state, 'gone')
})

test('Pterosaur body is narrow and keeled with swept membrane wings and a crest', () => {
  const torso = pterosaurSections.filter(
    (section) => section.z >= -0.85 && section.z <= 0.5,
  )
  assert.ok(torso.length >= 4)
  for (const section of torso) {
    assert.ok(
      section.width < section.height * 0.75,
      'the torso stays slender instead of reading as a balloon',
    )
  }
  const span = Math.max(...pterosaurWingProfile.map(([x]) => x)) * 2
  const length =
    pterosaurSections[pterosaurSections.length - 1].z - pterosaurSections[0].z
  assert.ok(span > length * 2, 'the membrane wings span far wider than the body')
  const tipX = Math.max(...pterosaurWingProfile.map(([x]) => x))
  const tip = pterosaurWingProfile.find(([x]) => x === tipX)
  assert.ok(tip && tip[1] > 0, 'the wing finger sweeps back to a pointed tip')
  assert.ok(
    Math.max(...pterosaurCrestProfile.map(([, y]) => y)) > 1,
    'a tall swept crest rises from the skull',
  )
  assert.ok(
    Math.min(...pterosaurKeelProfile.map(([, y]) => y)) < -0.4,
    'a deep breastbone keel hangs below the torso',
  )
})

test('Pterosaur airspeed builds gradually and trades height for speed', () => {
  const manager = new Pterosaurs(11, [], 1)
  const pterosaur = manager.pterosaurs[0]
  const start = pterosaur.speed
  const observer = { kind: 'helicopter', x: 1200, y: 120, z: 0 }
  manager.update(1 / 30, observer, sea)
  assert.ok(pterosaur.speed > start, 'flight speed builds under thrust')
  assert.ok(pterosaur.speed - start < 1, 'airspeed does not jump to cruise instantly')
  assert.ok(pterosaur.speed < pterosaur.cruiseSpeed * 1.15)
  for (let i = 0; i < 120; i++) {
    manager.update(1 / 30, observer, sea)
  }
  assert.equal(pterosaur.state, 'roam')
  assert.ok(
    Math.abs(pterosaur.speed - pterosaur.cruiseSpeed) < pterosaur.cruiseSpeed * 0.3,
    'roaming flight settles near cruise trim',
  )

  const climb = new Pterosaurs(5, [], 1)
  const dive = new Pterosaurs(5, [], 1)
  for (const runner of [climb, dive]) {
    const p = runner.pterosaurs[0]
    p.x = 0
    p.y = 30
    p.z = 0
    p.state = 'retreat'
    p.stateTime = 0
    p.speed = 11
    p.cruise = 30
    p.vy = 8
  }
  dive.pterosaurs[0].vy = -8
  climb.update(1 / 30, { kind: 'boat', x: 0, z: 0 }, sea)
  dive.update(1 / 30, { kind: 'boat', x: 0, z: 0 }, sea)
  assert.ok(climb.pterosaurs[0].speed < 11, 'climbing bleeds airspeed')
  assert.ok(dive.pterosaurs[0].speed > 11, 'diving adds airspeed')
})

test('difficulty presets provide distinct bounded predator escalation', () => {
  assert.ok(difficultySettings.extreme.sharkInterval < difficultySettings.standard.sharkInterval)
  assert.ok(difficultySettings.extreme.pterosaurInterval < difficultySettings.standard.pterosaurInterval)
  assert.ok(difficultySettings.extreme.spinosaurusInterval < difficultySettings.standard.spinosaurusInterval)
  assert.ok(difficultySettings.relaxed.predatorDamage < difficultySettings.standard.predatorDamage)
  assert.ok(difficultySettings.extreme.predatorDamage > difficultySettings.standard.predatorDamage)
})

test('Pterosaur threat counts only cover dive and strike states', () => {
  const pterosaurs = new Pterosaurs(23, [victim()], 1)
  assert.equal(pterosaurs.threatCount, 0)
  assert.equal(pterosaurs.pterosaurs[0].state, 'roam')
  let sawDive = false
  let sawStrike = false
  for (let i = 0; i < 60 * 30; i++) {
    const events = pterosaurs.update(1 / 30, { kind: 'boat', x: 1200, z: 0 }, sea)
    const state = pterosaurs.pterosaurs[0].state
    if (state === 'dive') {
      sawDive = true
      assert.equal(pterosaurs.threatCount, 1)
    }
    if (state === 'strike') {
      sawStrike = true
      assert.equal(pterosaurs.threatCount, 1)
    }
    if (state === 'retreat' || state === 'roam') assert.equal(pterosaurs.threatCount, 0)
    if (events.some((event) => event.type === 'attack')) break
  }
  assert.ok(sawDive && sawStrike)
})

test('Spinosaurus swims low with its back, sail and head above the waterline', () => {
  const torso = spinosaurusSections.filter(
    (section) => section.z >= -1.7 && section.z <= 1.8,
  )
  assert.ok(torso.length >= 3)
  for (const section of torso) {
    assert.ok(section.y + section.height > 0.5, 'the back breaks the surface')
    assert.ok(section.y - section.height < -0.5, 'the belly stays underwater')
  }
  const head = spinosaurusSections.find((section) => section.z === -4.2)
  assert.ok(head)
  assert.ok(head.y - head.height > 0.5, 'the head is held clear of the water')
  const sailPeak = Math.max(...spinosaurusSailProfile.map(([, y]) => y))
  assert.ok(sailPeak > 2.4, 'the sail rises above the back')
  const sailBase = Math.min(...spinosaurusSailProfile.map(([, y]) => y))
  assert.ok(sailBase < 1, 'the sail base is buried in the back')
  assert.ok(
    spinosaurusTailSections.every((section) => section.y + section.height < 1),
    'the tail trails near the surface instead of standing on it',
  )
})

test('Spinosaurus buoyancy lags the surface and settles onto the swell', () => {
  const manager = new Spinosauruses(7, [], 1)
  const swimmer = manager.spinosauruses[0]
  const swell = { height: () => 2 }
  assert.equal(swimmer.heave, 0)
  manager.update(1 / 30, { kind: 'boat', x: 0, z: 0 }, swell)
  assert.ok(swimmer.heave > 0 && swimmer.heave < 0.2, 'heave starts smoothly')
  for (let i = 0; i < 120; i++) {
    manager.update(1 / 30, { kind: 'boat', x: 0, z: 0 }, swell)
  }
  assert.ok(Math.abs(swimmer.heave - 2) < 0.1, 'heave settles onto the swell')
})

test('Spinosaurus accelerates through water drag instead of jumping to charge speed', () => {
  const manager = new Spinosauruses(5, [], 1)
  const hunter = manager.spinosauruses[0]
  hunter.state = 'charge'
  hunter.stateTime = 0
  hunter.targetKind = 'boat'
  hunter.targetIndex = -1
  const initial = hunter.speed
  manager.update(1 / 30, { kind: 'boat', x: 0, z: 0 }, sea)
  assert.ok(hunter.speed > initial, 'charge builds speed')
  assert.ok(hunter.speed < initial + 0.2, 'acceleration is gradual')
  assert.ok(hunter.speed < 11.5, 'full charge speed takes time')
  for (let i = 0; i < 120; i++) {
    manager.update(1 / 30, { kind: 'boat', x: 0, z: 0 }, sea)
  }
  assert.ok(Math.abs(hunter.speed - 11.5) < 0.2, 'charge reaches its cruise speed')
})

test('Spinosauruses swim at victims and boats, charge, strike, and can be shot down', () => {
  const target = victim()
  const swimmer = new Spinosauruses(9, [target], 1)
  const events = advance(swimmer, { kind: 'boat', x: 0, z: 0 }, 90)
  assert.ok(events.some((event) => event.type === 'threat' && event.target === 'victim'))
  const attack = events.find((event) => event.type === 'attack')
  assert.ok(attack, 'the Spinosaurus catches a stationary victim')
  assert.equal(attack.target, 'victim')
  assert.equal(attack.victim, 0)
  assert.ok(swimmer.targets.every((part) => part.kind === 'spinosaurus'))
  const rescue = new Rescue(5, 0, 0)
  const victimCopy = rescue.victims[0]
  const lost = rescue.lose(0)
  assert.ok(lost.some((event) => event.type === 'lost'))
  assert.equal(victimCopy.lost, true)

  // With no swimmers left a Spinosaurus hunts the boat, but ignores helicopters.
  const boatHunter = new Spinosauruses(13, [], 1)
  const boatEvents = advance(boatHunter, { kind: 'boat', x: 0, z: 0 }, 90)
  assert.ok(boatEvents.some((event) => event.type === 'threat' && event.target === 'boat'))
  assert.ok(boatEvents.some((event) => event.type === 'attack' && event.target === 'boat'))

  const helicopterPrey = victim()
  const helicopterObserver = { kind: 'helicopter', x: 0, z: 0 }
  const helicopterHunter = new Spinosauruses(13, [helicopterPrey], 2)
  const heliEvents = advance(helicopterHunter, helicopterObserver, 60)
  assert.ok(helicopterHunter.spinosauruses.every((spinosaurus) => spinosaurus.targetKind === 'victim'))
  assert.ok(!heliEvents.some((event) => event.target === 'boat'))

  // A charging Spinosaurus that loses its last valid target returns to patrol.
  const loneVictim = victim({ x: 10 })
  const stranded = new Spinosauruses(5, [loneVictim], 1)
  stranded.spinosauruses[0].state = 'charge'
  loneVictim.saved = true
  stranded.update(1 / 30, helicopterObserver, sea)
  assert.equal(stranded.spinosauruses[0].state, 'swim')
  assert.equal(stranded.threatCount, 0)

  // Ballistic damage degrades health and a kill sinks the body.
  const armoured = new Spinosauruses(1, [], 1)
  armoured.update(1 / 30, { kind: 'boat', x: 0, z: 0 }, sea)
  assert.ok(armoured.targets.length > 0)
  assert.equal(armoured.hit(0, 2).type, 'wounded')
  assert.equal(armoured.spinosauruses[0].health, 8)
  for (let i = 0; i < 3; i++) assert.equal(armoured.hit(0, 2).type, 'wounded')
  const killed = armoured.hit(0, 2)
  assert.equal(killed.type, 'killed')
  assert.equal(armoured.spinosauruses[0].state, 'dead')
  assert.equal(armoured.targets.length, 0)
  assert.equal(armoured.hit(0, 1), null)
  let maxSink = 0
  for (let i = 0; i < 30 * 5.2; i++) {
    armoured.update(1 / 30, { kind: 'boat', x: 0, z: 0 }, sea)
    maxSink = Math.min(maxSink, spinosaurusLift(armoured.spinosauruses[0]))
  }
  assert.ok(maxSink < -1, 'the dead Spinosaurus sinks')
  assert.equal(armoured.spinosauruses[0].state, 'gone')
})

test('Spinosaurus lift rises during a charge and sinks after death', () => {
  assert.equal(spinosaurusLift({ state: 'swim', stateTime: 0, deadTime: 0 }), 0)
  assert.ok(spinosaurusLift({ state: 'charge', stateTime: 0.35, deadTime: 0 }) > 0.1)
  assert.ok(spinosaurusLift({ state: 'dead', stateTime: 0, deadTime: 5 }) < -2)
})

test('Auto-fire recognises every threat kind and leads moving 3D targets', () => {
  for (const state of ['windup', 'lunge', 'dive', 'strike', 'charge']) {
    assert.equal(isThreat({ state }), true, state)
  }
  for (const state of ['circle', 'repel', 'flee', 'roam', 'retreat', 'swim', 'dead', 'gone', 'falling']) {
    assert.equal(isThreat({ state }), false, state)
  }
  assert.equal(threatKind({ kind: 'pterosaur', state: 'dive' }), 'pterosaur')
  assert.equal(threatKind({ kind: 'spinosaurus', state: 'charge' }), 'spinosaurus')
  assert.equal(threatKind({ state: 'swim' }), 'spinosaurus')
  assert.equal(threatKind({ state: 'lunge' }), 'shark')

  const ptero = {
    kind: 'pterosaur',
    id: 4,
    state: 'dive',
    x: 0,
    y: 32,
    z: -160,
    heading: 0,
    speed: 30,
    vx: 3,
    vy: -4,
    vz: -29,
  }
  assert.deepEqual(threatVelocity(ptero), [3, -4, -29])

  const mount = { x: 0, y: 2, z: 0, heading: 0, speed: 900, range: 1500 }
  const sol = lead(mount, ptero.x, ptero.y, ptero.z, 3, -29, -4)
  assert.ok(sol)
  const round = {
    x: mount.x,
    y: mount.y,
    z: mount.z,
    vx: sol.dir[0] * mount.speed,
    vy: sol.dir[1] * mount.speed,
    vz: sol.dir[2] * mount.speed,
    age: 0,
    life: mount.range / mount.speed,
    width: 0.08,
  }
  let x = ptero.x
  let y = ptero.y
  let z = ptero.z
  let hit = false
  const dt = 1 / 120
  for (let i = 0; i < 900 && !hit; i++) {
    x += 3 * dt
    y -= 4 * dt
    z -= 29 * dt
    stepTracers([round], dt, sea, undefined, {
      list: [{ kind: 'pterosaur', id: 4, x, y, z, radius: 1.2 }],
      hit: () => {
        hit = true
      },
    })
  }
  assert.equal(hit, true, 'the 3D lead solution intercepts a diving pterosaur')
})

test('pickTarget ranks every kind together and separates managers that share ids', () => {
  const mount = { x: 0, y: 2, z: 0, heading: 0, speed: 900, range: 1500 }
  const shark = {
    kind: 'shark',
    id: 1,
    state: 'lunge',
    x: -12,
    z: -90,
    heading: 0,
    speed: 13,
  }
  const spino = {
    kind: 'spinosaurus',
    id: 1,
    state: 'charge',
    x: 8,
    z: -100,
    heading: 0,
    speed: 14,
    vx: 0,
    vz: -14,
  }
  const ptero = {
    kind: 'pterosaur',
    id: 1,
    state: 'dive',
    x: 0,
    y: 30,
    z: -120,
    heading: 0,
    speed: 28,
    vx: 0,
    vy: 0,
    vz: -28,
  }
  const targets = [
    { kind: 'shark', id: 1, x: shark.x, y: 0, z: shark.z, radius: 1 },
    { kind: 'spinosaurus', id: 1, x: spino.x, y: 1, z: spino.z, radius: 1.4 },
    { kind: 'pterosaur', id: 1, x: ptero.x, y: ptero.y, z: ptero.z, radius: 1.6 },
  ]
  assert.equal(pickTarget(mount, [ptero, spino, shark], targets).fire?.kind, 'shark')
  assert.equal(pickTarget(mount, [ptero, spino], targets).fire?.kind, 'spinosaurus')
  const air = pickTarget(mount, [ptero], targets)
  assert.equal(air.fire?.kind, 'pterosaur')
  assert.equal(air.fire?.id, 1)
})

test('Summary, restart and predator UI copy stay present in the Indonesian shell', () => {
  assert.equal(formatMissionTime(0), '00:00')
  assert.equal(formatMissionTime(65.9), '01:05')
  assert.equal(formatMissionTime(-4), '00:00')
  assert.equal(formatMissionTime(3599), '59:59')

  const full = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const cut = full.indexOf('<!--\nThe MIT License')
  const html = cut === -1 ? full : full.slice(0, cut)
  for (const id of [
    'summary',
    'summary-title',
    'summary-text',
    'summary-saved',
    'summary-lost',
    'summary-time',
    'summary-kills',
    'summary-verdict',
    'summary-menu',
    'summary-restart',
    'start-screen',
    'start-title',
    'start-button',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `missing summary element #${id}`)
  }
  assert.ok(html.includes('aria-modal="true"'))
  const summary = html.match(/<section id="summary"[\s\S]*?<\/section>/)?.[0] ?? ''
  assert.ok(summary, 'sea summary markup is present')
  assert.match(summary, /id="summary-menu">Menu Utama</)
  assert.match(summary, /id="summary-restart">Main lagi</)
  assert.doesNotMatch(summary, /Lanjutkan|summary-resume/)
  assert.ok(html.includes('Mulai'))
  assert.ok(html.includes('Ringkasan misi'))
  assert.ok(html.includes('hiu, pterosaurus, dan spinosaurus'))
  assert.ok(html.includes('pterosaurus') && html.includes('spinosaurus'))
  assert.ok(html.includes('Tingkat kesulitan') && html.includes('Ekstrem'))
  assert.ok(!/underwater|menyeret|ke bawah/i.test(html))

  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  const hud = readFileSync(new URL('../src/rescue/hud.ts', import.meta.url), 'utf8')
  const controls = readFileSync(new URL('../src/simulation/controls.ts', import.meta.url), 'utf8')
  assert.match(main, /rescueEvents\.some\(\(e\) => e\.type === 'home'\)/)
  assert.match(main, /hud\.showSummary\(/)
  assert.match(main, /controls\.setSuspended\(true\)/)
  assert.match(main, /menu: \(\) => returnToSeaMenu\(\)/)
  assert.match(main, /function returnToSeaMenu\(/)
  assert.match(main, /function restartGame\(/)
  assert.match(main, /controls\.requireStart\(\)/)
  assert.match(main, /controls\.startPreparedMission\(\)/)
  assert.match(main, /run\+\+/)
  assert.match(main, /missionSeed\(0x6a09e667\)/)
  assert.match(main, /missionSeed\(0xbb67ae85\)/)
  assert.match(main, /sound\.pterosaur\('attack'/)
  assert.match(main, /sound\.spinosaurus\('dead'/)
  assert.match(hud, /class="eyebrow"|Ringkasan misi/)
  assert.match(hud, /summaryMenu = el<HTMLButtonElement>\('summary-menu'\)/)
  assert.match(hud, /this\.summaryMenu\.addEventListener\('click',[\s\S]*?this\.actions\.menu\?\.\(\)/)
  assert.match(hud, /this\.closeSummary\(false\)[\s\S]*?this\.actions\.menu\?\.\(\)/)
  assert.doesNotMatch(hud, /actions\.resume|summary-resume|summaryResume/)
  assert.match(controls, /startPreparedMission\(\)/)
  assert.match(controls, /setSuspended\(suspended: boolean\)/)
  assert.match(controls, /get paused\(\)[\s\S]*this\.suspended/)
  assert.ok(total >= 5)
})

test('Spinosaurus view follows buoyancy heave, wave slope and swims with its tail', () => {
  const view = readFileSync(new URL('../src/rescue/spinosaurus-view.ts', import.meta.url), 'utf8')
  const sim = readFileSync(new URL('../src/rescue/spinosauruses.ts', import.meta.url), 'utf8')
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  assert.match(view, /spinosaurus\.heave \+ spinosaurusLift/)
  assert.match(view, /wavePitch/)
  assert.match(view, /waveRoll/)
  assert.match(view, /sea\.height\(/)
  assert.match(view, /view\.tail\.rotation\.y/)
  assert.match(view, /wakeTimer/)
  assert.match(view, /procedural\.add\(body, tail\)/)
  assert.doesNotMatch(view, /procedural: spinosaurusGroup/)
  assert.match(sim, /HEAVE_STIFFNESS/)
  assert.match(sim, /HEAVE_DAMPING/)
  assert.match(sim, /DRAG/)
  assert.match(main, /spinosaurusView\.update\(ocean\.sea, time, dt,/)
})

test('Pterosaur view banks into turns and beats its wings with flight state', () => {
  const view = readFileSync(new URL('../src/rescue/pterosaur-view.ts', import.meta.url), 'utf8')
  const sim = readFileSync(new URL('../src/rescue/pterosaurs.ts', import.meta.url), 'utf8')
  assert.match(view, /turnRate/)
  assert.match(view, /Math\.atan2\(climb/)
  assert.match(view, /flapPhase/)
  assert.match(view, /rightWing\.rotation\.z/)
  assert.match(view, /leftWing\.rotation\.z/)
  assert.match(view, /sweep/)
  assert.match(view, /pterosaurKeelProfile/)
  assert.match(view, /procedural\.add\(body, rightWing, leftWing\)/)
  assert.doesNotMatch(view, /procedural: pterosaurGroup/)
  assert.match(sim, /AIR_ACCELERATION/)
  assert.match(sim, /AIR_DRAG/)
  assert.match(sim, /trimSpeed/)
  assert.match(sim, /cruiseSpeed/)
})

test('Ocean threat GLBs use unlit textured materials in the lightless sea scene', () => {
  const models = readFileSync(new URL('../src/rescue/ocean-threat-models.ts', import.meta.url), 'utf8')
  const materials = readFileSync(new URL('../src/render/gltf-spec-gloss.ts', import.meta.url), 'utf8')
  assert.match(materials, /KHR_materials_pbrSpecularGlossiness/)
  assert.match(materials, /diffuseTexture/)
  assert.match(materials, /assignTexture\(materialParams, 'map'/)
  assert.match(models, /SpecGlossMaterialPlugin/)
  assert.match(models, /useUnlitAssetMaterials\(scene\)/)
  assert.match(models, /new MeshBasicMaterial\(/)
  assert.match(models, /toneMapped: true/)
})

test('Replacement Spinosaurus GLB faces forward and swims low in the water', () => {
  const models = readFileSync(new URL('../src/rescue/ocean-threat-models.ts', import.meta.url), 'utf8')
  const view = readFileSync(new URL('../src/rescue/spinosaurus-view.ts', import.meta.url), 'utf8')
  assert.match(models, /spinosaurus: \{ file: 'spinosaurus2\.glb', rotationY: Math\.PI \}/)
  assert.match(models, /scene\.rotation\.y = source\.rotationY/)
  assert.ok(existsSync(new URL('../models/ocean-threats/spinosaurus2.glb', import.meta.url)))
  assert.ok(!existsSync(new URL('../models/ocean-threats/spinosaurus.glb', import.meta.url)))
  assert.match(view, /const modelScale = scaleOceanThreatModel\(model, 13\.5\)/)
  assert.match(view, /const swimDepth = model\.size\.y \* modelScale \* 0\.24/)
  assert.match(view, /imported\.position\.y = -swimDepth/)
})

test('Eel visible parts stay inside target volumes for both moray and leviathan styles', () => {
  for (const style of ['realistic', 'monster']) {
    const samples = eelVisibleSamples(style)
    assert.ok(samples.length >= 6)
    for (const sample of samples) {
      const covered = eelTargetParts.some((part) => {
        const d = Math.hypot(
          sample.localX - part.localX,
          sample.localY - part.localY,
          sample.localZ - part.localZ,
        )
        return d <= part.radius + 1e-9
      })
      assert.ok(covered, `${style} eel ${sample.name} is outside every target volume`)
    }
  }
})

test('Procedural eel view renders distinct moray and leviathan forms with shared sea finish', () => {
  const view = readFileSync(new URL('../src/rescue/eel-view.ts', import.meta.url), 'utf8')
  assert.match(view, /finishMaterial\(world\)/)
  assert.match(view, /yard\.loft\(/)
  assert.match(view, /applySwimWave/)
  assert.doesNotMatch(view, /MeshStandardMaterial/)

  const morayPeak = Math.max(...eelDorsalProfile('realistic').map((s) => s.rise))
  const leviathanPeak = Math.max(...eelDorsalProfile('monster').map((s) => s.rise))
  assert.ok(leviathanPeak > morayPeak * 2, 'leviathan dorsal fin is much taller than moray ribbon')
  assert.ok(
    Math.max(...eelPectoralProfile('monster').map(([, x]) => x)) >
      Math.max(...eelPectoralProfile('realistic').map(([, x]) => x)),
  )
  assert.ok(
    Math.max(...eelTailProfile('monster').map(([, y]) => y)) >
      Math.max(...eelTailProfile('realistic').map(([, y]) => y)),
  )
})

test('Craft-targeting threats escalate over mission duration for boats and helicopters', () => {
  assert.ok(difficultySettings.extreme.eelInterval < difficultySettings.standard.eelInterval)
  assert.ok(difficultySettings.standard.eelInterval < difficultySettings.relaxed.eelInterval)
  assert.ok(difficultySettings.extreme.eelCap > difficultySettings.relaxed.eelCap)

  // Eels start with 1 and escalate up to eelCap while chasing either craft.
  for (const kind of ['boat', 'helicopter']) {
    const eels = new Eels(31, 1, kind === 'boat' ? 'realistic' : 'monster', 'standard')
    assert.equal(eels.eels.length, 1)
    advance(eels, { kind, x: 500, z: 500 }, difficultySettings.standard.eelInterval * 2 + 5)
    assert.equal(eels.eels.length, 3)
    advance(eels, { kind, x: 500, z: 500 }, difficultySettings.standard.eelInterval * 4)
    assert.equal(eels.eels.length, 1 + difficultySettings.standard.eelCap)
  }

  // Pterosaur reinforcements target the active boat or helicopter directly.
  for (const kind of ['boat', 'helicopter']) {
    const flock = new Pterosaurs(41, [victim()], 1, 'standard')
    advance(flock, { kind, x: 400, y: 20, z: 400 }, difficultySettings.standard.pterosaurInterval * 2 + 5)
    const extras = flock.pterosaurs.slice(1)
    assert.equal(extras.length, 2)
    assert.ok(extras.every((p) => p.targetKind === kind))
  }

  // Spinosaurus reinforcements hunt the boat whenever a boat is active.
  const spinos = new Spinosauruses(43, [victim()], 1, 'standard')
  advance(spinos, { kind: 'boat', x: 400, z: 400 }, difficultySettings.standard.spinosaurusInterval * 2 + 5)
  const extraSpinos = spinos.spinosauruses.slice(1)
  assert.equal(extraSpinos.length, 2)
  assert.ok(extraSpinos.every((s) => s.targetKind === 'boat'))
})
