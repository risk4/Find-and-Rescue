import { test } from 'node:test'
import assert from 'node:assert/strict'
import { archedEdge, loftData, makeTrackPath, meshVolume } from '../src/render/vehicle-loft.ts'

test('a lofted box-like solid is closed, outward facing and has the right volume', () => {
  const sections = [
    { z: -2, yb: 0, yt: 1, wb: 1, wt: 1, n: 40 },
    { z: 0, yb: 0, yt: 1, wb: 1, wt: 1, n: 40 },
    { z: 2, yb: 0, yt: 1, wb: 1, wt: 1, n: 40 },
  ]
  const { positions, indices, ring } = loftData(sections, 24)
  assert.equal(positions.length / 3, 24 * 3 + 2 * 25)
  assert.equal(indices.length / 3, 24 * 2 * 2 + 24 * 2)
  for (const index of indices) assert.ok(index >= 0 && index < positions.length / 3)
  assert.equal(ring, 24)
  const volume = meshVolume(positions, indices)
  // A 2 x 1 x 4 box has volume 8; the sampled squircle ring covers most of it.
  assert.ok(volume > 6.2 && volume < 8.01, `volume ${volume}`)
})

test('an elliptical loft approximates the analytic volume and tapers with the section widths', () => {
  const rounded = loftData(
    [
      { z: 0, yb: -1, yt: 1, wb: 1, wt: 1, n: 2 },
      { z: 3, yb: -1, yt: 1, wb: 1, wt: 1, n: 2 },
    ],
    48,
  )
  const volume = meshVolume(rounded.positions, rounded.indices)
  assert.ok(Math.abs(volume - Math.PI * 1 * 1 * 3) < 0.35, `ellipse volume ${volume}`)

  // A section that is wider at the bottom than at the top produces tumblehome.
  const tapered = loftData([
    { z: 0, yb: 0, yt: 2, wb: 1.2, wt: 0.6, n: 6, cx: 0.5 },
    { z: 1, yb: 0, yt: 2, wb: 1.2, wt: 0.6, n: 6, cx: 0.5 },
  ])
  let widestLow = 0
  let widestHigh = 0
  for (let i = 0; i < tapered.positions.length; i += 3) {
    const x = tapered.positions[i] - 0.5
    const y = tapered.positions[i + 1]
    if (y < 0.4) widestLow = Math.max(widestLow, Math.abs(x))
    if (y > 1.6) widestHigh = Math.max(widestHigh, Math.abs(x))
  }
  assert.ok(widestLow > widestHigh + 0.2, `low ${widestLow} high ${widestHigh}`)
  assert.throws(() => loftData([{ z: 0, yb: 0, yt: 1, wb: 1, wt: 1 }]))
})

test('a tapering fuselage stays a valid closed volume and the cap normals point outwards', () => {
  const hull = loftData([
    { z: -3, yb: 0.6, yt: 0.9, wb: 0.3, wt: 0.3, n: 3 },
    { z: -2, yb: 0.5, yt: 1.3, wb: 1.1, wt: 1, n: 4 },
    { z: 2, yb: 0.5, yt: 1.5, wb: 1.3, wt: 1.2, n: 6 },
    { z: 3, yb: 0.6, yt: 1.0, wb: 0.8, wt: 0.7, n: 3 },
  ])
  assert.ok(meshVolume(hull.positions, hull.indices) > 5)
  for (const value of hull.positions) assert.ok(Number.isFinite(value))
})

test('the track path is a continuous loop with the ground run travelling backwards', () => {
  const path = makeTrackPath(6, 0.3, 0.04, 0.04)
  const straight = 2 * (3 - 0.3)
  const arc = Math.PI * 0.32
  assert.ok(Math.abs(path.total - (2 * straight + 2 * arc)) < 1e-9)
  const a = { z: 0, y: 0, angle: 0 }
  const b = { z: 0, y: 0, angle: 0 }
  let top = -Infinity
  let bottom = Infinity
  for (let s = 0; s < path.total; s += 0.01) {
    path.at(s, a)
    path.at(s + 0.01, b)
    assert.ok(Math.hypot(b.z - a.z, b.y - a.y) < 0.0105, `gap at s=${s}`)
    top = Math.max(top, a.y)
    bottom = Math.min(bottom, a.y)
    // The outer face of the track reaches half the length plus half the plate thickness.
    assert.ok(Math.abs(a.z) <= 3 + 0.02 + 1e-6)
  }
  assert.ok(Math.abs(bottom - 0.06) < 1e-6 && top > bottom + 0.6)
  path.at(0.5, a)
  assert.equal(a.angle, 0)
  assert.ok(Math.abs(a.y - 0.06) < 1e-9)
  path.at(0.6, b)
  assert.ok(b.z > a.z, 'the ground run moves towards +z')
  path.at(path.total + 0.5, b)
  assert.ok(Math.abs(b.z - a.z) < 1e-9, 'positions wrap')
  path.at(-path.total + 0.5, b)
  assert.ok(Math.abs(b.z - a.z) < 1e-9, 'negative distances wrap too')
  path.at(straight + arc + 0.5, b)
  assert.equal(b.angle, Math.PI, 'the top run returns towards the front')
})

test('wheel arch cut-outs follow a circle and fall back to the base edge', () => {
  const arches = [{ z: -1.8, y: 0.5, r: 0.6 }]
  assert.equal(archedEdge(0, 0.62, arches), 0.62)
  assert.ok(Math.abs(archedEdge(-1.8, 0.62, arches) - 1.1) < 1e-9)
  assert.ok(archedEdge(-1.5, 0.62, arches) < 1.1)
  assert.ok(archedEdge(-1.5, 0.62, arches) > 0.62)
  assert.equal(archedEdge(-2.5, 0.62, arches), 0.62)
})
