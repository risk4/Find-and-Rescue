import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  Object3D,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  PointsMaterial,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGLRenderer,
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { Tree } from '@dgreenheck/ez-tree'
import {
  groundHeight,
  streamCenterX,
  terrainExtent,
  terrainGrid,
  terrainHeight,
  trailCenterX,
  trailHalfWidth,
  trailLift,
  trailShoulder,
} from '../simulation/terrain.ts'
import { generateForestLayout, makeObstacleField, type TreeDetail } from '../simulation/forest-layout.ts'
import { forestWeatherParams, forestWeatherSpecs, type ForestWeatherParams } from '../simulation/forest-weather.ts'

function seeded(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function canvasTexture(
  width: number,
  height: number,
  seed: number,
  paint: (ctx: CanvasRenderingContext2D, rand: () => number) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d')!, seeded(seed))
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 4
  return texture
}

function groundTexture() {
  const texture = canvasTexture(512, 512, 9101, (ctx, rand) => {
    ctx.fillStyle = '#324f22'
    ctx.fillRect(0, 0, 512, 512)
    const shades = ['#3e632a', '#29451b', '#4b7333', '#233817', '#557a3a', '#42592c']
    for (let i = 0; i < 1900; i++) {
      ctx.globalAlpha = 0.16 + rand() * 0.25
      ctx.fillStyle = shades[Math.floor(rand() * shades.length)]
      const r = 4 + rand() * 30
      ctx.beginPath()
      ctx.ellipse(rand() * 512, rand() * 512, r, r * (0.45 + rand() * 0.6), rand() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    for (let i = 0; i < 6400; i++) {
      ctx.fillStyle = rand() > 0.45 ? '#618842' : '#223317'
      ctx.fillRect(rand() * 512, rand() * 512, 1 + rand() * 1.8, 1 + rand() * 2.6)
    }
    // Scattered fallen leaves and moss flecks.
    for (let i = 0; i < 420; i++) {
      ctx.globalAlpha = 0.28 + rand() * 0.35
      ctx.fillStyle = rand() > 0.5 ? '#6f6537' : '#7b8a42'
      ctx.beginPath()
      ctx.arc(rand() * 512, rand() * 512, 1.1 + rand() * 1.8, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  })
  texture.repeat.set(120, 120)
  return texture
}

function roadTextures() {
  const width = 256
  const height = 1024
  const colorCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  const bumpCanvas = document.createElement('canvas')
  for (const c of [colorCanvas, roughCanvas, bumpCanvas]) {
    c.width = width
    c.height = height
  }
  const colorCtx = colorCanvas.getContext('2d')!
  const roughCtx = roughCanvas.getContext('2d')!
  const bumpCtx = bumpCanvas.getContext('2d')!
  const rand = seeded(4410)

  // Packed brown forest soil base, slightly lighter sandy crown in the center.
  colorCtx.fillStyle = '#634f38'
  colorCtx.fillRect(0, 0, width, height)
  const crown = colorCtx.createLinearGradient(0, 0, width, 0)
  crown.addColorStop(0, 'rgba(54, 78, 34, 0.55)')
  crown.addColorStop(0.11, 'rgba(72, 60, 40, 0.15)')
  crown.addColorStop(0.32, 'rgba(116, 94, 66, 0.26)')
  crown.addColorStop(0.5, 'rgba(128, 105, 75, 0.34)')
  crown.addColorStop(0.68, 'rgba(116, 94, 66, 0.26)')
  crown.addColorStop(0.89, 'rgba(72, 60, 40, 0.15)')
  crown.addColorStop(1, 'rgba(54, 78, 34, 0.55)')
  colorCtx.fillStyle = crown
  colorCtx.fillRect(0, 0, width, height)

  roughCtx.fillStyle = 'rgb(236, 236, 236)'
  roughCtx.fillRect(0, 0, width, height)
  bumpCtx.fillStyle = 'rgb(138, 138, 138)'
  bumpCtx.fillRect(0, 0, width, height)

  // Dark damp wheel ruts with compressed roughness and recessed bump.
  for (const rutX of [74, 182]) {
    const grad = colorCtx.createLinearGradient(rutX - 28, 0, rutX + 28, 0)
    grad.addColorStop(0, 'rgba(48, 35, 22, 0)')
    grad.addColorStop(0.35, 'rgba(48, 35, 22, 0.48)')
    grad.addColorStop(0.5, 'rgba(38, 28, 18, 0.62)')
    grad.addColorStop(0.65, 'rgba(48, 35, 22, 0.48)')
    grad.addColorStop(1, 'rgba(48, 35, 22, 0)')
    colorCtx.fillStyle = grad
    colorCtx.fillRect(rutX - 28, 0, 56, height)

    const rGrad = roughCtx.createLinearGradient(rutX - 24, 0, rutX + 24, 0)
    rGrad.addColorStop(0, 'rgba(170, 170, 170, 0)')
    rGrad.addColorStop(0.5, 'rgba(145, 145, 145, 0.72)')
    rGrad.addColorStop(1, 'rgba(170, 170, 170, 0)')
    roughCtx.fillStyle = rGrad
    roughCtx.fillRect(rutX - 24, 0, 48, height)

    bumpCtx.fillStyle = 'rgba(92, 92, 92, 0.55)'
    bumpCtx.fillRect(rutX - 18, 0, 36, height)
  }

  // Mossy grass crown & gravel grit.
  colorCtx.fillStyle = 'rgba(72, 98, 42, 0.25)'
  colorCtx.fillRect(114, 0, 28, height)
  for (let i = 0; i < 4800; i++) {
    const px = rand() * width
    const py = rand() * height
    const r = 0.7 + rand() * 2.3
    colorCtx.globalAlpha = 0.2 + rand() * 0.42
    colorCtx.fillStyle = ['#806a4d', '#4c3b29', '#947e5f', '#3d2f20'][Math.floor(rand() * 4)]
    colorCtx.beginPath()
    colorCtx.arc(px, py, r, 0, Math.PI * 2)
    colorCtx.fill()

    bumpCtx.globalAlpha = 0.28 + rand() * 0.35
    bumpCtx.fillStyle = rand() > 0.5 ? '#b4b4b4' : '#585858'
    bumpCtx.beginPath()
    bumpCtx.arc(px, py, r * 0.9, 0, Math.PI * 2)
    bumpCtx.fill()
  }
  colorCtx.globalAlpha = 1
  bumpCtx.globalAlpha = 1

  // Glossy rain/mud puddles along the wheel ruts and low patches.
  const puddles = [
    { x: 76, y: 128, rx: 22, ry: 54 },
    { x: 180, y: 274, rx: 24, ry: 68 },
    { x: 80, y: 468, rx: 26, ry: 74 },
    { x: 176, y: 632, rx: 21, ry: 50 },
    { x: 72, y: 782, rx: 23, ry: 62 },
    { x: 184, y: 920, rx: 25, ry: 60 },
  ]
  for (const p of puddles) {
    // Muddy soaked rim.
    colorCtx.fillStyle = 'rgba(42, 31, 20, 0.75)'
    colorCtx.beginPath()
    colorCtx.ellipse(p.x, p.y, p.rx + 7, p.ry + 11, 0, 0, Math.PI * 2)
    colorCtx.fill()
    roughCtx.fillStyle = 'rgb(110, 110, 110)'
    roughCtx.beginPath()
    roughCtx.ellipse(p.x, p.y, p.rx + 6, p.ry + 10, 0, 0, Math.PI * 2)
    roughCtx.fill()

    // Specular dark-olive/muddy water pool (dielectric absorption).
    const poolGrad = colorCtx.createRadialGradient(p.x - 3, p.y - 6, 3, p.x, p.y, p.ry)
    poolGrad.addColorStop(0, '#1e261a')
    poolGrad.addColorStop(0.65, '#151a12')
    poolGrad.addColorStop(1, '#1c1811')
    colorCtx.fillStyle = poolGrad
    colorCtx.beginPath()
    colorCtx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2)
    colorCtx.fill()

    roughCtx.fillStyle = 'rgb(64, 64, 64)'
    roughCtx.beginPath()
    roughCtx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2)
    roughCtx.fill()

    bumpCtx.fillStyle = 'rgb(122, 122, 122)'
    bumpCtx.beginPath()
    bumpCtx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2)
    bumpCtx.fill()
  }

  // Soft organic edge splat blending so road shoulders feather into the forest floor.
  const img = colorCtx.getImageData(0, 0, width, height)
  const data = img.data
  const edgeSpan = 28
  for (let y = 0; y < height; y++) {
    const jitterL = Math.sin(y * 0.085) * 5 + Math.sin(y * 0.23) * 3
    const jitterR = Math.cos(y * 0.073) * 5 + Math.sin(y * 0.19) * 3
    for (let x = 0; x < edgeSpan + 8; x++) {
      const idxL = (y * width + x) * 4 + 3
      const tL = Math.max(0, Math.min(1, (x + jitterL - 4) / edgeSpan))
      data[idxL] = Math.round(255 * tL * tL * (3 - 2 * tL))
      const rx = width - 1 - x
      const idxR = (y * width + rx) * 4 + 3
      const tR = Math.max(0, Math.min(1, (x + jitterR - 4) / edgeSpan))
      data[idxR] = Math.round(255 * tR * tR * (3 - 2 * tR))
    }
  }
  colorCtx.putImageData(img, 0, 0)

  const configure = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.anisotropy = 4
    tex.repeat.set(1, 32)
    return tex
  }
  return {
    map: configure(colorCanvas, true),
    roughnessMap: configure(roughCanvas, false),
    bumpMap: configure(bumpCanvas, false),
  }
}

function fernTexture() {
  return canvasTexture(256, 256, 6192, (ctx, rand) => {
    ctx.clearRect(0, 0, 256, 256)
    const drawFrond = (cx: number, cy: number, angle: number, length: number, tone: string) => {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(angle)
      ctx.strokeStyle = '#385f22'
      ctx.lineWidth = 3.2
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.quadraticCurveTo(6, -length * 0.5, 0, -length)
      ctx.stroke()

      const pairs = 15
      for (let i = 1; i <= pairs; i++) {
        const t = i / (pairs + 1)
        const py = -t * length
        const span = Math.sin(t * Math.PI * 0.92) * (length * 0.24)
        for (const side of [-1, 1]) {
          ctx.fillStyle = tone
          ctx.beginPath()
          ctx.moveTo(0, py)
          ctx.quadraticCurveTo(side * span * 0.6, py - 5, side * span, py - 9)
          ctx.quadraticCurveTo(side * span * 0.45, py + 2, 0, py + 3)
          ctx.fill()
        }
      }
      ctx.restore()
    }
    const tones = ['#457a29', '#579234', '#3b6b23', '#6ca342', '#4c822d']
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.28 + (rand() - 0.5) * 0.1
      drawFrond(128 + (rand() - 0.5) * 14, 248, a, 170 + rand() * 58, tones[i % tones.length])
    }
  })
}

