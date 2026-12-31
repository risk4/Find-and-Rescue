import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import {
  A10Strike,
  a10AmmoCapacity,
  a10BombBlastRadius,
  a10BombDamage,
  a10BombGravity,
  a10BombGuidanceAccel,
  a10BombGuideAccel,
  a10BombPosition,
  a10BombVelocity,
  a10CruiseSpeed,
  a10GunBurstSeconds,
  a10GunDamage,
  a10GunMuzzleSpeed,
  a10GunRoundsPerBurst,
  a10GunSolution,
  a10MaxBank,
  a10PlanePose,
  a10PlanePosition,
  a10PlaneVelocity,
  a10StrikeLeadSeconds,
  a10TurnRadius,
  createA10StrikePlan,
} from '../src/simulation/a10-strike.ts'
import { ForestThreats, forestMissionSeconds, forestThreatSpecs } from '../src/simulation/forest-threats.ts'
import { A10_MODEL_PATH, makeA10StrikeView } from '../src/render/a10.ts'

const player = { x: 12, z: -36 }
const heading = 0.7

const targets = [
  { id: 1, kind: 'wolf', x: 20, y: 0, z: -40, radius: 0.8, height: 1.2 },
  { id: 2, kind: 'giant', x: 30, y: 1, z: -20, radius: 2.5, height: 5.6 },
  { id: 3, kind: 'zombie', x: 5, y: 0, z: -50, radius: 0.9, height: 1.9 },
  { id: 4, kind: 'bear', x: 40, y: 2, z: -60, radius: 1.3, height: 2.4 },
  { id: 5, kind: 'tiger', x: 10, y: 0, z: -10, radius: 1.2, height: 1.5 },
  { id: 6, kind: 'wolf', x: 22, y: 0, z: -30, radius: 0.8, height: 1.2 },
]

function scatterTargets(count) {
  let seed = 12345
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const kinds = ['wolf', 'bear', 'tiger', 'zombie', 'giant', 'monster', 'reaper', 'rhamph', 't90', 'merkava']
  return Array.from({ length: count }, (_, index) => {
    const angle = random() * Math.PI * 2
    const radius = 20 + random() * 120
    const kind = kinds[Math.floor(random() * kinds.length)]
    return {
      id: index + 1,
      kind,
      x: Math.sin(angle) * radius,
      y: 0,
      z: -Math.cos(angle) * radius,
      radius: kind === 't90' || kind === 'merkava' ? 3 : 1.5,
      height: kind === 't90' ? 2.4 : kind === 'merkava' ? 3.2 : 2,
    }
  })
}

test('A-10 finale starts five seconds before the five-minute forest mission ends', () => {
  assert.equal(a10StrikeLeadSeconds, 5)
  assert.equal(forestMissionSeconds, 300)
  assert.equal(a10BombGravity, 9.81)
  assert.ok(a10CruiseSpeed > 80 && a10CruiseSpeed < 220, 'realistic Warthog attack speed')
  assert.ok(a10MaxBank > 0 && a10MaxBank < Math.PI / 2)
  assert.ok(Math.abs(a10TurnRadius - a10CruiseSpeed ** 2 / (a10BombGravity * Math.tan(a10MaxBank))) < 1e-6)
  assert.ok(a10GunMuzzleSpeed > 900, 'GAU-8 muzzle velocity is around 1,070 m/s')
  assert.ok(existsSync(new URL(`../${A10_MODEL_PATH}`, import.meta.url)), 'A-10 GLB asset is present')
})

