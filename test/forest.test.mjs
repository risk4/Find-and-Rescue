import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import {
  groundHeight,
  streamCenterX,
  terrainExtent,
  terrainGrid,
  terrainHeight,
  trailCenterX,
  trailDeckHeight,
  trailHalfWidth,
  trailLift,
  trailShoulder,
} from '../src/simulation/terrain.ts'
import { formatForestAmmo, formatForestFuel, formatForestProgress, formatForestTime } from '../src/forest/hud.ts'
import {
  highValueForestThreatKinds,
  isHighValueForestThreat,
} from '../src/simulation/forest-threats.ts'
import {
  ForestWeather,
  forestWeatherModes,
  forestWeatherParams,
  forestWeatherSpecs,
  isForestWeatherMode,
} from '../src/simulation/forest-weather.ts'
import { MudSpray } from '../src/render/mud-spray.ts'

test('automatic TOW fire reserves missiles for giant, monster, bear, tiger and tank threats', () => {
  assert.deepEqual([...highValueForestThreatKinds].sort(), ['bear', 'giant', 'merkava', 'monster', 't90', 'tiger'])
  for (const kind of ['giant', 'monster', 'bear', 'tiger', 't90', 'merkava']) {
    assert.equal(isHighValueForestThreat(kind), true, `${kind} justifies a TOW`)
  }
  for (const kind of ['wolf', 'zombie', 'reaper', 'rhamph', 'shark', undefined]) {
    assert.equal(isHighValueForestThreat(kind), false, `${kind} does not justify a TOW`)
  }
})

test('forest weather catalogs clear, dark cloudy, fog and snow', () => {
  assert.deepEqual(forestWeatherModes, ['clear', 'cloudy', 'fog', 'snow'])
  for (const mode of forestWeatherModes) {
    assert.equal(isForestWeatherMode(mode), true)
    assert.equal(forestWeatherSpecs[mode].id, mode)
  }
  assert.equal(isForestWeatherMode('rain'), false)
  assert.equal(isForestWeatherMode(null), false)
  const { clear, cloudy, fog, snow } = forestWeatherSpecs
  assert.ok(clear.fogFar > cloudy.fogFar && cloudy.fogFar > fog.fogFar)
  assert.ok(clear.sun > cloudy.sun && clear.sun > fog.sun && clear.sun > snow.sun)
  assert.equal(clear.snow, 0)
  assert.equal(snow.snow, 1)
  assert.ok(fog.fogNear < clear.fogNear)
})

test('ForestWeather snaps, blends and tracks the selected mode', () => {
  const weather = new ForestWeather('clear')
  assert.deepEqual(weather.current, forestWeatherParams(forestWeatherSpecs.clear))
  assert.equal(weather.setMode('snow', true), true)
  assert.equal(weather.mode, 'snow')
  assert.deepEqual(weather.current, forestWeatherParams(forestWeatherSpecs.snow))
  assert.equal(weather.setMode('snow'), false)

  weather.setMode('fog')
  const clearSnow = { ...weather.current }
  weather.update(0)
  weather.update(-1)
  assert.deepEqual(weather.current, clearSnow, 'non-positive dt does not blend')
  weather.update(0.5)
  assert.ok(weather.current.fogFar < forestWeatherSpecs.snow.fogFar)
  assert.ok(weather.current.fogFar > forestWeatherSpecs.fog.fogFar)
  assert.ok(weather.current.snow > 0 && weather.current.snow < 1)
  assert.ok(weather.current.fogNear > forestWeatherSpecs.fog.fogNear)
  assert.ok(weather.current.fogNear < forestWeatherSpecs.snow.fogNear)
  for (let i = 0; i < 120; i++) weather.update(0.1)
  for (const [key, value] of Object.entries(forestWeatherParams(forestWeatherSpecs.fog))) {
    assert.ok(Math.abs(weather.current[key] - value) < 1e-3, key)
  }
})

