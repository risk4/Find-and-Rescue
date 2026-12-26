import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
const hud = readFileSync(new URL('../src/rescue/hud.ts', import.meta.url), 'utf8')
const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

test('Ocean threat models stay visible during missions after the landing showcase', () => {
  assert.doesNotMatch(main, /pterosaurView\.group\.visible = false/)
  assert.doesNotMatch(main, /spinosaurusView\.group\.visible = false/)
  assert.match(main, /function restoreOceanThreatLayers\(/)
  assert.match(main, /view\.group\.visible = true/)
  assert.match(main, /material\.depthTest = true/)
  assert.match(main, /restoreOceanThreatLayers\(\)/)
})

test('Sea damage drives HUD integrity, critical alerts, failure summary and resets', () => {
  assert.match(main, /integrity: active\.damage/)
  assert.match(main, /craftDamage >= 0\.75/)
  assert.match(main, /craftDamage >= 1/)
  assert.match(main, /destroyed: true/)
  assert.match(main, /nextVessel\.damage = old\.damage/)
  assert.match(main, /nextHeli\.damage = old\.damage/)
  assert.match(main, /vessel\.damage = 0[\s\S]*heli\.damage = 0[\s\S]*seaCriticalNotified = false/)
  assert.match(main, /!stats\.destroyed && stats\.saved > 0/)
  const repair = main.slice(main.indexOf('repair: () => {', main.indexOf('const hud = forest')))
  assert.match(repair, /vessel\.damage = 0[\s\S]*heli\.damage = 0[\s\S]*seaCriticalNotified = false/)
  assert.match(hud, /destroyed\?: boolean/)
  assert.match(hud, /Kendaraan tidak dapat melanjutkan/)
  assert.match(hud, /Kendaraan hancur setelah terus diserang ancaman laut/)
  assert.match(hud, /Serangan berulang menurunkan integritas kendaraan/)
  assert.match(shell, /Serangan ancaman menurunkan integritas kendaraan dan performanya/)
})