test('A-10 plan assigns a bomb or cannon burst to every remaining threat before time runs out', () => {
  const plan = createA10StrikePlan(targets, player, heading)
  assert.ok(plan.duration >= a10StrikeLeadSeconds, 'the attack pass itself can outlast the 5 s arrival lead')
  assert.equal(plan.targets, targets.length)
  assert.equal(plan.assignments.length, targets.length)
  assert.deepEqual(
    plan.assignments.map((a) => a.id).sort((a, b) => a - b),
    targets.map((t) => t.id),
  )
  for (const assignment of plan.assignments) {
    assert.equal(assignment.threat, true)
    assert.ok(['bomb', 'gun'].includes(assignment.method))
    assert.ok(assignment.at > 0 && assignment.at < plan.duration)
    assert.ok(assignment.startAt >= 0 && assignment.startAt < assignment.at)
    if (assignment.method === 'bomb') {
      assert.ok(assignment.fall > 0)
      assert.equal(assignment.weapon, 'bomb')
      assert.equal(assignment.blastRadius, a10BombBlastRadius)
    } else {
      assert.ok(assignment.burst > 0)
      assert.equal(assignment.weapon, 'autocannon')
      assert.equal(assignment.rounds, a10GunRoundsPerBurst)
      assert.equal(assignment.damage, assignment.rounds * a10GunDamage)
    }
  }
  const methods = new Set(plan.assignments.map((a) => a.method))
  assert.ok(methods.has('bomb') && methods.has('gun'), 'mixed targets get bombs and cannon fire')
  for (const kind of ['giant', 'bear', 'tiger']) {
    for (const assignment of plan.assignments.filter((a) => a.kind === kind)) {
      assert.equal(assignment.method, 'bomb', `${kind} warrants a bomb`)
    }
  }
  // Impacts are sorted so the nearest threats are hit first and everything
  // finishes before the pass ends (and before the summary can appear).
  const times = plan.assignments.map((a) => a.at)
  assert.deepEqual(times, [...times].sort((a, b) => a - b))
  assert.ok(Math.max(...times) < plan.duration)
  // The first pass runs low over the canopy, approaching from the chase
  // camera's forward view and climbing out down the flight line.
  const startAltitude = plan.start[1] - plan.focus.y
  const controlAltitude = plan.control[1] - plan.focus.y
  const endAltitude = plan.end[1] - plan.focus.y
  assert.ok(startAltitude > 30)
  assert.ok(controlAltitude < startAltitude)
  assert.ok(endAltitude > controlAltitude)
  assert.ok(Math.hypot(plan.start[0] - player.x, plan.start[2] - player.z) > 250)
  assert.ok(Math.hypot(plan.end[0] - player.x, plan.end[2] - player.z) > 250)
})

test('Many scattered threats force multiple physically flown attack passes', () => {
  const scattered = scatterTargets(32)
  const plan = createA10StrikePlan(scattered, { x: 0, z: 0 }, 0)
  assert.equal(plan.targets, 32)
  const real = plan.assignments.filter((a) => a.threat)
  assert.equal(real.length, 32)
  assert.equal(new Set(real.map((a) => a.id)).size, 32, 'every threat is assigned exactly once')
  assert.ok(plan.passes >= 2, 'scattered targets cannot all be handled in one 5 s pass')
  assert.ok(plan.duration > a10StrikeLeadSeconds * 2, 'the strike lasts as long as the passes require')
  assert.ok(Math.max(...real.map((a) => a.at)) > a10StrikeLeadSeconds, 'impacts continue past five seconds')
  assert.ok(real.some((a) => a.method === 'bomb') && real.some((a) => a.method === 'gun'))
  const totalRounds = real
    .filter((a) => a.method === 'gun')
    .reduce((sum, a) => sum + a.rounds, 0)
  assert.ok(totalRounds <= a10AmmoCapacity, 'cannon bursts stay within GAU-8 ammunition')
  for (const tank of real.filter((a) => a.kind === 't90' || a.kind === 'merkava')) {
    assert.equal(tank.method, 'bomb', 'every armoured target receives a 500 lb bomb')
  }
})

test('A-10 flight path obeys constant speed and coordinated banked turns', () => {
  const plan = createA10StrikePlan(scatterTargets(32), { x: 0, z: 0 }, 0)
  let previous = a10PlanePosition(plan, 0)
  const step = 0.05
  for (let t = step; t < plan.duration - step; t += step) {
    const current = a10PlanePosition(plan, t)
    const moved = Math.hypot(current.x - previous.x, current.y - previous.y, current.z - previous.z)
    // The discrete sample occasionally straddles a leg boundary, so allow a
    // small integration tolerance around the cruise speed.
    assert.ok(Math.abs(moved / step - a10CruiseSpeed) < 4, `speed stays near cruise at t=${t.toFixed(2)}`)
    previous = current
    const pose = a10PlanePose(plan, t)
    assert.ok(Math.abs(pose.bank) <= a10MaxBank + 1e-6, 'bank never exceeds the Warthog limit')
    assert.ok(Number.isFinite(pose.pitch) && Math.abs(pose.pitch) < 0.35)
  }
  const arcs = plan.legs.filter((leg) => leg.kind === 'arc')
  assert.ok(arcs.length > 0, 'the multi-pass plan uses banked turns')
  for (const arc of arcs) {
    assert.ok(Math.abs(Math.abs(arc.bank) - a10MaxBank) < 1e-6, 'turns use the maximum coordinated bank')
    assert.ok(Math.abs(arc.radius - a10TurnRadius) < 1e-6, 'turn radius follows v² / (g·tan bank)')
    const rate = a10CruiseSpeed / arc.radius
    assert.ok(Math.abs(Math.abs(arc.turnRate) - rate) < 1e-6)
    const local = arc.duration * 0.5
    const pose = a10PlanePose(plan, arc.startTime + local)
    assert.equal(pose.bank, arc.bank)
    assert.ok(Math.abs(pose.pitch) < 1e-9)
  }
  // The path is continuous at every leg boundary.
  for (let i = 1; i < plan.legs.length; i++) {
    const boundary = plan.legs[i].startTime
    const before = a10PlanePosition(plan, boundary - 1e-4)
    const at = a10PlanePosition(plan, boundary)
    assert.ok(Math.hypot(at.x - before.x, at.y - before.y, at.z - before.z) < 0.05)
  }
})

