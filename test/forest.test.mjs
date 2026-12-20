import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { groundHeight } from '../src/simulation/terrain.ts'
import { formatForestTime } from '../src/forest/hud.ts'
import {
  ForestWeather,
  forestWeatherModes,
  forestWeatherParams,
  forestWeatherSpecs,
  isForestWeatherMode,
} from '../src/simulation/forest-weather.ts'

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

test('forest terrain keeps the trail level and rises into rolling hills', () => {
  for (const z of [-400, -120, 0, 175, 400]) {
    assert.equal(groundHeight(0, z), 0)
    assert.equal(groundHeight(6.5, z), 0)
  }
  let maxHeight = 0
  for (let x = 20; x <= 150; x += 10) {
    for (let z = -400; z <= 400; z += 40) {
      const h = groundHeight(x, z)
      assert.ok(Number.isFinite(h))
      assert.ok(Math.abs(h) < 35)
      maxHeight = Math.max(maxHeight, Math.abs(h))
    }
  }
  assert.ok(maxHeight > 1, 'off-road terrain should not be flat')
})

test('forest HUD formats the countdown and keeps forest/sea shells separate', () => {
  assert.equal(formatForestTime(120), '02:00')
  assert.equal(formatForestTime(61.2), '01:02')
  assert.equal(formatForestTime(0), '00:00')
  assert.equal(formatForestTime(-5), '00:00')

  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  for (const id of [
    'forest-hud',
    'forest-time',
    'forest-vehicle',
    'forest-integrity',
    'forest-threats',
    'forest-kills',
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

  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  const hud = readFileSync(new URL('../src/forest/hud.ts', import.meta.url), 'utf8')
  const render = readFileSync(new URL('../src/render/forest.ts', import.meta.url), 'utf8')
  assert.match(main, /function restartForest\(/)
  assert.match(main, /camera\.update\(landVehicle, forestGround, delta\)/)
  assert.match(main, /forestHud\?\.showSummary\(/)
  assert.match(main, /sound\.beast\('attack'/)
  assert.match(main, /sound\.beast\('dead'/)
  assert.match(hud, /class ForestHud/)
  assert.match(hud, /help-title/)
  assert.match(render, /loadPreset/)
  assert.match(render, /setWeather/)
  assert.match(render, /#ifdef USE_INSTANCING/)
  assert.match(render, /instanceMatrix \* mvPosition/)
})
