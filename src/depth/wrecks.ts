import { DoubleSide, Group, Mesh, ShaderMaterial } from 'three'
import type { World } from '../render/world.ts'
import { Surface } from './mesh.ts'
import refraction from './refraction.glsl?raw'
import vertex from './abyss.vert.glsl?raw'
import fragment from './abyss.frag.glsl?raw'

function makeWreck(world: World, seed: number, aircraft: boolean) {
  const form = new Surface()
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const hullLength = aircraft ? 13 : 24
  const hullWidth = aircraft ? 4.8 : 7
  const rows = aircraft ? 18 : 24
  for (let i = 0; i < rows; i++) {
    const z0 = -hullLength / 2 + hullLength * i / rows
    const z1 = -hullLength / 2 + hullLength * (i + 1) / rows
    const taper0 = Math.max(0.13, Math.sin(Math.PI * i / rows) ** 0.55)
    const taper1 = Math.max(0.13, Math.sin(Math.PI * (i + 1) / rows) ** 0.55)
    form.patch(12, 1, 8 + rand() * 0.2, (u, v) => {
      const a = u * Math.PI * 2
      const z = z0 + (z1 - z0) * v
      const taper = taper0 + (taper1 - taper0) * v
      return [Math.cos(a) * hullWidth * taper, -4 + Math.sin(a) * (aircraft ? 1.1 : 1.8), z]
    })
  }
  // Broken ribs and cross-members make the torn hull legible through water.
  for (let i = 0; i < (aircraft ? 7 : 11); i++) {
    const z = -hullLength * 0.42 + i * hullLength * 0.084
    const width = hullWidth * Math.max(0.25, Math.sin(Math.PI * (i + 1) / (aircraft ? 8 : 12)))
    form.patch(12, 1, 9, (u, v) => {
      const a = u * Math.PI * 2
      return [Math.cos(a) * width, -3.35 + Math.sin(a) * 0.15, z + (v - 0.5) * 0.24]
    })
  }
  if (aircraft) {
    // Wings and tailplane, with the near wing snapped short.
    form.patch(12, 1, 10, (u, v) => {
      const x = (u - 0.5) * 17
      const z = 0.4 + v * 2.4 + Math.abs(x) * 0.15
      return [x, -3.5 + Math.sin(u * Math.PI) * 0.28, z]
    })
    form.patch(8, 1, 11, (u, v) => [(u - 0.5) * 6, -3.45, -5.3 + v * 1.5])
    // A bent engine nacelle and detached wing fragment on the seabed.
    form.patch(10, 1, 10, (u, v) => {
      const a = u * Math.PI * 2
      return [-6.3 + Math.cos(a) * 0.8, -4.1 + Math.sin(a) * 0.8, 1.6 + v * 3]
    })
  } else {
    // Deck plating, collapsed cabin and a broken mast identify a small rescue vessel.
    form.patch(8, 1, 11, (u, v) => [(u - 0.5) * 5.8, -2.05, -3 + v * 5.4])
    form.patch(8, 1, 10, (u, v) => [2.4 + (u - 0.5) * 2.5, -1.6 + v * 0.15, -3 + v * 7])
    form.patch(6, 1, 11, (u, v) => [-2.2 + (u - 0.5) * 0.18, -2.2 + v * 4.5, -1 + v * 0.6])
    for (let i = 0; i < 6; i++) {
      const x = (rand() - 0.5) * 10
      const z = (rand() - 0.5) * 15
      form.patch(5, 1, 12, (u, v) => [x + (u - 0.5) * 1.8, -4.6 + v * 0.2, z + (v - 0.5) * 2.2])
    }
  }
  return new Mesh(form.geometry(), new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uHull: world.uHull, uFoam: world.uFoam, uSteel: world.uSteel, uTime: world.uTime },
    vertexShader: refraction + vertex,
    fragmentShader: refraction + fragment,
  }))
}

export function makeWrecks(world: World) {
  const group = new Group()
  const plane = makeWreck(world, 91731, true)
  const boat = makeWreck(world, 27839, false)
  plane.position.set(-18, -11, -17)
  plane.rotation.set(0.04, 0.42, -0.08)
  boat.position.set(19, -8, 12)
  boat.rotation.set(-0.07, -0.82, 0.06)
  group.add(plane, boat)
  return group
}