test('Bombs inherit aircraft velocity, fall under gravity, and steer only within fin limits', () => {
  const plan = createA10StrikePlan(targets, player, heading)
  const bombs = plan.assignments.filter((a) => a.method === 'bomb')
  assert.ok(bombs.length > 0)
  for (const bomb of bombs) {
    const release = a10PlanePosition(plan, bomb.startAt)
    const dropped = a10BombPosition(plan, bomb, bomb.startAt)
    assert.ok(Math.abs(dropped.x - release.x) < 1e-6)
    assert.ok(Math.abs(dropped.y - release.y) < 1e-6)
    assert.ok(Math.abs(dropped.z - release.z) < 1e-6)
    const planeVelocity = a10PlaneVelocity(plan, bomb.startAt)
    const initialVelocity = a10BombVelocity(plan, bomb, bomb.startAt)
    assert.ok(Math.abs(initialVelocity.x - planeVelocity.x) < 1e-6)
    assert.ok(Math.abs(initialVelocity.y - planeVelocity.y) < 1e-6)
    assert.ok(Math.abs(initialVelocity.z - planeVelocity.z) < 1e-6)
    // Vertical motion is pure gravity: y = y0 + vy·t − ½g·t².
    const late = a10BombPosition(plan, bomb, bomb.startAt + 0.6)
    assert.ok(
      Math.abs(
        late.y -
          (release.y + planeVelocity.y * 0.6 - 0.5 * a10BombGravity * 0.6 * 0.6),
      ) < 1e-6,
      'vertical drop follows y = y0 + vy·t − ½g·t²',
    )
    assert.ok(
      a10BombGuidanceAccel(plan, bomb) <= a10BombGuideAccel + 1e-6,
      'fin steering stays within the guided bomb g limit',
    )
    const impact = a10BombPosition(plan, bomb, bomb.at)
    assert.ok(Math.abs(impact.x - bomb.x) < 1e-6)
    assert.ok(Math.abs(impact.y - (bomb.y + bomb.height * 0.5)) < 1e-6)
    assert.ok(Math.abs(impact.z - bomb.z) < 1e-6)
  }
})

test('GAU-8 cannon bursts use a ballistic lead-and-drop solution', () => {
  const plan = createA10StrikePlan(targets, player, heading)
  const guns = plan.assignments.filter((a) => a.method === 'gun')
  assert.ok(guns.length > 0)
  let totalRounds = 0
  for (const gun of guns) {
    const burst = gun.burst
    assert.equal(burst, a10GunBurstSeconds)
    const midTime = gun.startAt + burst * 0.5
    const from = a10PlanePosition(plan, midTime)
    const aircraftVelocity = a10PlaneVelocity(plan, midTime)
    const aim = { x: gun.x, y: gun.y + gun.height * 0.55, z: gun.z }
    const solution = a10GunSolution(from, aircraftVelocity, aim)
    assert.ok(solution)
    assert.ok(solution.timeOfFlight > 0.2 && solution.timeOfFlight < 1.2)
    assert.ok(Math.abs(gun.at - (midTime + solution.timeOfFlight)) < 1e-6)
    const t = solution.timeOfFlight
    const hit = {
      x: from.x + solution.vx * t,
      y: from.y + solution.vy * t - 0.5 * a10BombGravity * t * t,
      z: from.z + solution.vz * t,
    }
    assert.ok(Math.hypot(hit.x - aim.x, hit.y - aim.y, hit.z - aim.z) < 1e-4, 'round lands on the aimpoint')
    totalRounds += gun.rounds
  }
  assert.ok(totalRounds <= a10AmmoCapacity)
})

