import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canRestoreFocus } from '../src/rescue/hud.ts'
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