test('forest terrain keeps the winding trail corridor level and cuts a left-bank creek', () => {
  for (const z of [-400, -120, 0, 175, 400]) {
    const cx = trailCenterX(z)
    assert.equal(terrainHeight(cx, z), 0)
    assert.equal(terrainHeight(cx + 6.5, z), 0)
    assert.equal(groundHeight(cx, z), trailDeckHeight, 'trail surface sits on the drawn road deck')
    assert.equal(groundHeight(cx + 6.5, z), 0, 'grass beside the trail stays at bare floor level')
    const sx = streamCenterX(z)
    assert.ok(
      terrainHeight(sx, z) < terrainHeight(cx, z) - 0.2 &&
        terrainHeight(sx, z) < terrainHeight(sx - 7, z) - 0.55,
      'creek bed cuts below the trail corridor and left bank',
    )
  }
  let maxHeight = 0
  for (let x = 20; x <= 150; x += 10) {
    for (let z = -400; z <= 400; z += 40) {
      const wx = trailCenterX(z) + x
      const h = terrainHeight(wx, z)
      assert.ok(Number.isFinite(h))
      assert.ok(Math.abs(h) < 35)
      maxHeight = Math.max(maxHeight, Math.abs(h))
      assert.equal(groundHeight(wx, z), h, 'trail deck only exists over the road ribbon')
    }
  }
  assert.ok(maxHeight > 1, 'off-road terrain should not be flat')
})

test('Mud spray only kicks up on the dirt trail and creek, not on grass', () => {
  const spray = new MudSpray()
  const positions = spray.object.geometry.getAttribute('position')
  const activeDrops = () => {
    let count = 0
    for (let i = 0; i < positions.count; i++) {
      if (positions.getY(i) > -100) count++
    }
    return count
  }
  const vehicleAt = (x, z, speed = 8) => {
    const position = new Vector3(x, groundHeight(x, z), z)
    return {
      position,
      velocity: new Vector3(0, 0, speed),
      heading: 0,
      speed,
      spec: { track: 2.4, wheelbase: 4.2 },
      local(point, lx, ly, lz) {
        return point.set(position.x + lx, position.y + ly, position.z + lz)
      },
    }
  }

  const grass = vehicleAt(trailCenterX(0) + 30, 0)
  for (let i = 0; i < 10; i++) spray.update(grass, 0.1)
  assert.equal(activeDrops(), 0, 'grass does not throw dirt spray')

  const road = vehicleAt(trailCenterX(0), 0)
  spray.update(road, 0.2)
  assert.ok(activeDrops() > 0, 'dirt road kicks up mud')

  spray.clear()
  assert.equal(activeDrops(), 0)
  const creek = vehicleAt(streamCenterX(0), 0)
  spray.update(creek, 0.2)
  assert.ok(activeDrops() > 0, 'creek still splashes water')

  spray.object.geometry.dispose()
  spray.object.material.dispose()
})

test('trail deck is level across the winding road and ramps smoothly down to the forest floor', () => {
  assert.ok(trailHalfWidth * 2 < 9.5 + 1e-9, 'road ribbon stays inside the flat corridor')
  assert.ok(trailShoulder > 0 && trailShoulder < trailHalfWidth)
  for (const z of [-1900, -300, 0, 540, 1900]) {
    const cx = trailCenterX(z)
    for (let x = 0; x <= trailHalfWidth; x += 0.05) {
      assert.ok(Math.abs(groundHeight(cx + x, z) - groundHeight(cx - x, z)) < 1e-12, 'deck profile is symmetric')
      const lift = trailLift(cx + x, z)
      assert.ok(lift >= 0 && lift <= trailDeckHeight)
      assert.ok(Math.abs(groundHeight(cx + x, z) - terrainHeight(cx + x, z) - lift) < 1e-12)
    }
    assert.equal(trailLift(cx, z), trailDeckHeight)
    assert.ok(Math.abs(trailLift(cx + trailHalfWidth - trailShoulder, z) - trailDeckHeight) < 1e-12)
    assert.ok(trailLift(cx + trailHalfWidth, z) < 1e-12)
    assert.equal(trailLift(cx + trailHalfWidth + 3, z), 0)
  }
  // No vertical step at the road edge for the suspension to trip over.
  const step = 0.01
  let steepest = 0
  for (let x = 0; x <= trailHalfWidth + 1; x += step) {
    steepest = Math.max(steepest, Math.abs(trailLift(x + step, 0) - trailLift(x, 0)) / step)
  }
  assert.ok(steepest <= trailDeckHeight / trailShoulder + 1e-9, `trail ramp slope ${steepest}`)
  // The drawn floor mesh samples terrainHeight, so wheels and camera use groundHeight.
  const forest = readFileSync(new URL('../src/render/forest.ts', import.meta.url), 'utf8')
  const columns = forest.match(/const columns = \[[\s\S]*?\]/)?.[0] ?? ''
  for (const stop of [
    '-trailHalfWidth',
    '-trailHalfWidth + trailShoulder',
    '-trailHalfWidth / 2',
    'trailHalfWidth / 2',
    'trailHalfWidth - trailShoulder',
    'trailHalfWidth',
  ]) {
    assert.ok(columns.includes(stop), `road ribbon samples break point ${stop}`)
  }
  assert.ok(columns.includes('0,'), 'road ribbon is level across the trail centre')
  assert.match(forest, /positions\.push\(cx \+ x, trailLift\(cx \+ x, z\), z\)/, 'road ribbon follows trailCenterX(z)')
  assert.doesNotMatch(forest, /road\.position\.y = /, 'road deck height lives in the ribbon, not an offset mesh')
})