test('One 500 lb bomb destroys T-90M3 and Merkava Mark IV tanks', () => {
  for (const kind of ['t90', 'merkava']) {
    const spec = forestThreatSpecs[kind]
    assert.equal(spec.armor.bomb, 1)
    const threats = new ForestThreats(0x55)
    const tank = threats.seedAmbient(kind, 0, 0, 0)
    assert.equal(tank.kind, kind)
    // A bomb detonating right on the tank deals centre blast damage even after
    // the standard blast falloff and still exceeds the tank's hit points.
    const centerDamage = a10BombDamage * 0.64 * spec.armor.bomb
    assert.ok(centerDamage >= spec.health, `one bomb centre hit kills ${kind}`)
    const events = threats.blast(0, 0, a10BombBlastRadius, a10BombDamage, 0, 'bomb')
    assert.equal(events.filter((e) => e.type === 'killed').length, 1)
    assert.equal(threats.count, 0)
  }
  // An off-centre near miss still kills a T-90, while a far miss does not.
  const near = new ForestThreats(0x66)
  near.seedAmbient('t90', 5, 0, 0)
  assert.equal(
    near.blast(0, 0, a10BombBlastRadius, a10BombDamage, 0, 'bomb').filter((e) => e.type === 'killed').length,
    1,
  )
  const far = new ForestThreats(0x67)
  far.seedAmbient('merkava', 40, 0, 0)
  assert.equal(far.blast(0, 0, a10BombBlastRadius, a10BombDamage, 0, 'bomb').length, 0)
})

test('A-10 plan adds decorative bursts when few or no threats remain', () => {
  const empty = createA10StrikePlan([], player, 0)
  assert.equal(empty.targets, 0)
  assert.ok(empty.assignments.length >= 2)
  for (const assignment of empty.assignments) {
    assert.equal(assignment.threat, false)
    assert.equal(assignment.id, 0)
    assert.ok(assignment.at > 0 && assignment.at < empty.duration)
  }
  assert.ok(empty.assignments.some((a) => a.method === 'bomb'))
  assert.ok(empty.assignments.some((a) => a.method === 'gun'))

  const one = createA10StrikePlan([targets[0]], player, heading)
  assert.equal(one.targets, 1)
  const real = one.assignments.filter((a) => a.threat)
  assert.equal(real.length, 1)
  assert.equal(real[0].id, 1)
  assert.ok(one.assignments.length > real.length, 'single kill still gets a lively finale')
  // Two gun-only animals still receive at least one bomb and one cannon burst.
  const wolves = createA10StrikePlan(
    [
      { id: 10, kind: 'wolf', x: 0, y: 0, z: 0 },
      { id: 11, kind: 'wolf', x: 5, y: 0, z: 5 },
    ],
    { x: 0, z: 0 },
    0,
  )
  const methods = new Set(wolves.assignments.map((a) => a.method))
  assert.ok(methods.has('bomb') && methods.has('gun'))
})

test('A-10 strike clock reports each impact once and retires the finished multi-pass plan', () => {
  const strike = new A10Strike()
  assert.equal(strike.active, false)
  assert.deepEqual(strike.update(0.1), [])
  const plan = strike.start(targets, player, heading)
  assert.equal(strike.active, true)
  assert.deepEqual(strike.update(0), [])
  assert.deepEqual(strike.update(-1), [])

  const events = []
  const step = 1 / 60
  const steps = Math.ceil((plan.duration + 0.5) / step)
  const originalAim = new Map(plan.assignments.map((a) => [a.id, { x: a.x, z: a.z }]))
  for (let i = 0; i < steps; i++) {
    if (i === 30) {
      // Targets moving after release cannot make the already-flying weapons
      // teleport or change their impact point.
      strike.syncTargets([{ ...targets[0], x: 99, y: 3, z: -77 }])
    }
    events.push(...strike.update(step))
  }
  const hits = events.filter((e) => e.type === 'strike')
  const ends = events.filter((e) => e.type === 'end')
  assert.equal(hits.length, targets.length)
  assert.equal(ends.length, 1)
  assert.equal(strike.elapsed, plan.duration)
  assert.equal(strike.active, false, 'the finished pass retires so waves and the next call can resume')
  assert.equal(strike.plan, null)
  assert.deepEqual(
    hits.map((e) => e.id).sort((a, b) => a - b),
    targets.map((t) => t.id),
  )
  const frozen = hits.find((e) => e.id === targets[0].id)
  assert.equal(frozen.x, originalAim.get(targets[0].id).x)
  assert.equal(frozen.z, originalAim.get(targets[0].id).z)
  for (const hit of hits) {
    assert.ok(hit.at === undefined)
    assert.ok(hit.x !== undefined && Number.isFinite(hit.x))
  }

  // Calling update again after the pass does not replay anything.
  assert.deepEqual(strike.update(0.5), [])
  strike.reset()
  assert.equal(strike.active, false)
  assert.equal(strike.elapsed, 0)
})

