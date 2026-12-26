import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  canRestoreFocus,
  formatSeaElevation,
  formatSeaFuel,
  formatSeaIntegrity,
  formatSeaSpeed,
  seaIntegrityLevel,
  seaThreatBanner,
} from '../src/rescue/hud.ts'
import { LiveAnnouncer } from '../src/rescue/live-region.ts'

function fakeScheduler() {
  const tasks = []
  let nextId = 0
  return {
    tasks,
    schedule(callback) {
      const id = ++nextId
      tasks.push({ id, callback })
      return id
    },
    runNext() {
      const task = tasks.shift()
      assert.ok(task)
      task.callback()
    },
  }
}

test('Live-region messages are queued instead of cancelling a pending warning', () => {
  const scheduler = fakeScheduler()
  const live = new LiveAnnouncer(scheduler.schedule, 0, 0)
  const region = { textContent: '' }

  live.announce(region, 'Pesan pertama')
  live.announce(region, 'Pesan kedua')
  assert.equal(scheduler.tasks.length, 1)

  scheduler.runNext()
  assert.equal(region.textContent, 'Pesan pertama')
  scheduler.runNext()
  assert.equal(region.textContent, '')
  scheduler.runNext()
  assert.equal(region.textContent, 'Pesan kedua')
})

test('Polite and assertive live regions advance independently', () => {
  const scheduler = fakeScheduler()
  const live = new LiveAnnouncer(scheduler.schedule, 0, 0)
  const polite = { textContent: '' }
  const assertive = { textContent: '' }

  live.announce(polite, 'Pemberitahuan')
  live.announce(assertive, 'Peringatan')
  assert.equal(scheduler.tasks.length, 2)
  scheduler.runNext()
  assert.equal(polite.textContent, 'Pemberitahuan')
  assert.equal(assertive.textContent, '')
  scheduler.runNext()
  assert.equal(assertive.textContent, 'Peringatan')
})

test('Help focus only returns to an opener that is still visible', () => {
  const visible = {
    isConnected: true,
    hidden: false,
    closest: () => null,
    getClientRects: () => ({ length: 1 }),
  }
  assert.equal(canRestoreFocus(visible), true)

  const hiddenByAncestor = {
    ...visible,
    closest: (selector) => (selector === '[hidden]' ? {} : null),
  }
  assert.equal(canRestoreFocus(hiddenByAncestor), false)

  const hiddenByLayout = {
    ...visible,
    getClientRects: () => ({ length: 0 }),
  }
  assert.equal(canRestoreFocus(hiddenByLayout), false)
  assert.equal(canRestoreFocus(null), false)
})

test('Sea HUD formatters and threat banner render Indonesian cockpit readouts', () => {
  assert.equal(formatSeaSpeed(13.3333), '48 km/j')
  assert.equal(formatSeaSpeed(-5), '18 km/j')
  assert.equal(formatSeaSpeed(Number.NaN), '0 km/j')
  assert.equal(formatSeaElevation(42.4), '42 m')
  assert.equal(formatSeaElevation(-3), '0 m')
  assert.equal(formatSeaFuel(0.846), '85%')
  assert.equal(formatSeaFuel(-0.2), '0%')
  assert.equal(formatSeaFuel(1.4), '100%')
  assert.equal(formatSeaIntegrity(0), '100%')
  assert.equal(formatSeaIntegrity(0.25), '75%')
  assert.equal(formatSeaIntegrity(0.7), '30%')
  assert.equal(formatSeaIntegrity(1), '0%')
  assert.equal(formatSeaIntegrity(Number.NaN), '100%')
  assert.equal(seaIntegrityLevel(0), 'ok')
  assert.equal(seaIntegrityLevel(0.39), 'ok')
  assert.equal(seaIntegrityLevel(0.4), 'warn')
  assert.equal(seaIntegrityLevel(0.69), 'warn')
  assert.equal(seaIntegrityLevel(0.7), 'danger')
  assert.equal(seaIntegrityLevel(1), 'danger')

  assert.deepEqual(seaThreatBanner({ sharks: 0, pterosaurs: 0, spinosaurus: 0, eels: 0 }, 0), {
    visible: false,
    title: '',
    copy: '',
    detail: '0 hiu',
  })

  const sharkBanner = seaThreatBanner({ sharks: 2, pterosaurs: 1, spinosaurus: 0, eels: 0 }, 0)
  assert.equal(sharkBanner.visible, true)
  assert.equal(sharkBanner.title, 'Hiu di Sekitar')
  assert.equal(sharkBanner.copy, 'Ancaman telah ditemukan dan korban punya kesempatan diselamatkan.')
  assert.equal(sharkBanner.detail, '2 hiu · 1 pterosaurus')

  const lostBanner = seaThreatBanner({ sharks: 0, pterosaurs: 0, spinosaurus: 0, eels: 0 }, 1)
  assert.equal(lostBanner.visible, true)
  assert.equal(lostBanner.title, 'Korban Hilang')
  assert.match(lostBanner.detail, /1 hilang/)
})

test('Sea shell includes the redesigned HUD panels while keeping forest HUD isolated', () => {
  const full = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const cut = full.indexOf('<!--\nThe MIT License')
  const html = cut === -1 ? full : full.slice(0, cut)
  for (const marker of [
    'PANYABUNGAN',
    'RESCUE &amp; EXPLORER',
    'id="hud-elevation"',
    'id="hud-speed"',
    'id="hud-fuel"',
    'id="hud-integrity"',
    'id="hud-integrity-bar"',
    'Integritas',
    'Kronologi Misi',
    'id="hud-mission-count"',
    'id="hud-pause"',
    'id="hud-fullscreen"',
    'id="hud-threat"',
    'Hiu di Sekitar',
    'id="hud-minimap"',
    'id="hud-action-camera"',
    'id="hud-action-siren"',
    'id="hud-action-repair"',
    'id="hud-action-help"',
    'id="hud-speedo-value"',
    'id="hud-speedo-arc"',
    'id="hud-throttle"',
    'id="forest-hud" data-forest',
    'body:not(.environment-forest) #tip',
    '#hud #hud-threat',
  ]) {
    assert.ok(html.includes(marker), `expected ${marker} in index.html`)
  }
  assert.match(html, /body:not\(\.environment-forest\) #tip \{[^}]*left:\s*max\(20px/s)
})
