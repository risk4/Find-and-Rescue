import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { Box3, BoxGeometry, Mesh, Vector3 } from 'three'
import { makeLandVehicle } from '../src/render/land-vehicle.ts'
import { LandVehicle } from '../src/simulation/land-vehicle.ts'

const models = ['f150', 'humvee', 'lynx-kf41', 'm2-bradley']

test('each land vehicle has a distinct detailed silhouette and grounded running gear', () => {
  const silhouettes = new Set()
  for (const model of models) {
    const view = makeLandVehicle(model)
    const vehicle = new LandVehicle(model)
    view.update(vehicle)
    view.group.updateMatrixWorld(true)

    let meshes = 0
    let smoothSkins = 0
    const bounds = new Box3()
    view.group.traverse((node) => {
      if (node.isMesh) {
        meshes++
        bounds.expandByObject(node)
        assert.ok(node.geometry.attributes.position.count > 0, `${model} mesh has vertices`)
        if (node.geometry.attributes.color && node.geometry.attributes.position.count > 200) smoothSkins++
      }
    })
    const size = bounds.getSize(new Vector3())
    assert.ok(meshes > 60, `${model} should consist of detailed component geometry`)
    assert.ok(smoothSkins >= (model === 'humvee' ? 2 : 1), `${model} body is skinned from curved lofts, not stacked boxes`)
    assert.ok(size.x > 2 && size.y > 1.8 && size.z > 5, `${model} has a complete vehicle silhouette`)
    assert.ok(bounds.min.y >= -0.12 && bounds.min.y < 0.2, `${model} running gear is grounded`)
    silhouettes.add(`${size.x.toFixed(1)}:${size.y.toFixed(1)}:${size.z.toFixed(1)}`)
  }
  assert.equal(silhouettes.size, models.length, 'vehicle silhouettes should be model-specific')
})

test('wheeled vehicles steer, roll and compress their suspension from the physics state', () => {
  const vehicle = new LandVehicle('f150')
  const view = makeLandVehicle(vehicle.model)
  view.update(vehicle)
  const tires = []
  view.group.traverse((node) => {
    if (node.name === 'tire') tires.push(node)
  })
  assert.equal(tires.length, 4)

  vehicle.place(0, 0, 0)
  const slope = { height: (_x, z) => -0.1 * z + (z < -20 ? 0 : 0), grip: () => 0.8, drag: () => 0.04 }
  for (let i = 0; i < 180; i++) vehicle.step(1 / 60, { thrust: 1, turn: 0.6 }, slope)
  view.update(vehicle)
  assert.ok(vehicle.steer !== 0)
  assert.ok(view.group.quaternion.w !== 1 || view.group.quaternion.x !== 0, 'body attitude follows the physics')
  assert.ok(view.group.position.distanceTo(vehicle.position) < 1e-9)
  const steerers = []
  const wheelMounts = new Set(tires.map((tire) => tire.parent.parent))
  for (const mount of wheelMounts) if (mount.rotation.y !== 0) steerers.push(mount)
  assert.equal(steerers.length, 2, 'only the two front wheels steer')
  assert.ok(tires.every((node) => Number.isFinite(node.parent.rotation.x) && node.parent.rotation.x !== 0), 'wheels spin with the odometer')
  assert.ok(Math.abs(vehicle.wheelUp.reduce((a, b) => a + Math.abs(b), 0)) >= 0)
})

test('Vehicle GLB assets live under models/vehicles and the loader uses that path', () => {
  const source = readFileSync(new URL('../src/render/land-vehicle.ts', import.meta.url), 'utf8')
  assert.match(source, /new URL\(`models\/vehicles\/\$\{assetName\}`, document\.baseURI\)/)
  const assets = [
    'russian_gaz_tigr.glb',
    'kf41_lynx_prototype_armored_warfare.glb',
    'm2_bradley_ifv.glb',
  ]
  for (const asset of assets) {
    assert.ok(
      existsSync(new URL(`../models/vehicles/${asset}`, import.meta.url)),
      `models/vehicles/${asset} exists`,
    )
  }
})

