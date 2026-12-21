import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderQuality, renderSize } from '../src/render/quality.ts'

test('compact rendering profile limits pixel ratio and disables MSAA', () => {
  const quality = renderQuality(true)
  assert.equal(quality.maxPixelRatio, 1.25)
  assert.equal(quality.samples, 0)
  assert.equal(quality.anisotropy, 2)
})

test('desktop rendering profile keeps modest MSAA within a pixel budget', () => {
  const quality = renderQuality(false)
  assert.equal(quality.samples, 2)
  const size = renderSize(1920, 1080, 2, quality)
  assert.ok(size.width * size.height <= quality.pixelBudget + 4000)
  assert.ok(size.scale <= quality.maxPixelRatio)
})

test('render size handles high-DPI phones without exceeding the configured ratio', () => {
  const quality = renderQuality(true)
  const size = renderSize(390, 844, 3, quality)
  assert.equal(size.scale, 1.25)
  assert.equal(size.width, 488)
  assert.equal(size.height, 1055)
})

test('render size safely handles zero dimensions and invalid device pixel ratio', () => {
  const size = renderSize(0, 0, Number.NaN, renderQuality(false))
  assert.equal(size.width, 1)
  assert.equal(size.height, 1)
  assert.equal(size.scale, 1)
})