test('A-10 flight pose and bomb drop follow the planned trajectory', () => {
  const plan = createA10StrikePlan(targets, player, heading)
  const start = a10PlanePosition(plan, 0)
  const end = a10PlanePosition(plan, plan.duration)
  assert.ok(Math.abs(start.x - plan.start[0]) < 1e-9 && Math.abs(start.y - plan.start[1]) < 1e-9)
  assert.ok(Math.abs(end.z - plan.end[2]) < 1e-9)
  const samples = [0, plan.duration * 0.25, plan.duration * 0.5, plan.duration * 0.75, plan.duration]
  for (const t of samples) {
    const pose = a10PlanePose(plan, t)
    for (const value of [pose.x, pose.y, pose.z, pose.heading, pose.pitch, pose.bank]) {
      assert.ok(Number.isFinite(value))
    }
  }
  const lowPoint = a10PlanePosition(plan, plan.assignments[0].at)
  assert.ok(lowPoint.y < plan.start[1], 'the pass flies below its transit altitude')
})

test('waves stop spawning while the A-10 strike clears the forest', () => {
  const threats = new ForestThreats(0x2f6e2b1d, 1)
  const events = []
  for (let i = 0; i < 300; i++) events.push(...threats.update(0.1, { x: 0, z: 0 }, false))
  assert.equal(events.length, 0)
  assert.equal(threats.count, 0)
  assert.equal(threats.wave, 0)

  let spawned = false
  for (let i = 0; i < 60; i++) {
    if (threats.update(0.1, { x: 0, z: 0 }).some((e) => e.type === 'wave')) spawned = true
  }
  assert.equal(spawned, true)
  assert.ok(threats.count > 0)
})

test('A-10 renderer builds without a DOM and animates a full strike pass', () => {
  const view = makeA10StrikeView()
  assert.ok(view.group.children.length > 0)
  view.update(null, 0, 0)
  const plan = createA10StrikePlan(targets, player, heading)
  for (let t = 0; t <= plan.duration + 0.1; t += 1 / 30) {
    view.update(plan, Math.min(plan.duration, t), 1 / 30)
  }
  assert.equal(view.group.visible, true)
  // Once the simulation retires the finished plan, only the aircraft disappears;
  // lingering blast effects keep fading through the null-plan update.
  view.update(null, plan.duration, 1 / 30)
  assert.equal(view.group.children[0].visible, false)
  view.clear()
  view.update(null, 0, 0)
})