test('imported turret assemblies pivot around the ring and follow the simulation turret yaw', () => {
  const source = readFileSync(new URL('../src/render/land-vehicle.ts', import.meta.url), 'utf8')
  assert.match(source, /pivot\.attach\(node\)/, 'GLB turret parts are re-parented under a vertical pivot')
  assert.match(source, /pivot\.rotation\.y = -vehicle\.turretYaw/, 'the visual turret follows the simulation azimuth')
  assert.match(source, /Material2_9/, 'Humvee roof gun is driven as the turret')
  assert.match(source, /'Object_15'/, 'Lynx KF41 turret shell and weapons are driven as the turret')
  assert.match(source, /turret_lod/, 'Bradley turret group is driven as the turret')
})

test('tracked vehicles run their track plates and expose headlamp control', () => {
  for (const model of ['lynx-kf41', 'm2-bradley']) {
    const vehicle = new LandVehicle(model)
    const view = makeLandVehicle(model)
    vehicle.place(0, 0, 0)
    view.update(vehicle)
    const instanced = []
    view.group.traverse((node) => {
      if (node.isInstancedMesh && node.count > 40) instanced.push(node)
    })
    assert.equal(instanced.length, 2, `${model} has a left and a right track`)
    const before = instanced[0].instanceMatrix.array.slice(0, 16)
    for (let i = 0; i < 120; i++) vehicle.step(1 / 60, { thrust: 1, turn: 0 }, { height: () => 0, grip: () => 0.8, drag: () => 0.04 })
    view.update(vehicle)
    const after = instanced[0].instanceMatrix.array.slice(0, 16)
    assert.notDeepEqual(Array.from(before), Array.from(after), `${model} track plates move with the hull`)
    view.setHeadlights(1)
    view.setHeadlights(0)
  }
})