test('rendered forest floor follows the terrain and stays beneath the raised trail deck', () => {
  const cellOf = (lines, value) => {
    let lo = 0
    let hi = lines.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (lines[mid] <= value) lo = mid
      else hi = mid
    }
    return lo
  }
  const meshHeight = (xs, zs, x, z) => {
    const c = cellOf(xs, x)
    const r = cellOf(zs, z)
    const tx = (x - xs[c]) / (xs[c + 1] - xs[c])
    const tz = (z - zs[r]) / (zs[r + 1] - zs[r])
    const h00 = terrainHeight(xs[c], zs[r])
    const h10 = terrainHeight(xs[c + 1], zs[r])
    const h01 = terrainHeight(xs[c], zs[r + 1])
    const h11 = terrainHeight(xs[c + 1], zs[r + 1])
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz
  }
  const full = terrainGrid(false)
  const compact = terrainGrid(true)
  for (const { xs, zs } of [full, compact]) {
    assert.equal(xs[0], -terrainExtent)
    assert.equal(xs[xs.length - 1], terrainExtent)
    assert.equal(zs[0], -terrainExtent)
    assert.equal(zs[zs.length - 1], terrainExtent)
    assert.ok(xs.includes(0) && zs.includes(0), 'grid lines cross the trail centre')
    for (let i = 1; i < xs.length; i++) assert.ok(xs[i] > xs[i - 1], 'grid lines are strictly increasing')
    for (let i = 1; i < zs.length; i++) assert.ok(zs[i] > zs[i - 1])
  }
  assert.ok(compact.xs.length * compact.zs.length < full.xs.length * full.zs.length * 0.6)
  const origin = full.xs.indexOf(0)
  assert.ok(full.xs[origin + 1] - full.xs[origin] <= 2.5, 'fine cells around the trail')
  // The dirt trail is a raised ribbon (trailLift): the floor mesh must stay
  // beneath the road surface so grass never lifts through it along the trail.
  for (let z = -1900; z <= 1900; z += 13.7) {
    const cx = trailCenterX(z)
    for (let x = -trailHalfWidth; x <= trailHalfWidth; x += 0.25) {
      const wx = cx + x
      const floor = meshHeight(full.xs, full.zs, wx, z)
      const deck = trailLift(wx, z)
      assert.ok(floor < 0.01, `trail pokes through at ${wx}, ${z}`)
      if (deck > 0.02) assert.ok(floor < deck - 0.012, `floor reaches road deck at ${wx}, ${z}`)
    }
  }
  // The drawn floor has to track the terrain vehicles drive on off-road;
  // over the trail the road ribbon carries its own deck height.
  let corridorError = 0
  let valleyError = 0
  for (let z = -540; z <= 540; z += 7.3) {
    for (let x = -100; x <= 100; x += 5.3) {
      corridorError = Math.max(corridorError, Math.abs(meshHeight(full.xs, full.zs, x, z) - terrainHeight(x, z)))
    }
  }
  for (let z = -700; z <= 700; z += 11) {
    for (let x = -600; x <= 600; x += 9) {
      valleyError = Math.max(valleyError, Math.abs(meshHeight(full.xs, full.zs, x, z) - terrainHeight(x, z)))
    }
  }
  assert.ok(corridorError < 0.18, `trail corridor mesh drifts ${corridorError.toFixed(3)} m from terrain`)
  assert.ok(valleyError < 0.25, `valley mesh drifts ${valleyError.toFixed(3)} m from terrain`)

  // The road ribbon interpolates trailLift between its columns; those columns
  // sit on every break point, so where the tyres touch the drawn road surface
  // is exactly groundHeight (bare floor mesh + deck lift).
  const stops = [
    -trailHalfWidth,
    -trailHalfWidth + trailShoulder,
    -trailHalfWidth / 2,
    0,
    trailHalfWidth / 2,
    trailHalfWidth - trailShoulder,
    trailHalfWidth,
  ]
  let ribbonError = 0
  for (const z of [-1900, 0, 1900]) {
    const cx = trailCenterX(z)
    for (let x = -trailHalfWidth; x <= trailHalfWidth; x += 0.03) {
      let k = 0
      while (k < stops.length - 2 && x > stops[k + 1]) k++
      const t = (x - stops[k]) / (stops[k + 1] - stops[k])
      const ribbon = trailLift(cx + stops[k], z) * (1 - t) + trailLift(cx + stops[k + 1], z) * t
      ribbonError = Math.max(ribbonError, Math.abs(ribbon - (groundHeight(cx + x, z) - terrainHeight(cx + x, z))))
    }
  }
  assert.ok(ribbonError < 1e-9, `road ribbon differs from physics deck by ${ribbonError} m`)
})