function rockTextures() {
  const size = 256
  const colorCanvas = document.createElement('canvas')
  const bumpCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  for (const c of [colorCanvas, bumpCanvas, roughCanvas]) {
    c.width = size
    c.height = size
  }
  const colorCtx = colorCanvas.getContext('2d')!
  const bumpCtx = bumpCanvas.getContext('2d')!
  const roughCtx = roughCanvas.getContext('2d')!
  const rand = seeded(8319)

  colorCtx.fillStyle = '#7b7c74'
  colorCtx.fillRect(0, 0, size, size)
  bumpCtx.fillStyle = 'rgb(128,128,128)'
  bumpCtx.fillRect(0, 0, size, size)
  roughCtx.fillStyle = 'rgb(222,222,222)'
  roughCtx.fillRect(0, 0, size, size)

  for (let i = 0; i < 950; i++) {
    const x = rand() * size
    const y = rand() * size
    const r = 3 + rand() * 18
    const shade = ['#686962', '#8f9087', '#555750', '#9ca094', '#50643a'][Math.floor(rand() * 5)]
    colorCtx.globalAlpha = 0.22 + rand() * 0.32
    colorCtx.fillStyle = shade
    colorCtx.beginPath()
    colorCtx.ellipse(x, y, r, r * (0.45 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2)
    colorCtx.fill()

    bumpCtx.globalAlpha = 0.25 + rand() * 0.35
    bumpCtx.fillStyle = rand() > 0.5 ? '#c6c6c6' : '#585858'
    bumpCtx.beginPath()
    bumpCtx.ellipse(x, y, r * 0.9, r * 0.55, rand() * Math.PI, 0, Math.PI * 2)
    bumpCtx.fill()
  }
  // Sharp mineral fracture lines.
  colorCtx.globalAlpha = 0.38
  bumpCtx.globalAlpha = 0.55
  for (let i = 0; i < 42; i++) {
    const x = rand() * size
    const y = rand() * size
    const len = 18 + rand() * 54
    const a = rand() * Math.PI * 2
    colorCtx.strokeStyle = '#3b3c37'
    colorCtx.lineWidth = 1 + rand() * 1.4
    colorCtx.beginPath()
    colorCtx.moveTo(x, y)
    colorCtx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
    colorCtx.stroke()
    bumpCtx.strokeStyle = '#363636'
    bumpCtx.lineWidth = 1.4
    bumpCtx.beginPath()
    bumpCtx.moveTo(x, y)
    bumpCtx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
    bumpCtx.stroke()
  }
  colorCtx.globalAlpha = 1
  bumpCtx.globalAlpha = 1

  const wrap = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new CanvasTexture(canvas)
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(2, 2)
    return t
  }
  return {
    map: wrap(colorCanvas, true),
    bumpMap: wrap(bumpCanvas, false),
    roughnessMap: wrap(roughCanvas, false),
  }
}