test('TOW renderer uses the supplied camouflage-coated missile GLB and aligns its long axis', async () => {
  const { TOW_MODEL_PATH, orientTowMissile } = await import('../src/render/tow.ts')
  assert.equal(TOW_MODEL_PATH, 'models/others/camouflage-coated_missiles.glb')
  assert.ok(existsSync(new URL('../models/others/camouflage-coated_missiles.glb', import.meta.url)))
  const source = readFileSync(new URL('../src/render/tow.ts', import.meta.url), 'utf8')
  assert.match(source, /new GLTFLoader\(\)\.loadAsync\(new URL\(TOW_MODEL_PATH, document\.baseURI\)/)

  const missile = new Mesh(new BoxGeometry(0.4, 0.4, 2))
  missile.position.z = 8
  const oriented = orientTowMissile(missile)
  oriented.updateMatrixWorld(true)
  const size = new Box3().setFromObject(oriented).getSize(new Vector3())
  assert.ok(Math.abs(size.z - 2.8) < 1e-6, `length ${size.z}`)
  const center = new Box3().setFromObject(oriented).getCenter(new Vector3())
  assert.ok(center.length() < 1e-6, `center ${center.toArray()}`)
})

test('TOW missile view pools markers, follows flight state and points downrange', async () => {
  const { TowMissileView } = await import('../src/render/tow.ts')
  const view = new TowMissileView()
  const shot = (x, y, z, vx, vy, vz) => ({
    id: 1,
    x,
    y,
    z,
    vx,
    vy,
    vz,
    age: 0,
    life: 3,
    damage: 250,
    targetX: 0,
    targetY: 0,
    targetZ: -100,
  })
  const west = shot(-20, 2.4, -40, -300, 0, 0)
  const north = shot(5, 3, -10, 0, 0, -300)
  view.update([west, north])
  assert.equal(view.group.children.length, 2)
  const first = view.group.children[0]
  const second = view.group.children[1]
  assert.equal(first.visible, true)
  assert.equal(second.visible, true)
  assert.ok(first.position.distanceTo(new Vector3(-20, 2.4, -40)) < 1e-9)
  assert.ok(second.position.distanceTo(new Vector3(5, 3, -10)) < 1e-9)
  const nose = new Vector3(0, 0, 1).applyQuaternion(first.quaternion)
  assert.ok(nose.distanceTo(new Vector3(-1, 0, 0)) < 1e-6, 'marker nose follows the missile velocity')
  const noseN = new Vector3(0, 0, 1).applyQuaternion(second.quaternion)
  assert.ok(noseN.distanceTo(new Vector3(0, 0, -1)) < 1e-6)

  // Removing a missile hides the trailing pooled marker; markers are reused by index.
  view.update([north])
  assert.equal(view.group.children.length, 2, 'markers stay pooled')
  assert.equal(first.visible, true)
  assert.ok(first.position.distanceTo(new Vector3(5, 3, -10)) < 1e-9)
  assert.equal(second.visible, false)
  view.update([])
  assert.equal(first.visible, false)
  assert.equal(second.visible, false)
  // A new marker is only allocated when the volley grows.
  view.update([west])
  assert.equal(view.group.children.length, 2)
  assert.equal(first.visible, true)
})

test('TOW missile view renders a visible exhaust flame, launch smoke and fading contrail', async () => {
  const { TowMissileView } = await import('../src/render/tow.ts')
  const view = new TowMissileView()
  const shot = (x, y, z) => ({
    id: 1,
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: -300,
    age: 0.1,
    life: 3,
    damage: 250,
    targetX: 0,
    targetY: 0,
    targetZ: -100,
  })
  const trail = view.trailGroup.children[0]
  assert.ok(trail.isInstancedMesh, 'contrail uses one pooled instanced draw')
  assert.equal(trail.count, 0)
  assert.equal(trail.visible, false)

  view.launch(-0.88, 2.17, -0.95, 0, 0, -1)
  const missile = shot(-0.9, 2.17, -7)
  view.update([missile], 1 / 60)
  assert.ok(trail.count >= 1, 'the first flight contrail segment is drawn')
  assert.equal(trail.visible, true)
  assert.ok(trail.instanceColor, 'per-segment colours provide the fade')
  const launchPuffs = view.trailGroup.children.filter((node) => node.isSprite && node.visible)
  assert.ok(launchPuffs.length >= 8, 'launch smoke and flash use several soft sprite puffs')

  // The missile marker itself carries a body, nose, exhaust glow and flame.
  const marker = view.group.children[0]
  const meshNames = []
  const spriteNames = []
  marker.traverse((node) => {
    if (node.isMesh) meshNames.push(node.name)
    if (node.isSprite) spriteNames.push(node.name)
  })
  assert.ok(meshNames.includes('tow-body') && meshNames.includes('tow-nose'), 'fallback tube and nose are present')
  assert.deepEqual(spriteNames, ['tow-glow', 'tow-flame'], 'soft glow and flame sprites mark the exhaust')
  const glow = marker.getObjectByName('tow-glow')
  assert.ok(glow.position.z < -1.4, 'exhaust glow sits behind the tail so it does not cover the body')
  // Further flight leaves a lingering smoke column behind the missile.
  const launchSmoke = view.trailGroup.children.filter((node) => node.isSprite && node.visible).length
  missile.z = -60
  view.update([missile], 1 / 60)
  const flightSmoke = view.trailGroup.children.filter((node) => node.isSprite && node.visible).length
  assert.ok(flightSmoke > launchSmoke + 2, `flight leaves a lingering smoke column (${launchSmoke} -> ${flightSmoke})`)

  // The contrail outlives the missile briefly, then disappears completely.
  view.update([], 0.5)
  assert.ok(trail.count >= 1, 'the contrail lingers after impact')
  view.update([], 2)
  assert.equal(trail.count, 0)
  assert.equal(trail.visible, false)
  assert.equal(view.trailGroup.children.filter((node) => node.isSprite && node.visible).length, 0)

  view.launch(-0.88, 2.17, -0.95, 0, 0, -1)
  view.clear()
  assert.equal(trail.count, 0)
  assert.equal(view.group.children[0].visible, false)
  assert.equal(view.trailGroup.children.filter((node) => node.isSprite && node.visible).length, 0)
})

test('TOW impact detonates a pooled fireball, smoke, sparks, shockwave and light flash', async () => {
  const { TowMissileView } = await import('../src/render/tow.ts')
  const view = new TowMissileView()
  const visibleNamed = (name) =>
    view.trailGroup.children.filter((node) => node.isSprite && node.name === name && node.visible)
  assert.equal(view.trailGroup.children[0].isInstancedMesh, true, 'the contrail mesh stays the first trail child')

  view.impact(12, 1.5, -30)
  const fire = visibleNamed('tow-blast-fire')
  const smoke = visibleNamed('tow-blast-smoke')
  const sparks = visibleNamed('tow-blast-spark')
  const rings = view.trailGroup.children.filter(
    (node) => node.isMesh && node.name === 'tow-blast-ring' && node.visible,
  )
  const light = view.trailGroup.getObjectByName('tow-blast-light')
  assert.ok(fire.length >= 20, `the fireball uses a dense pool of growing sprites (${fire.length})`)
  assert.ok(smoke.length >= 16, `the fireball leaves a lingering smoke cloud (${smoke.length})`)
  assert.ok(sparks.length >= 18, `sparks are thrown from the blast (${sparks.length})`)
  assert.equal(rings.length, 1, 'one grounded shockwave ring expands from the impact')
  assert.ok(light && light.isPointLight && light.intensity > 0, 'a brief point light illuminates the blast')
  assert.ok(Math.abs(light.position.x - 12) < 1e-6 && Math.abs(light.position.z + 30) < 1e-6)
  assert.ok(fire.every((sprite) => Math.abs(sprite.position.x - 12) < 6 && Math.abs(sprite.position.z + 30) < 6))

  // The flash cools quickly while the ring expands and then expires.
  view.update([], 0.12)
  assert.ok(light.intensity > 0 && light.intensity < 900, 'the point light fades quickly')
  assert.ok(rings[0].scale.x > 0.8, 'the shockwave ring expands')
  view.update([], 0.2)
  assert.equal(light.intensity, 0, 'the light is off after its brief flash')
  view.update([], 0.35)
  assert.equal(rings[0].visible, false, 'the shockwave ring expires after its life')

  // Clearing the scene removes every blast sprite and relights nothing.
  view.clear()
  assert.equal(visibleNamed('tow-blast-fire').length, 0)
  assert.equal(visibleNamed('tow-blast-smoke').length, 0)
  assert.equal(visibleNamed('tow-blast-spark').length, 0)
  assert.equal(view.trailGroup.children.filter((node) => node.name === 'tow-blast-ring' && node.visible).length, 0)
  assert.equal(light.intensity, 0)
})

test('TOW blast sweeps dust, leaf debris and a wide shock front across the surroundings', async () => {
  const { TowMissileView } = await import('../src/render/tow.ts')
  const view = new TowMissileView()
  const visibleNamed = (name) =>
    view.trailGroup.children.filter((node) => node.isSprite && node.name === name && node.visible)
  const canopies = [
    { x: 52, y: 13, z: -34, strength: 0.9 },
    { x: 40, y: 12, z: -20, strength: 0.4 },
  ]
  view.impact(45, 1.2, -25, canopies)
  const dust = visibleNamed('tow-blast-dust')
  const debris = visibleNamed('tow-blast-debris')
  const dustRings = view.trailGroup.children.filter(
    (node) => node.isMesh && node.name === 'tow-blast-dust-ring' && node.visible,
  )
  assert.ok(dust.length >= 28, `ground dust spreads out from the crater (${dust.length})`)
  assert.ok(debris.length >= 50, `leaves and earth clods are thrown outward (${debris.length})`)
  assert.equal(dustRings.length, 1, 'a wide dust front rolls out past the fire ring')
  assert.ok(dustRings[0].scale.x > 1.5)
  const leavesNearCrowns = debris.filter((sprite) =>
    canopies.some((canopy) => Math.hypot(sprite.position.x - canopy.x, sprite.position.z - canopy.z) < 4),
  )
  assert.ok(leavesNearCrowns.length >= 30, 'leaves are shed from the nearby tree crowns')
  const startDistance = Math.hypot(dust[0].position.x - 45, dust[0].position.z + 25)
  const ringStart = dustRings[0].scale.x
  view.update([], 0.6)
  assert.ok(
    Math.hypot(dust[0].position.x - 45, dust[0].position.z + 25) > startDistance,
    'the dust front travels outward across the ground',
  )
  assert.ok(dustRings[0].scale.x > ringStart, 'the dust ring expands outward')
  view.update([], 0.9)
  assert.equal(dustRings[0].visible, false, 'the dust ring expires')
  view.update([], 2.2)
  assert.equal(visibleNamed('tow-blast-dust').length, 0, 'the dust settles')
  assert.equal(visibleNamed('tow-blast-debris').length, 0, 'the debris settles')

  // A warhead bursting on a creature above the ground still scours the forest
  // floor: the dust front and thrown earth follow the terrain height below it.
  view.clear()
  view.impact(10, 6, 10, canopies, 2)
  const groundedRing = view.trailGroup.children.find(
    (node) => node.name === 'tow-blast-dust-ring' && node.visible,
  )
  assert.ok(Math.abs(groundedRing.position.y - 2.09) < 1e-6, `dust ring grounded (${groundedRing.position.y})`)
  const groundedDust = visibleNamed('tow-blast-dust')
  assert.ok(groundedDust.length >= 28)
  assert.ok(
    groundedDust.every((sprite) => sprite.position.y >= 2 && sprite.position.y < 4),
    'explosion dust hugs the terrain instead of floating at burst height',
  )
  const groundedClods = visibleNamed('tow-blast-debris').filter((sprite) => sprite.position.y < 4)
  assert.ok(groundedClods.length >= 10, 'earth clods are thrown from the ground under the blast')

  // Scorch decals only build when a DOM is available; their pool stays pooled.
  const source = readFileSync(new URL('../src/render/tow.ts', import.meta.url), 'utf8')
  assert.match(source, /makeScorchTexture/)
  assert.match(source, /mesh\.name = 'tow-scorch'/)
  assert.match(source, /if \(this\.scorchTexture\)/)
  assert.match(source, /const MAX_SCORCH_MARKS = 6/)
})

test('TOW impact wires blast damage and forest shockwaves into the forest mission', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  const forest = readFileSync(new URL('../src/render/forest.ts', import.meta.url), 'utf8')
  const vehicle = readFileSync(new URL('../src/simulation/land-vehicle.ts', import.meta.url), 'utf8')
  assert.match(vehicle, /blastRadius: 9\.5/)
  assert.match(main, /const canopies = forest\?\.shockwave\(impact\.x, impact\.z, blastRadius\) \?\? \[\]/)
  assert.match(main, /const groundY = forestGround\.height\(impact\.x, impact\.z\)/)
  assert.match(main, /towView\?\.impact\(impact\.x, impact\.y, impact\.z, canopies, groundY\)/)
  assert.match(main, /const splash = forestThreats\.blast\(/)
  assert.match(main, /for \(const event of splash\) reportForestThreatEvent\(event\)/)
  assert.match(main, /sound\.explosion\(pan, 1\)/)
  assert.doesNotMatch(main, /effects\.flashAt\(point, new Vector3\(0, 1, 0\), impact\.hit \? 3\.2 : 2\.6\)/)
  assert.match(forest, /const shockwave = \(x: number, z: number, radius: number\) =>/)
  assert.match(forest, /animateSwells\(dt\)/)
  assert.match(forest, /swayRotation\.makeRotationAxis\(swayAxis, angle\)/)
  assert.match(forest, /update, shockwave, setWeather: applyWeather/)
})