test('forest HUD formats the countdown and keeps forest/sea shells separate', () => {
  assert.equal(formatForestTime(300), '05:00')
  assert.equal(formatForestTime(61.2), '01:02')
  assert.equal(formatForestTime(0), '00:00')
  assert.equal(formatForestTime(-5), '00:00')
  assert.equal(formatForestAmmo({ rounds: 100, magazine: 100, reloading: 0 }), '100/100')
  assert.equal(formatForestAmmo({ rounds: 12, magazine: 200, reloading: 0 }), '12/200')
  assert.equal(formatForestAmmo({ rounds: -3, magazine: 300, reloading: 0 }), '0/300')
  assert.equal(formatForestAmmo({ rounds: Infinity, magazine: Infinity, reloading: 0 }), '∞')
  assert.equal(formatForestAmmo({ rounds: 0, magazine: 100, reloading: 5 }), 'Memuat 5,0 dtk')
  assert.equal(formatForestAmmo({ rounds: 0, magazine: 100, reloading: 0.04 }), 'Memuat 0,1 dtk')
  assert.equal(formatForestAmmo({ rounds: 0, magazine: 100, reloading: 2.31 }), 'Memuat 2,4 dtk')
  assert.equal(formatForestFuel(1), '100%')
  assert.equal(formatForestFuel(0.246), '25%')
  assert.equal(formatForestFuel(-0.2), '0%')
  assert.equal(formatForestProgress(300, 300), '0%')
  assert.equal(formatForestProgress(150, 300), '50%')
  assert.equal(formatForestProgress(0, 300), '100%')

  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  for (const id of [
    'forest-hud',
    'forest-time',
    'forest-vehicle',
    'forest-fuel-gauge',
    'forest-ammo',
    'forest-integrity',
    'forest-integrity-bar',
    'forest-threats',
    'forest-kills',
    'forest-points',
    'forest-progress',
    'forest-minimap',
    'forest-speedo-value',
    'forest-speedo-arc',
    'forest-fuel-gauge-fill',
    'forest-pause',
    'forest-fullscreen',
    'forest-action-camera',
    'forest-action-siren',
    'forest-action-repair',
    'forest-repair-cost',
    'forest-action-air',
    'forest-air-cost',
    'settings-help-open',
    'settings-help-title',
    'forest-summary',
    'forest-summary-title',
    'forest-summary-text',
    'forest-summary-time',
    'forest-summary-integrity',
    'forest-summary-vehicle',
    'forest-summary-kills',
    'forest-summary-verdict',
    'forest-summary-restart',
    'help-body',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `missing forest element #${id}`)
  }
  assert.match(html, /id="hud"[^>]*data-sea/)
  assert.match(html, /id="summary"[^>]*data-sea/)
  assert.match(html, /id="forest-hud"[^>]*data-forest/)
  assert.match(html, /body\.environment-forest \[data-sea\]/)
  assert.match(html, /name="environment" value="forest"/)
  assert.match(html, /name="forest-weather"/)
  assert.match(html, /name="land-vehicle"/)
  assert.ok(html.includes('Ford F-150'))
  assert.ok(html.includes('Lynx KF41'))
  assert.ok(html.includes('M2HB 100 butir'))
  assert.ok(html.includes('MK30-2 200 butir'))
  assert.ok(html.includes('M242 300 butir'))
  assert.match(html, /<b id="forest-time">05:00<\/b>/)
  assert.ok(html.includes('bertahanlah dari ancaman hutan selama 5 menit'))
  assert.ok(html.includes("forest-ammo[data-state='reload']"), 'reload state has its own HUD colour')

  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  const hud = readFileSync(new URL('../src/forest/hud.ts', import.meta.url), 'utf8')
  const controls = readFileSync(new URL('../src/simulation/controls.ts', import.meta.url), 'utf8')
  const render = readFileSync(new URL('../src/render/forest.ts', import.meta.url), 'utf8')
  assert.match(main, /function restartForest\(/)
  assert.match(main, /camera\.update\(landVehicle, forestGround, delta\)/)
  assert.match(main, /forestHud\?\.showSummary\(/)
  assert.match(main, /Amunisi habis · memuat ulang/)
  assert.match(main, /Senjata siap/)
  assert.match(main, /ammo: forestGun/)
  assert.match(main, /stepCasings\(casings, dt, forestGround\)/)
  assert.match(hud, /class ForestHud/)
  assert.match(hud, /formatForestAmmo/)
  assert.ok(hud.includes('Humvee 100 butir'))
  assert.ok(hud.includes('Lynx KF41 200 butir'))
  assert.ok(hud.includes('M2 Bradley 300 butir'))
  assert.ok(hud.includes('Selongsong bekas memantul'))
  assert.match(hud, /\$\{forestMissionSeconds \/ 60\} menit di hutan/)
  assert.match(controls, /bertahan \$\{forestMissionSeconds \/ 60\} menit/)
  assert.match(controls, /formatForestTime\(forestMissionSeconds\)/)
  assert.match(hud, /help-title/)
  assert.match(render, /loadPreset/)
  assert.match(render, /setWeather/)
  assert.match(render, /#ifdef USE_INSTANCING/)
  assert.match(render, /instanceMatrix \* mvPosition/)
  assert.match(render, /terrainGrid\(compact\)/)
  assert.match(render, /polygonOffsetFactor: 2/)
  assert.match(render, /polygonOffsetFactor: -3/)
  assert.match(render, /roughnessMap: roadTex\.roughnessMap/)
  assert.match(render, /fenceRuns/)
  assert.match(render, /fernTexture/)
  assert.match(render, /streamGeometry/)
  assert.match(render, /PMREMGenerator/)
  assert.match(main, /MudSpray/)
  assert.match(main, /setSunShaft/)
})

test('Bradley HUD shows coaxial and TOW ammunition plus the weapon selector and help copy', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  for (const id of [
    'forest-secondary-ammo',
    'forest-missile-ammo',
    'forest-weapons',
    'forest-weapon-primary',
    'forest-weapon-secondary',
    'forest-weapon-tow',
    'forest-weapon-all',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `missing Bradley HUD element #${id}`)
  }
  assert.match(html, /forest-weapon\[aria-pressed='true'\]/)
  assert.match(html, /id="forest-weapon-all"[^>]*aria-keyshortcuts="4"[^>]*>Semua <kbd>4<\/kbd>/)
  assert.match(html, /id="forest-weapon-all"[^>]*title="[^"]*M242[^"]*M240C[^"]*TOW/)
  assert.match(html, /id="forest-secondary-ammo"[^>]*hidden/)
  assert.match(html, /id="forest-missile-ammo"[^>]*hidden/)
  assert.match(html, /id="forest-weapons"[^>]*hidden/)

  const hud = readFileSync(new URL('../src/forest/hud.ts', import.meta.url), 'utf8')
  assert.match(hud, /M240C \$\{formatForestAmmo\(state\.secondaryAmmo\)\}/)
  assert.match(hud, /TOW \$\{formatForestAmmo\(state\.missileAmmo\)\}/)
  assert.ok(hud.includes('M240C 7,62 mm'))
  assert.ok(hud.includes('BGM-71 TOW'))
  assert.ok(hud.includes('1 / 2 / 3 / 4'))
  assert.ok(hud.includes('opsi Semua menembakkan M242, M240C, dan TOW bersamaan'))
  assert.ok(hud.includes('800 butir'))
  assert.ok(hud.includes('2 rudal siap'))
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  assert.match(main, /weapons: Boolean\(landVehicle\?\.secondaryGun \|\| landVehicle\?\.tow\)/)
})

test('Forest repair spends earned points and shows its cost on the HUD', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const hud = readFileSync(new URL('../src/forest/hud.ts', import.meta.url), 'utf8')
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')

  // Repair button shows its live points cost like the air-support call-in.
  assert.match(html, /id="forest-action-repair"[^>]*data-state="full"[^>]*aria-disabled="true"/)
  assert.match(html, /id="forest-repair-cost">Penuh<\/small>/)
  assert.match(html, /\.forest-action-repair/)

  // HUD computes the cost from damage and missing fuel and gates the button on points.
  assert.match(hud, /forestRepairCost/)
  assert.match(hud, /this\.syncRepair\(points, state\.integrity, fuel\)/)
  assert.match(hud, /this\.syncRepair\(0, 0, 1\)/)
  assert.match(hud, /this\.repairCost\.textContent = full \? 'Penuh' : `\$\{cost\} Poin`/)

  // Repair spends points, refuses when short, and restores both integrity and fuel on success.
  const repairBlock = main.slice(main.indexOf('repair: () => {', main.indexOf('const forestHud = forest')))
  const forestRepair = repairBlock.slice(0, repairBlock.indexOf('selectWeapon:'))
  assert.match(forestRepair, /const cost = forestRepairCost\(landVehicle\.damage, fuel\)/)
  assert.match(forestRepair, /if \(!forestThreats\.spendPoints\(cost\)\)/)
  assert.match(forestRepair, /landVehicle\.damage = 0[\s\S]*fuel = 1/)
  assert.match(forestRepair, /Poin belum cukup/)
  assert.ok(
    forestRepair.indexOf('spendPoints(cost)') < forestRepair.indexOf('landVehicle.damage = 0'),
    'points are spent before restoring the vehicle',
  )
  // Help copy explains the repair cost.
  assert.ok(hud.includes('<b>Perbaikan</b> di HUD'))
  assert.ok(hud.includes('maksimal 80 poin'))
})