test('forest success summary shows congratulations with a comic burst, failure does not', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const hud = readFileSync(new URL('../src/forest/hud.ts', import.meta.url), 'utf8')
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')

  assert.ok(html.includes('id="forest-comic-burst"'))
  assert.match(html, /id="forest-comic-burst"[^>]*hidden/)
  assert.ok(html.includes('SELAMAT!'))
  assert.ok(html.includes('BANTUAN TIBA'))
  assert.match(html, /#forest-summary\[data-outcome='success'\] #forest-comic-burst:not\(\[hidden\]\)/)
  assert.match(html, /@keyframes comic-burst-pop/)
  assert.match(html, /prefers-reduced-motion: no-preference[\s\S]*?comic-burst-pop/)
  assert.ok(html.indexOf('id="forest-comic-burst"') < html.indexOf('id="forest-summary-title"'))

  assert.match(hud, /Selamat! Bantuan telah tiba/)
  assert.ok(hud.includes('A-10 Warthog datang tepat waktu'))
  assert.ok(hud.includes('A-10 Warthog datang sebagai bantuan'))
  assert.ok(hud.includes('beberapa lintasan serang'))
  assert.ok(hud.includes('Satu bom yang tepat sasaran sudah cukup menghancurkan tank T-90M3 maupun Merkava Mark IV'))
  assert.match(hud, /this\.comicBurst\.hidden = !stats\.survived/)
  assert.match(hud, /reset\(\)[\s\S]*?this\.comicBurst\.hidden = true/)
  assert.match(hud, /closeSummary\(\)[\s\S]*?this\.comicBurst\.hidden = true/)

  assert.match(main, /new A10Strike\(\)/)
  assert.match(main, /makeA10StrikeView\(\)/)
  assert.match(main, /forestTime >= forestMissionSeconds - a10StrikeLeadSeconds/)
  assert.match(main, /a10Strike\.update\(dt\)/)
  assert.match(main, /a10Strike\.syncTargets\(strikeTargets\(\)\)/)
  assert.match(main, /applyForestThreatHit\(/)
  assert.match(main, /a10View\.update\(a10Strike\.plan, a10Strike\.elapsed, dt\)/)
  assert.match(main, /forestThreats\.update\(dt, landVehicle\.position, !a10Strike\?\.plan\)/)
  assert.match(main, /a10Strike\?\.reset\(\)/)
  assert.match(main, /a10View\?\.clear\(\)/)
  // The summary waits for an in-progress A-10 strike after 05:00 to finish.
  assert.match(main, /const strikeStillActive = Boolean\(a10Strike\?\.plan\)/)
  assert.match(main, /forestTime >= forestMissionSeconds && !strikeStillActive/)
})

test('forest HUD calls the A-10 with earned points and moves help into Settings → Bantuan', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const hud = readFileSync(new URL('../src/forest/hud.ts', import.meta.url), 'utf8')
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  const controls = readFileSync(new URL('../src/simulation/controls.ts', import.meta.url), 'utf8')

  // The old HUD help button is gone: "Pertolongan" now calls air support.
  assert.doesNotMatch(html, /id="forest-action-help"/)
  assert.doesNotMatch(hud, /forest-action-help/)
  assert.doesNotMatch(hud, /<span>Pertolongan<\/span>/)
  assert.match(html, /id="forest-action-air"[^>]*data-state="waiting"[^>]*aria-disabled="true"/)
  assert.ok(html.includes('<span>Bantuan Udara</span>'))
  assert.match(html, /id="forest-air-cost">100 Poin<\/small>/)
  assert.match(html, /<span>Poin<\/span> <b id="forest-points" data-ready="false">0<\/b>/)
  assert.match(html, /#forest-action-air|\.forest-action-air/)
  assert.match(html, /#forest-points/)

  // Help lives under Settings → Bantuan and is only shown in the forest menu.
  assert.match(
    html,
    /<div class="group" data-forest>\s*<span id="settings-help-title">Bantuan<\/span>[\s\S]*?id="settings-help-open"/,
  )
  assert.ok(html.includes('Buka Bantuan'))
  assert.match(
    hud,
    /this\.settingsHelpOpen\.addEventListener\('click', \(\) => \{\s*window\.dispatchEvent\(new Event\('storm-settings-close'\)\)\s*this\.toggleHelp\(true\)/,
  )
  assert.match(controls, /window\.addEventListener\('storm-settings-close', \(\) => showSettings\(false\)\)/)
  assert.ok(hud.includes('Pengaturan → Bantuan'))
  assert.ok(hud.includes('Setelah poin mencapai 100'))

  // HUD state reflects points, the cost, and an in-progress strike.
  assert.match(hud, /forestAirSupportCost/)
  assert.match(hud, /this\.airSupport\.addEventListener\('click', \(\) => this\.actions\.airSupport\?\.\(\)\)/)
  assert.match(hud, /this\.syncAirSupport\(Math\.max\(0, Math\.floor\(state\.points \?\? 0\)\), Boolean\(state\.airSupportActive\), airCost\)/)
  assert.match(hud, /this\.airSupport\.setAttribute\('aria-disabled', String\(!ready\)\)/)
  assert.match(hud, /this\.airSupport\.dataset\.state = state/)

  // Calling in the strike spends points and reuses the A-10 strike simulation.
  assert.match(main, /airSupport: \(\) => callForestAirSupport\(\)/)
  assert.match(main, /function callForestAirSupport\(\)/)
  assert.match(main, /if \(!forestThreats\.spendPoints\(forestAirSupportCost\)\)/)
  assert.match(main, /a10Strike\.start\(strikeTargets\(\), landVehicle\.position, landVehicle\.heading\)/)
  assert.match(main, /points: forestThreats\?\.points \?\? 0/)
  assert.match(main, /airSupportActive: Boolean\(a10Strike\?\.plan\)/)
  assert.match(main, /announceAirSupportReady\(pointsBefore\)/)
})
