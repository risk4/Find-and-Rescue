import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import {
  A10Strike,
  a10BombGravity,
  a10BombPosition,
  a10PlanePose,
  a10PlanePosition,
  a10StrikeLeadSeconds,
  createA10StrikePlan,
} from '../src/simulation/a10-strike.ts'
import { ForestThreats, forestMissionSeconds } from '../src/simulation/forest-threats.ts'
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

test('A-10 finale starts five seconds before the five-minute forest mission ends', () => {
  assert.equal(a10StrikeLeadSeconds, 5)
  assert.equal(forestMissionSeconds, 300)
  assert.ok(a10BombGravity > 0)
  assert.ok(existsSync(new URL(`../${A10_MODEL_PATH}`, import.meta.url)), 'A-10 GLB asset is present')
})

test('A-10 plan assigns a bomb or cannon burst to every remaining threat before time runs out', () => {
  const plan = createA10StrikePlan(targets, player, heading)
  assert.equal(plan.duration, a10StrikeLeadSeconds)
  assert.equal(plan.targets, targets.length)
  assert.equal(plan.assignments.length, targets.length)
  assert.deepEqual(
    plan.assignments.map((a) => a.id).sort((a, b) => a - b),
    targets.map((t) => t.id),
  )
  for (const assignment of plan.assignments) {
    assert.equal(assignment.threat, true)
    assert.ok(['bomb', 'gun'].includes(assignment.method))
    assert.ok(assignment.at > 0 && assignment.at < a10StrikeLeadSeconds)
    assert.ok(assignment.startAt >= 0 && assignment.startAt < assignment.at)
    if (assignment.method === 'bomb') assert.ok(assignment.fall > 0)
    else assert.ok(assignment.burst > 0)
  }
  const methods = new Set(plan.assignments.map((a) => a.method))
  assert.ok(methods.has('bomb') && methods.has('gun'), 'mixed targets get bombs and cannon fire')
  for (const kind of ['giant', 'bear', 'tiger']) {
    for (const assignment of plan.assignments.filter((a) => a.kind === kind)) {
      assert.equal(assignment.method, 'bomb', `${kind} warrants a bomb`)
    }
  }
  // Impacts are sorted so the nearest threats are hit first and everything
  // finishes before the 05:00 countdown reaches the summary.
  const times = plan.assignments.map((a) => a.at)
  assert.deepEqual(times, [...times].sort((a, b) => a - b))
  assert.ok(Math.max(...times) < a10StrikeLeadSeconds)
  // The pass starts low in the chase camera's forward view, dips toward the
  // canopy, crosses over the player and climbs away down the flight line.
  const startAltitude = plan.start[1] - plan.focus.y
  const controlAltitude = plan.control[1] - plan.focus.y
  const endAltitude = plan.end[1] - plan.focus.y
  assert.ok(startAltitude > 10 && startAltitude < 50)
  assert.ok(controlAltitude < startAltitude)
  assert.ok(endAltitude > controlAltitude)
  assert.ok(Math.hypot(plan.start[0] - player.x, plan.start[2] - player.z) > 250)
  assert.ok(Math.hypot(plan.end[0] - player.x, plan.end[2] - player.z) > 250)
})

test('A-10 plan adds decorative bursts when few or no threats remain', () => {
  const empty = createA10StrikePlan([], player, 0)
  assert.equal(empty.targets, 0)
  assert.ok(empty.assignments.length >= 2)
  for (const assignment of empty.assignments) {
    assert.equal(assignment.threat, false)
    assert.equal(assignment.id, 0)
    assert.ok(assignment.at > 0 && assignment.at < a10StrikeLeadSeconds)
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

test('A-10 strike clock reports each impact once and re-aims pending targets', () => {
  const strike = new A10Strike()
  assert.equal(strike.active, false)
  assert.deepEqual(strike.update(0.1), [])
  const plan = strike.start(targets, player, heading)
  assert.equal(strike.active, true)
  assert.deepEqual(strike.update(0), [])
  assert.deepEqual(strike.update(-1), [])

  const events = []
  const step = 1 / 60
  for (let i = 0; i < 360; i++) {
    if (i === 30) {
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
  const moved = hits.find((e) => e.id === targets[0].id)
  assert.equal(moved.x, 99)
  assert.equal(moved.y, 3)
  assert.equal(moved.z, -77)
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
  const mid = a10PlanePose(plan, plan.duration * 0.5)
  for (const value of [mid.x, mid.y, mid.z, mid.heading, mid.pitch, mid.bank]) {
    assert.ok(Number.isFinite(value))
  }
  assert.ok(mid.y < plan.start[1], 'the pass dips low over the canopy')
  assert.ok(Math.abs(mid.pitch) < 0.6, 'the low pass stays believable')

  for (const bomb of plan.assignments.filter((a) => a.method === 'bomb')) {
    const release = a10PlanePosition(plan, bomb.startAt)
    const dropped = a10BombPosition(plan, bomb, bomb.startAt)
    assert.ok(Math.abs(dropped.x - release.x) < 1e-6)
    assert.ok(Math.abs(dropped.y - release.y) < 1e-6)
    assert.ok(Math.abs(dropped.z - release.z) < 1e-6)
    const impact = a10BombPosition(plan, bomb, bomb.at)
    assert.ok(Math.abs(impact.x - bomb.x) < 1e-6)
    assert.ok(Math.abs(impact.y - (bomb.y + bomb.height * 0.5)) < 1e-6)
    assert.ok(Math.abs(impact.z - bomb.z) < 1e-6)
  }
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