test('Forest fuel is read only from the working bottom-right gauge', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const hud = readFileSync(new URL('../src/forest/hud.ts', import.meta.url), 'utf8')

  // The duplicate top-bar fuel stat is gone; the telemetry bar keeps the other readouts.
  assert.doesNotMatch(html, /id="forest-fuel"/)
  assert.doesNotMatch(html, /id="forest-fuel-bar"/)
  assert.doesNotMatch(hud, /'forest-fuel'/)
  assert.doesNotMatch(hud, /'forest-fuel-bar'/)
  const telemetry = html.slice(
    html.indexOf('<div class="forest-telemetry"'),
    html.indexOf('<div class="forest-tools"'),
  )
  assert.ok(!telemetry.includes('Bahan Bakar'), 'top telemetry bar does not repeat the fuel stat')
  for (const id of ['forest-time', 'forest-vehicle', 'forest-integrity', 'forest-ammo']) {
    assert.ok(telemetry.includes(`id="${id}"`), `telemetry keeps #${id}`)
  }

  // The bottom-right gauge is an accessible meter whose fill follows the fuel level.
  assert.match(html, /id="forest-fuel-gauge"[^>]*role="meter"[^>]*aria-label="Bahan bakar"/)
  assert.match(html, /id="forest-fuel-gauge-fill"/)
  assert.match(hud, /this\.fuelGaugeFill\.style\.height = `\$\{fuelPct\}%`/)
  assert.match(hud, /this\.fuelGauge\.dataset\.low = String\(fuel < 0\.25\)/)
  assert.match(hud, /this\.fuelGauge\.setAttribute\('aria-valuenow', String\(fuelPct\)\)/)
  assert.match(hud, /this\.fuelGauge\.title = fuelLabel/)
  assert.match(html, /\.forest-fuel-gauge\[data-low='true'\]/)

  // The compact layout keeps the gauge visible instead of hiding it.
  const compact = html.slice(
    html.indexOf('@media (max-width: 760px)'),
    html.indexOf('#summary,', html.indexOf('@media (max-width: 760px)')),
  )
  assert.doesNotMatch(compact, /\.forest-fuel-gauge\s*\{[^}]*display:\s*none/)
  assert.match(compact, /\.forest-fuel-track\s*\{[^}]*height:\s*58px/)
})