function woodTextures() {
  const size = 256
  const colorCanvas = document.createElement('canvas')
  const bumpCanvas = document.createElement('canvas')
  colorCanvas.width = bumpCanvas.width = size
  colorCanvas.height = bumpCanvas.height = size
  const colorCtx = colorCanvas.getContext('2d')!
  const bumpCtx = bumpCanvas.getContext('2d')!
  const rand = seeded(5512)

  colorCtx.fillStyle = '#6c5841'
  colorCtx.fillRect(0, 0, size, size)
  bumpCtx.fillStyle = 'rgb(128,128,128)'
  bumpCtx.fillRect(0, 0, size, size)
  for (let i = 0; i < 180; i++) {
    const x = rand() * size
    const w = 1 + rand() * 3.5
    colorCtx.fillStyle = rand() > 0.45 ? 'rgba(54, 42, 29, 0.42)' : 'rgba(136, 114, 86, 0.34)'
    colorCtx.fillRect(x, 0, w, size)
    bumpCtx.fillStyle = rand() > 0.5 ? 'rgba(84,84,84,0.5)' : 'rgba(176,176,176,0.45)'
    bumpCtx.fillRect(x, 0, w, size)
  }
  // Subtle lichen/moss streaks on weathered timber.
  for (let i = 0; i < 36; i++) {
    colorCtx.fillStyle = 'rgba(72, 98, 48, 0.25)'
    colorCtx.beginPath()
    colorCtx.ellipse(rand() * size, rand() * size, 4 + rand() * 10, 12 + rand() * 28, 0, 0, Math.PI * 2)
    colorCtx.fill()
  }
  const wrap = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new CanvasTexture(canvas)
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
    t.wrapS = t.wrapT = RepeatWrapping
    return t
  }
  return {
    map: wrap(colorCanvas, true),
    bumpMap: wrap(bumpCanvas, false),
  }
}

