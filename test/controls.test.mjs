import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const controls = readFileSync(new URL('../src/simulation/controls.ts', import.meta.url), 'utf8')
const forestHud = readFileSync(new URL('../src/forest/hud.ts', import.meta.url), 'utf8')
const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

test('Opening the settings drawer pauses and closing it resumes without clearing a manual pause', () => {
  assert.match(controls, /private settingsOpen = false/)
  assert.match(
    controls,
    /get paused\(\)\s*\{\s*return this\.stopped \|\| this\.hidden \|\| this\.suspended \|\| this\.settingsOpen\s*\}/,
  )
  const show = controls.match(/const showSettings = \(open: boolean\) => \{[\s\S]*?\n    \}/)?.[0] ?? ''
  assert.ok(show, 'settings drawer toggles through showSettings')
  assert.match(show, /if \(open === !panel\.hidden\) return/, 'toggling to the current state is a no-op')
  assert.match(show, /panel\.hidden = !open/)
  assert.match(show, /button\.setAttribute\('aria-expanded', String\(open\)\)/)
  assert.match(show, /this\.settingsOpen = open/)
  assert.match(show, /this\.clearInput\(\)/, 'held throttle and trigger are released while paused')
  assert.match(show, /this\.sound\.pause\(this\.paused\)/, 'engine and ambience audio pause with the drawer')
  assert.doesNotMatch(show, /this\.stopped\s*=/, 'the manual Space pause is a separate state')
  assert.match(show, /notify\(pauseNotice, 0\)/)
  assert.match(
    show,
    /if \(this\.stopped\) notify\('Jeda · Tekan Spasi untuk lanjut', 0\)/,
    'closing restores a manual pause notice',
  )
  // Every way of opening or closing the drawer goes through the same pause-aware toggle.
  assert.match(controls, /button\.addEventListener\('click', \(\) => \{\s*showSettings\(panel\.hidden\)/)
  assert.match(controls, /if \(this\.settingsOpen\) \{\s*if \(event\.code === 'Escape'\) \{\s*showSettings\(false\)/)
  assert.match(controls, /!panel\.hidden && !settings\.contains\(event\.target as Node\)\) showSettings\(false\)/)
})

test('Forest auto-fire copy describes the full-circle turret', () => {
  assert.match(controls, /membidik ancaman hutan dari segala arah/)
  assert.match(forestHud, /ancaman hutan dari segala arah/)
  assert.match(shell, /membidik dan menembak ancaman dari segala arah secara otomatis/)
})

test('Controls expose togglePause and resetCamera for the sea HUD toolbar', () => {
  assert.match(controls, /togglePause\(\)/)
  assert.match(controls, /resetCamera\(\)/)
  assert.match(controls, /toggleCamera\(\)/)
  assert.match(controls, /case 'KeyP':/)
  assert.match(controls, /case 'Space':\s*this\.togglePause\(\)/)
})

test('Camera toolbar buttons advertise the POV toggle shortcut', () => {
  assert.match(shell, /id="hud-action-camera"[^>]*aria-pressed="false"[^>]*aria-keyshortcuts="P"/)
  assert.match(shell, /id="forest-action-camera"[^>]*aria-pressed="false"[^>]*aria-keyshortcuts="P"/)
})

test('Game canvas receives mouse drags during play but stays click-through on the landing page', () => {
  assert.match(shell, /body:not\(\.landing-active\) #game \{\s*pointer-events: auto;/)
  assert.match(shell, /body\.landing-active #hud,/)
})
