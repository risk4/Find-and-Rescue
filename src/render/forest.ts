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
  Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { Tree } from '@dgreenheck/ez-tree'
import { groundHeight } from '../simulation/terrain.ts'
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
    ctx.fillStyle = '#3b5730'
    ctx.fillRect(0, 0, 512, 512)
    const shades = ['#476a36', '#33501f', '#53783e', '#2c4220', '#60794a', '#4b6235']
    for (let i = 0; i < 1500; i++) {
      ctx.globalAlpha = 0.16 + rand() * 0.24
      ctx.fillStyle = shades[Math.floor(rand() * shades.length)]
      const r = 4 + rand() * 28
      ctx.beginPath()
      ctx.ellipse(rand() * 512, rand() * 512, r, r * (0.45 + rand() * 0.6), rand() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = rand() > 0.5 ? '#6d9050' : '#293b1d'
      ctx.fillRect(rand() * 512, rand() * 512, 1 + rand() * 1.6, 1 + rand() * 2.4)
    }
  })
  texture.repeat.set(120, 120)
  return texture
}

function roadTexture() {
  const texture = canvasTexture(256, 512, 4410, (ctx, rand) => {
    ctx.fillStyle = '#6f6047'
    ctx.fillRect(0, 0, 256, 512)
    // Wheel ruts and a faint mossy crown down the trail.
    ctx.fillStyle = 'rgba(52, 42, 30, 0.34)'
    ctx.fillRect(62, 0, 30, 512)
    ctx.fillRect(164, 0, 30, 512)
    ctx.fillStyle = 'rgba(74, 96, 48, 0.28)'
    ctx.fillRect(118, 0, 20, 512)
    for (let i = 0; i < 2200; i++) {
      ctx.globalAlpha = 0.2 + rand() * 0.45
      ctx.fillStyle = ['#8b7a5d', '#5a4c37', '#9d8c6d', '#4a3e2c'][Math.floor(rand() * 4)]
      const r = 0.7 + rand() * 2.4
      ctx.beginPath()
      ctx.arc(rand() * 256, rand() * 512, r, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  texture.repeat.set(1, 62)
  return texture
}

function tuftTexture() {
  return canvasTexture(128, 128, 7733, (ctx, rand) => {
    ctx.clearRect(0, 0, 128, 128)
    const greens = ['#4c7a34', '#5c8d3f', '#3d6a2b', '#6b9a47', '#557f38']
    for (let i = 0; i < 54; i++) {
      const x = 64 + (rand() - 0.5) * 104
      const length = 38 + rand() * 84
      const lean = (x - 64) * 0.55
      ctx.strokeStyle = greens[i % greens.length]
      ctx.lineWidth = 2 + rand() * 2.6
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(x, 128)
      ctx.quadraticCurveTo(x + lean * 0.35, 128 - length * 0.6, x + lean, 128 - length)
      ctx.stroke()
    }
  })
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

export function makeForest(seed = 1, compact = false) {
  const group = new Group()
  const rand = seeded(seed)
  const horizon = new Color(0xd1ded7)
  const sky = new Color(0x4f86c0)
  const fog = new Fog(horizon, 220, 4200)
  let weather = forestWeatherParams(forestWeatherSpecs.clear)

  // Sky dome follows the player so the horizon never clips the camera frustum.
  const sunDir = new Vector3(0.42, 0.56, 0.32).normalize()
  const skyUniforms = {
    uZenith: { value: sky.clone() },
    uHorizon: { value: horizon.clone() },
    uSunDir: { value: sunDir.clone() },
    uSunColor: { value: new Color(0xfff2d2) },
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
          col += uSunColor * (pow(sun, 900.0) * 3.0 + pow(sun, 12.0) * 0.16) * uSunDisk;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  skyDome.frustumCulled = false
  group.add(skyDome)

  // Warm daylight plus a cool sky fill keeps the canopy readable.
  const sun = new DirectionalLight(0xfff1d8, 2.3)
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
  const hemi = new HemisphereLight(0xbfd8f2, 0x55643f, 1.05)
  group.add(hemi)

  // Forest floor and dirt trail.
  const groundMap = groundTexture()
  const groundGeometry = new PlaneGeometry(5200, 5200, 256, 256)
  groundGeometry.rotateX(-Math.PI / 2)
  const groundPositions = groundGeometry.attributes.position
  for (let i = 0; i < groundPositions.count; i++) {
    groundPositions.setY(i, groundHeight(groundPositions.getX(i), groundPositions.getZ(i)))
  }
  groundGeometry.computeVertexNormals()
  const ground = new Mesh(groundGeometry, new MeshStandardMaterial({ map: groundMap, bumpMap: groundMap, bumpScale: 2.2, roughness: 0.98 }))
  ground.receiveShadow = true
  group.add(ground)

  const roadMap = roadTexture()
  const road = new Mesh(
    new PlaneGeometry(9.5, 5000),
    new MeshStandardMaterial({
      map: roadMap,
      bumpMap: roadMap,
      bumpScale: 3,
      roughness: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  )
  road.rotation.x = -Math.PI / 2
  road.position.y = 0.045
  road.receiveShadow = true
  group.add(road)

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
    const deck = new Mesh(new BoxGeometry(12, 0.7, 13), barrierMaterial)
    deck.position.set(0, groundHeight(0, z) + 0.4, z)
    deck.rotation.y = end * 0.1
    group.add(deck)
    const fallen = new Mesh(new CylinderGeometry(0.8, 1.15, 19, 9), barrierMaterial)
    fallen.rotation.z = Math.PI / 2
    fallen.rotation.y = end * 0.16
    fallen.position.set(0, groundHeight(0, z) + 1.2, z - end * 15)
    fallen.castShadow = true
    group.add(fallen)
    for (const side of [-1, 1]) {
      const stump = new Mesh(new CylinderGeometry(0.65, 0.9, 5.5, 8), barrierMaterial)
      stump.position.set(side * 7.8, groundHeight(side * 7.8, z) + 2.75, z)
      stump.rotation.z = side * 0.22
      group.add(stump)
      const sign = new Mesh(new BoxGeometry(2.2, 1.3, 0.18), warningMaterial)
      sign.position.set(side * 5.5, groundHeight(side * 5.5, z) + 2.1, z - end * 2)
      group.add(sign)
    }
  }

  type Bucket = { matrices: Matrix4[]; bark: Color[]; leaves: Color[]; detail: Detail; shadow: boolean; preset: string; variant: number }
  const buckets: Bucket[] = []
  const bucketFor = (preset: string, variant: number, detail: Detail, shadow: boolean) => {
    let bucket = buckets.find((b) => b.preset === preset && b.detail === detail && b.variant === variant)
    if (!bucket) {
      bucket = { matrices: [], bark: [], leaves: [], detail, shadow, preset, variant }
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
  }

  // Grass tufts: two crossed alpha-tested blades per instance.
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
    roughness: 1,
  })
  const tuftCount = compact ? 900 : 2600
  const tufts = new InstancedMesh(tuftGeometry, tuftMaterial, tuftCount)
  for (let i = 0; i < tuftCount; i++) {
    const side = rand() > 0.5 ? 1 : -1
    const px = side * (5.2 + rand() * 58)
    const pz = -500 + rand() * 1000
    const size = 0.4 + rand() * 0.75
    dummy.position.set(px, groundHeight(px, pz), pz)
    dummy.rotation.set(0, rand() * Math.PI * 2, 0)
    dummy.scale.set(size * 1.25, size, size * 1.25)
    dummy.updateMatrix()
    tufts.setMatrixAt(i, dummy.matrix)
    const shade = 0.8 + rand() * 0.25
    tufts.setColorAt(i, new Color(shade, shade, shade * 0.9))
  }
  tufts.instanceMatrix.needsUpdate = true
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true
  tufts.receiveShadow = true
  group.add(tufts)

  // Boulders: lumpy displaced stone, mossy on top, with the exact bounds the physics uses.
  const rockGeometry = (() => {
    const base = new IcosahedronGeometry(1, 3)
    base.deleteAttribute('normal')
    base.deleteAttribute('uv')
    const merged = mergeVertices(base, 1e-4)
    const position = merged.attributes.position
    const colors = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i)
      const y = position.getY(i)
      const z = position.getZ(i)
      const lump =
        1 +
        0.16 * Math.sin(x * 3.1 + z * 2.3) * Math.cos(y * 2.7 - x * 1.9) +
        0.07 * Math.sin(x * 9.3 + y * 7.1 + z * 8.7)
      position.setXYZ(i, x * lump, y * lump, z * lump)
      const top = Math.max(0, Math.min(1, (y - 0.15) * 1.8))
      colors[i * 3] = 1 - 0.42 * top
      colors[i * 3 + 1] = 1 - 0.08 * top
      colors[i * 3 + 2] = 1 - 0.5 * top
    }
    merged.setAttribute('color', new BufferAttribute(colors, 3))
    merged.computeVertexNormals()
    return merged
  })()
  const rockMaterial = new MeshStandardMaterial({ color: 0x8a8b84, vertexColors: true, roughness: 0.93, metalness: 0.02 })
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

  const applyWeather = (params: ForestWeatherParams) => {
    weather = params
    skyUniforms.uZenith.value.setHex(params.skyTop)
    skyUniforms.uHorizon.value.setHex(params.skyHorizon)
    skyUniforms.uSunDisk.value = Math.max(0, Math.min(1, (params.sun - 0.45) / 1.4))
    horizon.setHex(params.fogColor)
    fog.color.setHex(params.fogColor)
    fog.near = params.fogNear
    fog.far = params.fogFar
    sun.intensity = params.sun
    hemi.intensity = params.hemi
  }
  applyWeather(weather)

  const update = (time: number, _dt: number, focus: Vector3) => {
    skyDome.position.set(focus.x, 0, focus.z)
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

  return { group, fog, background: horizon, update, setWeather: applyWeather, obstacles, layout }
}