function tuftTexture() {
  return canvasTexture(128, 128, 7733, (ctx, rand) => {
    ctx.clearRect(0, 0, 128, 128)
    const greens = ['#46762e', '#588c3b', '#386224', '#6ba045', '#527e35', '#76a44b']
    for (let i = 0; i < 68; i++) {
      const x = 64 + (rand() - 0.5) * 108
      const length = 34 + rand() * 88
      const lean = (x - 64) * 0.58 + (rand() - 0.5) * 14
      ctx.strokeStyle = greens[i % greens.length]
      ctx.lineWidth = 2 + rand() * 2.8
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(x, 128)
      ctx.quadraticCurveTo(x + lean * 0.35, 128 - length * 0.6, x + lean, 128 - length)
      ctx.stroke()
      // Occasional tiny sunlit wildflower speck on blade tips.
      if (i % 17 === 0) {
        ctx.fillStyle = i % 34 === 0 ? '#f4df7c' : '#f4f2de'
        ctx.beginPath()
        ctx.arc(x + lean, 128 - length, 2.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  })
}

/**
 * Graded forest floor: dense around the trail so the grass mesh never pokes
 * through the dirt road or swallows the vehicle on hills, coarser far away.
 */
function groundGeometry(compact: boolean) {
  const { xs, zs } = terrainGrid(compact)
  const columns = xs.length
  const rows = zs.length
  const positions = new Float32Array(columns * rows * 3)
  const uvs = new Float32Array(columns * rows * 2)
  const span = terrainExtent * 2
  let p = 0
  let uv = 0
  for (let r = 0; r < rows; r++) {
    const z = zs[r]
    for (let c = 0; c < columns; c++) {
      const x = xs[c]
      positions[p++] = x
      positions[p++] = terrainHeight(x, z)
      positions[p++] = z
      uvs[uv++] = (x + terrainExtent) / span
      uvs[uv++] = (z + terrainExtent) / span
    }
  }
  const indices = new Uint32Array((columns - 1) * (rows - 1) * 6)
  let i = 0
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < columns - 1; c++) {
      const a = r * columns + c
      const b = a + 1
      const d = a + columns
      const e = d + 1
      // Counter-clockwise from above so the floor faces up.
      indices[i++] = a
      indices[i++] = d
      indices[i++] = b
      indices[i++] = b
      indices[i++] = d
      indices[i++] = e
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

/**
 * Dirt trail ribbon raised to the same deck profile vehicles drive on: level
 * across the road and ramping down over the shoulders to meet the forest floor.
 * Sampling trailLift at its break points keeps the drawn surface under the tyres.
 */
function roadGeometry() {
  const columns = [
    -trailHalfWidth,
    -trailHalfWidth + trailShoulder,
    -trailHalfWidth / 2,
    0,
    trailHalfWidth / 2,
    trailHalfWidth - trailShoulder,
    trailHalfWidth,
  ]
  const length = 5000
  const stepZ = 4
  const rows = Math.round(length / stepZ) + 1
  const positions: number[] = []
  const uvs: number[] = []
  for (let r = 0; r < rows; r++) {
    const z = -length / 2 + r * stepZ
    const cx = trailCenterX(z)
    for (const x of columns) {
      positions.push(cx + x, trailLift(cx + x, z), z)
      uvs.push((x + trailHalfWidth) / (trailHalfWidth * 2), (z + length / 2) / length)
    }
  }
  const indices: number[] = []
  const stride = columns.length
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < stride - 1; c++) {
      const a = r * stride + c
      const b = a + 1
      const d = a + stride
      const e = d + 1
      // Counter-clockwise from above so the trail faces up.
      indices.push(a, d, b, b, d, e)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

function streamGeometry() {
  const halfW = 2.8
  const cols = [-halfW, -halfW * 0.45, 0, halfW * 0.45, halfW]
  const zMin = -540
  const zMax = 540
  const stepZ = 2.5
  const rows = Math.round((zMax - zMin) / stepZ) + 1
  const positions: number[] = []
  const uvs: number[] = []
  for (let r = 0; r < rows; r++) {
    const z = zMin + r * stepZ
    const sx = streamCenterX(z)
    const waterY = terrainHeight(sx, z) + 0.4
    for (const ox of cols) {
      positions.push(sx + ox, waterY, z)
      uvs.push((ox + halfW) / (halfW * 2), (z - zMin) / 48)
    }
  }
  const indices: number[] = []
  const stride = cols.length
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < stride - 1; c++) {
      const a = r * stride + c
      const b = a + 1
      const d = a + stride
      const e = d + 1
      indices.push(a, d, b, b, d, e)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

const LEVELS = [0, 1, 2, 3] as const

function makeTreeOptions(preset: string): Tree['options'] {
  const source = new Tree()
  source.loadPreset(preset)
  const options = source.options
  source.branchesMesh.geometry.dispose()
  source.leavesMesh.geometry.dispose()
  for (const mesh of [source.branchesMesh, source.leavesMesh]) {
    const material = mesh.material
    if (Array.isArray(material)) for (const item of material) item.dispose()
    else material.dispose()
  }
  return options
}

// Presets are structuredCloned by ez-tree; options copied from one template
// let us apply detail and seed changes before the first generate call.
const presetCache = new Map<string, Tree['options']>()

type Detail = TreeDetail

export function makeForest(seed = 1, compact = false, renderer?: WebGLRenderer) {
  const group = new Group()
  const rand = seeded(seed)
  const horizon = new Color(0xdbe5c8)
  const sky = new Color(0x5792c8)
  const fog = new Fog(horizon, 95, 980)
  let weather = forestWeatherParams(forestWeatherSpecs.clear)

  // Sky dome follows the player so the horizon never clips the camera frustum.
  const sunDir = new Vector3(-0.56, 0.44, -0.52).normalize()
  const skyUniforms = {
    uZenith: { value: sky.clone() },
    uHorizon: { value: horizon.clone() },
    uSunDir: { value: sunDir.clone() },
    uSunColor: { value: new Color(0xffe3a6) },
    uSunDisk: { value: 1 },
  }
  const skyDome = new Mesh(
    new SphereGeometry(5000, 32, 16),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunDisk;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uZenith, pow(h, 0.58));
          float sun = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunColor * (pow(sun, 800.0) * 3.2 + pow(sun, 10.0) * 0.24) * uSunDisk;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  skyDome.frustumCulled = false
  group.add(skyDome)

  // Bake an IBL environment map from the sunlit sky + canopy bounce so puddles
  // on the muddy trail and metallic vehicle hulls catch crisp sky reflections.
  let environment: Texture | null = null
  if (renderer && typeof PMREMGenerator === 'function') {
    try {
      const pmrem = new PMREMGenerator(renderer)
      const envScene = new Scene()
      const envDome = new Mesh(
        new SphereGeometry(40, 24, 12),
        new ShaderMaterial({
          side: BackSide,
          uniforms: skyUniforms,
          vertexShader: `
            varying vec3 vDir;
            void main() {
              vDir = normalize(position);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
          fragmentShader: `
            uniform vec3 uZenith;
            uniform vec3 uHorizon;
            uniform vec3 uSunDir;
            uniform vec3 uSunColor;
            varying vec3 vDir;
            void main() {
              vec3 d = normalize(vDir);
              float up = clamp(d.y, 0.0, 1.0);
              vec3 skyCol = mix(uHorizon, uZenith, pow(up, 0.55));
              vec3 canopyCol = mix(vec3(0.08, 0.14, 0.06), vec3(0.22, 0.34, 0.15), clamp(d.y * 2.0 + 0.5, 0.0, 1.0));
              vec3 col = d.y >= 0.0 ? skyCol : canopyCol;
              float sun = max(dot(d, normalize(uSunDir)), 0.0);
              col += uSunColor * (pow(sun, 180.0) * 3.8 + pow(sun, 10.0) * 0.35);
              gl_FragColor = vec4(col, 1.0);
            }`,
        }),
      )
      envScene.add(envDome)
      const rt = pmrem.fromScene(envScene, 0.03)
      environment = rt.texture
      envDome.geometry.dispose()
      ;(envDome.material as Material).dispose()
      pmrem.dispose()
    } catch {
      environment = null
    }
  }

  // Warm golden daylight plus a cool sky fill keeps the canopy readable.
  const sun = new DirectionalLight(0xffe7ba, 2.65)
  sun.castShadow = true
  sun.shadow.mapSize.set(compact ? 1024 : 2048, compact ? 1024 : 2048)
  sun.shadow.camera.left = -95
  sun.shadow.camera.right = 95
  sun.shadow.camera.top = 95
  sun.shadow.camera.bottom = -95
  sun.shadow.camera.near = 10
  sun.shadow.camera.far = 420
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.7
  group.add(sun, sun.target)
  const hemi = new HemisphereLight(0xc8e4f5, 0x455b2b, 1.15)
  group.add(hemi)

  // Forest floor and dirt trail. The floor is pushed back in depth and the
  // road pulled forward so distant grass never z-fights across the trail.
  // The road ribbon carries its own deck height (trailLift), so vehicles ride
  // on top of the dirt surface instead of sinking into it on the trail.
  const groundMap = groundTexture()
  const ground = new Mesh(
    groundGeometry(compact),
    new MeshStandardMaterial({
      map: groundMap,
      bumpMap: groundMap,
      bumpScale: 2.4,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    }),
  )
  ground.receiveShadow = true
  group.add(ground)

  const roadTex = roadTextures()
  const roadMaterial = new MeshStandardMaterial({
    map: roadTex.map,
    bumpMap: roadTex.bumpMap,
    bumpScale: 2.6,
    roughnessMap: roadTex.roughnessMap,
    roughness: 1,
    metalness: 0.03,
    envMapIntensity: 0.9,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })
  const road = new Mesh(roadGeometry(), roadMaterial)
  road.receiveShadow = true
  group.add(road)

  // Rocky forest creek running along the left side of the winding trail.
  const streamUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDir.clone() },
    uSkyTop: { value: sky.clone() },
    uHorizon: { value: horizon.clone() },
    uFogColor: { value: horizon.clone() },
    uFogNear: { value: 95 },
    uFogFar: { value: 980 },
  }
  const stream = new Mesh(
    streamGeometry(),
    new ShaderMaterial({
      transparent: true,
      uniforms: streamUniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSkyTop;
        uniform vec3 uHorizon;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        varying vec2 vUv;
        varying vec3 vWorld;
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        void main() {
          float edgeDist = abs(vUv.x - 0.5) * 2.0;
          float bankAlpha = 1.0 - smoothstep(0.68, 1.0, edgeDist);
          vec2 flowUv = vec2(vUv.x * 4.5, vUv.y * 2.2 - uTime * 0.72);
          float n1 = noise(flowUv * 4.2);
          float n2 = noise(flowUv * 9.5 + vec2(2.3, -uTime * 0.45));
          vec3 n = normalize(vec3((n1 - 0.5) * 0.55, 1.0, (n2 - 0.5) * 0.55));
          vec3 viewDir = normalize(cameraPosition - vWorld);
          vec3 refl = reflect(-viewDir, n);
          float fresnel = mix(0.08, 0.52, pow(1.0 - max(dot(viewDir, n), 0.0), 4.0));
          vec3 skyRefl = mix(uHorizon * 0.55, uSkyTop * 0.88, clamp(refl.y * 0.9 + 0.12, 0.0, 1.0));
          float sunSpec = pow(max(dot(refl, normalize(uSunDir)), 0.0), 180.0) * 1.4;
          vec3 waterBase = vec3(0.032, 0.105, 0.095);
          float rapids = smoothstep(0.76, 0.94, n1 * 0.65 + n2 * 0.55) * 0.72 + smoothstep(0.8, 0.98, edgeDist) * 0.32;
          vec3 col = mix(waterBase, skyRefl, fresnel) + vec3(1.0, 0.92, 0.74) * sunSpec;
          col = mix(col, vec3(0.76, 0.86, 0.88), clamp(rapids, 0.0, 0.72));
          float dist = length(cameraPosition - vWorld);
          float fogFactor = smoothstep(uFogNear, uFogFar, dist);
          col = mix(col, uFogColor, fogFactor);
          gl_FragColor = vec4(col, bankAlpha * 0.92);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  stream.renderOrder = 1
  group.add(stream)

  // A continuous distant ridge makes the edge of the playable valley readable.
  const hillGeometry = new SphereGeometry(1, 32, 16)
  const hillMaterial = new MeshStandardMaterial({ color: 0x45604c, roughness: 1 })
  for (let i = 0; i < 32; i++) {
    const angle = (i / 32) * Math.PI * 2
    const distance = 2180 + rand() * 70
    const width = 190 + rand() * 150
    const hill = new Mesh(hillGeometry, hillMaterial)
    hill.scale.set(width, 180 + rand() * 100, width * (0.7 + rand() * 0.5))
    hill.position.set(Math.cos(angle) * distance, 85, Math.sin(angle) * distance)
    hill.rotation.y = angle + Math.PI / 2
    hill.castShadow = true
    hill.receiveShadow = true
    group.add(hill)
  }

  // A broken bridge and fallen timber visibly close each end of the highway.
  const barrierMaterial = new MeshStandardMaterial({ color: 0x51483a, roughness: 0.96 })
  const warningMaterial = new MeshStandardMaterial({ color: 0xb77a24, roughness: 0.8 })
  for (const end of [-1, 1]) {
    const z = end * 1940
    const cx = trailCenterX(z)
    const deck = new Mesh(new BoxGeometry(12, 0.7, 13), barrierMaterial)
    deck.position.set(cx, groundHeight(cx, z) + 0.4, z)
    deck.rotation.y = end * 0.1
    group.add(deck)
    const fallen = new Mesh(new CylinderGeometry(0.8, 1.15, 19, 9), barrierMaterial)
    fallen.rotation.z = Math.PI / 2
    fallen.rotation.y = end * 0.16
    fallen.position.set(cx, groundHeight(cx, z) + 1.2, z - end * 15)
    fallen.castShadow = true
    group.add(fallen)
    for (const side of [-1, 1]) {
      const stump = new Mesh(new CylinderGeometry(0.65, 0.9, 5.5, 8), barrierMaterial)
      stump.position.set(cx + side * 7.8, groundHeight(cx + side * 7.8, z) + 2.75, z)
      stump.rotation.z = side * 0.22
      group.add(stump)
      const sign = new Mesh(new BoxGeometry(2.2, 1.3, 0.18), warningMaterial)
      sign.position.set(cx + side * 5.5, groundHeight(cx + side * 5.5, z) + 2.1, z - end * 2)
      group.add(sign)
    }
  }

  type Bucket = {
    matrices: Matrix4[]
    bark: Color[]
    leaves: Color[]
    trees: { x: number; y: number; z: number; radius: number; scale: number }[]
    detail: Detail
    shadow: boolean
    preset: string
    variant: number
  }
  type Swell = {
    bark: InstancedMesh
    leaves: InstancedMesh
    index: number
    base: Matrix4
    x: number
    y: number
    z: number
    radius: number
    canopy: number
    bush: boolean
    energy: number
    dirX: number
    dirZ: number
    age: number
    duration: number
    amp: number
  }
  const buckets: Bucket[] = []
  const swells: Swell[] = []
  const bucketFor = (preset: string, variant: number, detail: Detail, shadow: boolean) => {
    let bucket = buckets.find((b) => b.preset === preset && b.detail === detail && b.variant === variant)
    if (!bucket) {
      bucket = { matrices: [], bark: [], leaves: [], trees: [], detail, shadow, preset, variant }
      buckets.push(bucket)
    }
    return bucket
  }

  // Trees, bushes and boulders come from the shared layout the physics collides with.
  const layout = generateForestLayout(seed, compact)
  const dummy = new Object3D()
  const farFieldCount = compact ? 1800 : 5200
  const farField = new InstancedMesh(
    new IcosahedronGeometry(1, 1),
    new MeshStandardMaterial({ color: 0x25402d, roughness: 1 }),
    farFieldCount,
  )
  for (let i = 0; i < farFieldCount; i++) {
    const angle = rand() * Math.PI * 2
    const radius = 1050 + Math.sqrt(rand()) * 1500
    const x = Math.cos(angle) * radius
    const z = Math.sin(angle) * radius
    dummy.position.set(x, groundHeight(x, z) + 7, z)
    dummy.rotation.set(0, rand() * Math.PI * 2, 0)
    const scale = 8 + rand() * 23
    dummy.scale.set(scale * (0.55 + rand() * 0.4), scale, scale * (0.55 + rand() * 0.4))
    dummy.updateMatrix()
    farField.setMatrixAt(i, dummy.matrix)
    const shade = 0.72 + rand() * 0.34
    farField.setColorAt(i, new Color(shade * 0.74, shade, shade * 0.78))
  }
  farField.instanceMatrix.needsUpdate = true
  if (farField.instanceColor) farField.instanceColor.needsUpdate = true
  farField.receiveShadow = true
  group.add(farField)
  const obstacles = makeObstacleField(layout)
  for (const tree of layout.trees) {
    const bucket = bucketFor(tree.preset, tree.variant, tree.detail, tree.shadow)
    dummy.position.set(tree.x, tree.y, tree.z)
    dummy.rotation.set(tree.tiltX, tree.yaw, tree.tiltZ)
    dummy.scale.setScalar(tree.scale)
    dummy.updateMatrix()
    bucket.matrices.push(dummy.matrix.clone())
    bucket.bark.push(new Color(tree.bark, tree.bark * 0.98, tree.bark * 0.94))
    bucket.leaves.push(new Color(tree.leaf[0], tree.leaf[1], tree.leaf[2]))
    bucket.trees.push({ x: tree.x, y: tree.y, z: tree.z, radius: tree.radius, scale: tree.scale })
  }

  // Bushes from the same generator fill the trail edges.
  const bushBucket = bucketFor('Bush 2', 0, 'far', true)
  for (const bush of layout.bushes) {
    dummy.position.set(bush.x, bush.y, bush.z)
    dummy.rotation.set(0, bush.yaw, 0)
    dummy.scale.setScalar(bush.scale)
    dummy.updateMatrix()
    bushBucket.matrices.push(dummy.matrix.clone())
    bushBucket.bark.push(new Color(0.85, 0.85, 0.8))
    bushBucket.leaves.push(new Color(bush.leaf[0], bush.leaf[1], bush.leaf[2]))
    bushBucket.trees.push({
      x: bush.x,
      y: bush.y,
      z: bush.z,
      radius: Math.max(0.45, bush.scale * 0.7),
      scale: bush.scale,
    })
  }

  // Loading an ez-tree preset generates immediately, so reuse one options
  // template per preset and copy it before applying detail and seed changes.
  const createTree = (preset: string) => {
    let template = presetCache.get(preset)
    if (!template) {
      template = makeTreeOptions(preset)
      presetCache.set(preset, template)
    }
    const tree = new Tree()
    tree.options.copy(template)
    return tree
  }

  const sway: Material[] = []
  for (const bucket of buckets) {
    const tree = createTree(bucket.preset)
    tree.options.seed += (bucket.detail === 'near' ? 0 : 7919) + bucket.variant * 104729
    const options = tree.options
    if (bucket.detail === 'near') {
      for (const k of LEVELS) {
        options.branch.segments[k] = Math.max(3, Math.round(options.branch.segments[k] * 0.55))
        options.branch.sections[k] = Math.max(2, Math.round(options.branch.sections[k] * 0.55))
      }
      options.leaves.count = Math.max(4, Math.round(options.leaves.count * 0.45))
      options.leaves.size *= 1.35
    } else {
      options.branch.levels = Math.min(options.branch.levels, 2)
      for (const k of LEVELS) {
        options.branch.segments[k] = k === 0 ? 4 : 3
        options.branch.sections[k] = Math.max(2, Math.round(options.branch.sections[k] * 0.22))
      }
      options.leaves.count = Math.max(1, Math.round(options.leaves.count * 0.08))
      options.leaves.size *= 2.2
    }
    tree.generate()
    const barkMaterial = tree.branchesMesh.material as Material
    const leafMaterial = tree.leavesMesh.material as Material
    // ez-tree swaps project_vertex for a wind shader that only applies the
    // world matrix, which would collapse every instanced canopy onto the
    // origin. Re-apply the instance transform before the view matrix.
    const compileLeaves = leafMaterial.onBeforeCompile
    leafMaterial.onBeforeCompile = (shader, renderer) => {
      compileLeaves.call(leafMaterial, shader, renderer)
      shader.vertexShader = shader.vertexShader.replace(
        'mvPosition = modelViewMatrix * mvPosition;',
        `#ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;`,
      )
    }
    sway.push(leafMaterial)

    const bark = new InstancedMesh(tree.branchesMesh.geometry, barkMaterial, bucket.matrices.length)
    const leaves = new InstancedMesh(tree.leavesMesh.geometry, leafMaterial, bucket.matrices.length)
    for (let i = 0; i < bucket.matrices.length; i++) {
      bark.setMatrixAt(i, bucket.matrices[i])
      leaves.setMatrixAt(i, bucket.matrices[i])
      bark.setColorAt(i, bucket.bark[i])
      leaves.setColorAt(i, bucket.leaves[i])
    }
    for (const mesh of [bark, leaves]) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.castShadow = bucket.shadow
      mesh.receiveShadow = true
      group.add(mesh)
    }
    // Only nearby trees and bushes can be seen reacting to a blast; far hillside
    // instances stay untouched so a strike never rewrites thousands of matrices.
    const bush = bucket === bushBucket
    if (bucket.detail === 'near' || bush) {
      for (let i = 0; i < bucket.trees.length; i++) {
        const tree = bucket.trees[i]
        swells.push({
          bark,
          leaves,
          index: i,
          base: bucket.matrices[i].clone(),
          x: tree.x,
          y: tree.y,
          z: tree.z,
          radius: tree.radius,
          canopy: Math.min(15, 6 + tree.scale * 26),
          bush,
          energy: 0,
          dirX: 0,
          dirZ: 1,
          age: 0,
          duration: bush ? 0.85 : 1.3,
          amp: bush ? 0.42 : 0.16,
        })
      }
    }
  }

  // Grass tufts: two crossed alpha-tested blades per instance, layered densely
  // along the road verges and across the sunlit forest floor.
  const tuftMap = tuftTexture()
  const blade = new PlaneGeometry(1, 1)
  blade.translate(0, 0.5, 0)
  const cross = blade.clone()
  cross.rotateY(Math.PI / 2)
  const tuftGeometry = mergeGeometries([blade, cross])!
  const tuftMaterial = new MeshStandardMaterial({
    map: tuftMap,
    alphaTest: 0.35,
    side: DoubleSide,
    roughness: 0.92,
  })
  // Kept short and set back from the trail so no blades overlap the dirt road
  // or rise high enough to hide a vehicle driving through the grass.
  const vergeCount = compact ? 1400 : 4200
  const vergeTufts = new InstancedMesh(tuftGeometry, tuftMaterial, vergeCount)
  let vergePlaced = 0
  for (let i = 0; i < vergeCount * 2 && vergePlaced < vergeCount; i++) {
    const side = rand() > 0.5 ? 1 : -1
    const size = 0.32 + rand() * 0.42
    const pz = -520 + rand() * 1040
    const px = trailCenterX(pz) + side * (5.25 + size * 0.55 + rand() * 16)
    if (Math.abs(px - streamCenterX(pz)) < 3.4) continue
    dummy.position.set(px, groundHeight(px, pz), pz)
    dummy.rotation.set(0, rand() * Math.PI * 2, 0)
    dummy.scale.set(size * 1.45, size, size * 1.45)
    dummy.updateMatrix()
    vergeTufts.setMatrixAt(vergePlaced, dummy.matrix)
    const shade = 0.8 + rand() * 0.28
    vergeTufts.setColorAt(vergePlaced, new Color(shade * 0.94, shade * 1.04, shade * 0.82))
    vergePlaced++
  }
  vergeTufts.count = vergePlaced
  vergeTufts.instanceMatrix.needsUpdate = true
  if (vergeTufts.instanceColor) vergeTufts.instanceColor.needsUpdate = true
  vergeTufts.receiveShadow = true
  group.add(vergeTufts)

  const tuftCount = compact ? 1100 : 3200
  const tufts = new InstancedMesh(tuftGeometry, tuftMaterial, tuftCount)
  let tuftPlaced = 0
  for (let i = 0; i < tuftCount * 2 && tuftPlaced < tuftCount; i++) {
    const side = rand() > 0.5 ? 1 : -1
    const size = 0.34 + rand() * 0.48
    const pz = -520 + rand() * 1040
    const px = trailCenterX(pz) + side * (16 + size * 0.6 + rand() * 54)
    if (Math.abs(px - streamCenterX(pz)) < 3.4) continue
    dummy.position.set(px, groundHeight(px, pz), pz)
    dummy.rotation.set(0, rand() * Math.PI * 2, 0)
    dummy.scale.set(size * 1.4, size, size * 1.4)
    dummy.updateMatrix()
    tufts.setMatrixAt(tuftPlaced, dummy.matrix)
    const shade = 0.76 + rand() * 0.28
    tufts.setColorAt(tuftPlaced, new Color(shade * 0.92, shade, shade * 0.84))
    tuftPlaced++
  }
  tufts.count = tuftPlaced
  tufts.instanceMatrix.needsUpdate = true
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true
  tufts.receiveShadow = true
  group.add(tufts)

  // Tropical ferns & broadleaf undergrowth along the road shoulders and creek banks.
  const fernMap = fernTexture()
  const fernPlanes: BufferGeometry[] = []
  for (let k = 0; k < 3; k++) {
    const p = new PlaneGeometry(1.2, 1.05)
    p.translate(0, 0.48, 0)
    p.rotateX(0.26)
    p.rotateY((k * Math.PI) / 3)
    fernPlanes.push(p)
  }
  const fernGeometry = mergeGeometries(fernPlanes)!
  const fernMaterial = new MeshStandardMaterial({
    map: fernMap,
    alphaTest: 0.38,
    side: DoubleSide,
    roughness: 0.86,
  })
  const fernCount = compact ? 550 : 1650
  const ferns = new InstancedMesh(fernGeometry, fernMaterial, fernCount)
  let fernPlaced = 0
  for (let i = 0; i < fernCount * 2 && fernPlaced < fernCount; i++) {
    const pz = -500 + rand() * 1000
    const nearStream = i % 3 === 0
    const side = rand() > 0.5 ? 1 : -1
    const px = nearStream
      ? streamCenterX(pz) + side * (2.8 + rand() * 3.5)
      : trailCenterX(pz) + side * (5.5 + rand() * 24)
    if (Math.abs(px - trailCenterX(pz)) < 5.3 || Math.abs(px - streamCenterX(pz)) < 2.6) continue
    const size = 0.72 + rand() * 0.78
    dummy.position.set(px, groundHeight(px, pz) - 0.04, pz)
    dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14)
    dummy.scale.set(size * 1.15, size, size * 1.15)
    dummy.updateMatrix()
    ferns.setMatrixAt(fernPlaced, dummy.matrix)
    const shade = 0.78 + rand() * 0.32
    ferns.setColorAt(fernPlaced, new Color(shade * 0.92, shade * 1.04, shade * 0.8))
    fernPlaced++
  }
  ferns.count = fernPlaced
  ferns.instanceMatrix.needsUpdate = true
  if (ferns.instanceColor) ferns.instanceColor.needsUpdate = true
  ferns.castShadow = true
  ferns.receiveShadow = true
  group.add(ferns)

  // Weathered wooden split-rail fence sections following the winding trail verge.
  const fenceRuns: { side: number; z0: number; panels: number }[] = []
  for (let z = -460; z <= 420; z += 74) {
    for (const side of [-1, 1]) {
      if (rand() < 0.68) fenceRuns.push({ side, z0: z + (rand() - 0.5) * 10, panels: 3 + Math.floor(rand() * 4) })
    }
  }
  const postPositions: { x: number; y: number; z: number; tilt: number }[] = []
  const railSegments: { x: number; y: number; z: number; yaw: number; len: number }[] = []
  for (const run of fenceRuns) {
    const span = 3.2
    const offset = run.side * 5.95
    for (let i = 0; i <= run.panels; i++) {
      const pz = run.z0 + i * span
      const px = trailCenterX(pz) + offset + (rand() - 0.5) * 0.14
      const py = groundHeight(px, pz)
      postPositions.push({ x: px, y: py, z: pz, tilt: (rand() - 0.5) * 0.06 })
      if (i < run.panels) {
        const nz = run.z0 + (i + 1) * span
        const nx = trailCenterX(nz) + offset + (rand() - 0.5) * 0.14
        const ny = groundHeight(nx, nz)
        const mx = (px + nx) * 0.5
        const mz = (pz + nz) * 0.5
        const my = (py + ny) * 0.5
        const len = Math.hypot(nx - px, nz - pz)
        const yaw = Math.atan2(nx - px, nz - pz)
        railSegments.push({ x: mx, y: my + 0.42, z: mz, yaw, len })
        railSegments.push({ x: mx, y: my + 0.82, z: mz, yaw, len })
      }
    }
  }
  if (postPositions.length > 0) {
    const woodTex = woodTextures()
    const woodMaterial = new MeshStandardMaterial({
      color: 0xb7a690,
      map: woodTex.map,
      bumpMap: woodTex.bumpMap,
      bumpScale: 0.45,
      roughness: 0.94,
    })
    const postGeo = new CylinderGeometry(0.075, 0.09, 1.15, 7)
    postGeo.translate(0, 0.52, 0)
    const posts = new InstancedMesh(postGeo, woodMaterial, postPositions.length)
    postPositions.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z)
      dummy.rotation.set(p.tilt, rand() * Math.PI, p.tilt * 0.7)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      posts.setMatrixAt(idx, dummy.matrix)
      const s = 0.85 + rand() * 0.25
      posts.setColorAt(idx, new Color(s, s * 0.96, s * 0.9))
    })
    posts.instanceMatrix.needsUpdate = true
    if (posts.instanceColor) posts.instanceColor.needsUpdate = true
    posts.castShadow = true
    posts.receiveShadow = true
    group.add(posts)

    const railGeo = new BoxGeometry(0.07, 0.09, 1)
    const rails = new InstancedMesh(railGeo, woodMaterial, railSegments.length)
    railSegments.forEach((r, idx) => {
      dummy.position.set(r.x, r.y, r.z)
      dummy.rotation.set(0, r.yaw, 0)
      dummy.scale.set(1, 1, r.len + 0.08)
      dummy.updateMatrix()
      rails.setMatrixAt(idx, dummy.matrix)
      const s = 0.85 + rand() * 0.25
      rails.setColorAt(idx, new Color(s, s * 0.96, s * 0.9))
    })
    rails.instanceMatrix.needsUpdate = true
    if (rails.instanceColor) rails.instanceColor.needsUpdate = true
    rails.castShadow = true
    rails.receiveShadow = true
    group.add(rails)
  }

  // Boulders: lumpy displaced stone with PBR rock textures and mossy crown tint.
  const rockGeometry = (() => {
    const base = new IcosahedronGeometry(1, 3)
    base.deleteAttribute('normal')
    base.deleteAttribute('uv')
    const merged = mergeVertices(base, 1e-4)
    const position = merged.attributes.position
    const colors = new Float32Array(position.count * 3)
    const uvs = new Float32Array(position.count * 2)
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i)
      const y = position.getY(i)
      const z = position.getZ(i)
      const lump =
        1 +
        0.16 * Math.sin(x * 3.1 + z * 2.3) * Math.cos(y * 2.7 - x * 1.9) +
        0.07 * Math.sin(x * 9.3 + y * 7.1 + z * 8.7)
      position.setXYZ(i, x * lump, y * lump, z * lump)
      uvs[i * 2] = Math.atan2(z, x) / (Math.PI * 2) + 0.5
      uvs[i * 2 + 1] = Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI + 0.5
      const top = Math.max(0, Math.min(1, (y - 0.15) * 1.8))
      colors[i * 3] = 1 - 0.42 * top
      colors[i * 3 + 1] = 1 - 0.08 * top
      colors[i * 3 + 2] = 1 - 0.5 * top
    }
    merged.setAttribute('uv', new BufferAttribute(uvs, 2))
    merged.setAttribute('color', new BufferAttribute(colors, 3))
    merged.computeVertexNormals()
    return merged
  })()
  const rockTex = rockTextures()
  const rockMaterial = new MeshStandardMaterial({
    color: 0xa4a69e,
    map: rockTex.map,
    bumpMap: rockTex.bumpMap,
    bumpScale: 0.75,
    roughnessMap: rockTex.roughnessMap,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.03,
  })
  const rocks = new InstancedMesh(rockGeometry, rockMaterial, layout.rocks.length)
  layout.rocks.forEach((rock, i) => {
    dummy.position.set(rock.x, rock.y, rock.z)
    dummy.rotation.set(rock.rx, rock.ry, rock.rz)
    dummy.scale.set(rock.sx, rock.sy, rock.sz)
    dummy.updateMatrix()
    rocks.setMatrixAt(i, dummy.matrix)
    rocks.setColorAt(i, new Color(rock.shade * 0.95, rock.shade, rock.shade * 0.9))
  })
  rocks.instanceMatrix.needsUpdate = true
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true
  rocks.castShadow = true
  rocks.receiveShadow = true
  group.add(rocks)

  // Snowfall: a recycling box of flakes centred on the vehicle.
  const snowSize = 64
  const snowMap = canvasTexture(snowSize, snowSize, 2211, (ctx) => {
    ctx.clearRect(0, 0, snowSize, snowSize)
    const g = ctx.createRadialGradient(snowSize / 2, snowSize / 2, 0, snowSize / 2, snowSize / 2, snowSize / 2)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.35, 'rgba(255,255,255,0.85)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, snowSize, snowSize)
  })
  const snowBox = { x: 120, y: 46, z: 120 }
  const snowCount = compact ? 850 : 2100
  const snowGeometry = new BufferGeometry()
  const snowBase = new Float32Array(snowCount * 3)
  for (let i = 0; i < snowCount; i++) {
    snowBase[i * 3] = rand() * snowBox.x
    snowBase[i * 3 + 1] = rand() * snowBox.y
    snowBase[i * 3 + 2] = rand() * snowBox.z
  }
  const snowPositions = new Float32Array(snowCount * 3)
  const snowAttr = new BufferAttribute(snowPositions, 3)
  snowAttr.setUsage(DynamicDrawUsage)
  snowGeometry.setAttribute('position', snowAttr)
  const snowMaterial = new PointsMaterial({
    map: snowMap,
    color: 0xffffff,
    size: 0.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    alphaTest: 0.02,
  })
  const snow = new Points(snowGeometry, snowMaterial)
  snow.frustumCulled = false
  snow.visible = false
  group.add(snow)

  // Blast shockwave: trunks and bushes near a TOW impact jolt away from the
  // explosion and spring back. Returns nearby canopy points for leaf debris.
  const swayAxis = new Vector3()
  const swayRotation = new Matrix4()
  const swayMatrix = new Matrix4()
  const swayPivot = new Matrix4()
  const shockwave = (x: number, z: number, radius: number) => {
    const reach = Math.max(0, radius) + 2.5
    const canopies: { x: number; y: number; z: number; strength: number; distance: number }[] = []
    for (const tree of swells) {
      const dx = tree.x - x
      const dz = tree.z - z
      const distance = Math.hypot(dx, dz)
      const edge = Math.max(0, distance - tree.radius)
      if (edge >= reach) continue
      const strength = 0.25 + 0.75 * (1 - edge / reach)
      if (strength > tree.energy) {
        tree.energy = strength
        tree.age = 0
        if (distance > 1e-4) {
          tree.dirX = dx / distance
          tree.dirZ = dz / distance
        } else {
          tree.dirX = 1
          tree.dirZ = 0
        }
      }
      if (!tree.bush && strength > 0.2) {
        canopies.push({ x: tree.x, y: tree.y + tree.canopy, z: tree.z, strength, distance: edge })
      }
    }
    canopies.sort((a, b) => a.distance - b.distance)
    return canopies.slice(0, 8).map(({ x: cx, y: cy, z: cz, strength }) => ({
      x: cx,
      y: cy,
      z: cz,
      strength,
    }))
  }
  const animateSwells = (dt: number) => {
    if (!(dt > 0)) return
    for (const tree of swells) {
      if (tree.energy <= 0) continue
      tree.age += dt
      if (tree.age >= tree.duration) {
        tree.energy = 0
        tree.bark.setMatrixAt(tree.index, tree.base)
        tree.leaves.setMatrixAt(tree.index, tree.base)
        tree.bark.instanceMatrix.needsUpdate = true
        tree.leaves.instanceMatrix.needsUpdate = true
        continue
      }
      const t = tree.age
      const decay = Math.exp(-(tree.bush ? 4.2 : 3.2) * t) * Math.sin(t * (tree.bush ? 16 : 10.5))
      const angle = tree.amp * tree.energy * decay
      swayAxis.set(tree.dirZ, 0, -tree.dirX)
      swayRotation.makeRotationAxis(swayAxis, angle)
      swayMatrix.makeTranslation(tree.x, tree.y, tree.z)
      swayMatrix.multiply(swayRotation)
      swayPivot.makeTranslation(-tree.x, -tree.y, -tree.z)
      swayMatrix.multiply(swayPivot)
      swayMatrix.multiply(tree.base)
      tree.bark.setMatrixAt(tree.index, swayMatrix)
      tree.leaves.setMatrixAt(tree.index, swayMatrix)
      tree.bark.instanceMatrix.needsUpdate = true
      tree.leaves.instanceMatrix.needsUpdate = true
    }
  }

  const applyWeather = (params: ForestWeatherParams) => {
    weather = params
    skyUniforms.uZenith.value.setHex(params.skyTop)
    skyUniforms.uHorizon.value.setHex(params.skyHorizon)
    skyUniforms.uSunDisk.value = Math.max(0, Math.min(1, (params.sun - 0.45) / 1.4))
    streamUniforms.uSkyTop.value.setHex(params.skyTop)
    streamUniforms.uHorizon.value.setHex(params.skyHorizon)
    streamUniforms.uFogColor.value.setHex(params.fogColor)
    streamUniforms.uFogNear.value = params.fogNear
    streamUniforms.uFogFar.value = params.fogFar
    horizon.setHex(params.fogColor)
    fog.color.setHex(params.fogColor)
    fog.near = params.fogNear
    fog.far = params.fogFar
    sun.intensity = params.sun
    hemi.intensity = params.hemi
    roadMaterial.envMapIntensity = 0.35 + Math.max(0, Math.min(1, (params.sun - 0.5) / 1.9)) * 0.6
  }
  applyWeather(weather)

  const update = (time: number, dt: number, focus: Vector3) => {
    animateSwells(dt)
    skyDome.position.set(focus.x, 0, focus.z)
    streamUniforms.uTime.value = time
    const sx = Math.round(focus.x / 4) * 4
    const sz = Math.round(focus.z / 4) * 4
    sun.target.position.set(sx, 0, sz)
    sun.position.set(sx + sunDir.x * 190, sunDir.y * 190, sz + sunDir.z * 190)
    sun.target.updateMatrixWorld()
    for (const material of sway) {
      const shader = (
        material.userData as {
          shader?: {
            uniforms: {
              uTime: { value: number }
              uWindStrength?: { value: Vector3 }
            }
          }
        }
      ).shader
      if (shader) {
        shader.uniforms.uTime.value = time
        shader.uniforms.uWindStrength?.value.set(0.5 * weather.wind, 0, 0.5 * weather.wind)
      }
    }
    const snowAmount = weather.snow
    snow.visible = snowAmount > 0.02
    if (snow.visible) {
      snowMaterial.opacity = snowAmount * 0.92
      const { x: wx, y: wy, z: wz } = snowBox
      const driftX = time * weather.wind * 1.4
      const driftZ = time * weather.wind * 0.5
      for (let i = 0; i < snowCount; i++) {
        const j = i * 3
        const bx = snowBase[j]
        const by = snowBase[j + 1]
        const bz = snowBase[j + 2]
        const fall = ((by - time * (2.1 + (i % 7) * 0.22)) % wy + wy) % wy
        snowPositions[j] =
          focus.x + ((bx + driftX + Math.sin(time * 0.6 + i) * 0.7) % wx + wx) % wx - wx / 2
        snowPositions[j + 1] = focus.y - 3 + fall
        snowPositions[j + 2] =
          focus.z + ((bz + driftZ + Math.cos(time * 0.5 + i * 0.7) * 0.4) % wz + wz) % wz - wz / 2
      }
      snowAttr.needsUpdate = true
    }
  }

  return { group, fog, background: horizon, environment, sunDir, update, shockwave, setWeather: applyWeather, obstacles, layout }
}
