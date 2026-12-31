import { pickTarget, SEA_ARC, type AimEntity } from './rescue/autofire'
import {
  BufferGeometry,
  Mesh,
  PCFSoftShadowMap,
  Scene,
  Vector3,
  WebGLRenderer,
  type Group,
  type Material,
} from 'three'
import { StormAudio } from './atmosphere/audio.ts'
import { Lightning } from './atmosphere/lightning.ts'
import { rain } from './atmosphere/rain.ts'
import { makeSky } from './atmosphere/sky.ts'
import { Spray } from './atmosphere/spray.ts'
import { homeAltitude, steerHome } from './rescue/base.ts'
import { makeBase } from './rescue/base-view.ts'
import { Hud, type MissionSummary } from './rescue/hud.ts'
import { difficultySettings } from './rescue/difficulty.ts'
import { KNOTS, pace, Rescue } from './rescue/rescue.ts'
import { Sharks } from './rescue/sharks.ts'
import { makeSharks } from './rescue/shark-view.ts'
import { Pterosaurs } from './rescue/pterosaurs.ts'
import { makePterosaurs } from './rescue/pterosaur-view.ts'
import { Spinosauruses } from './rescue/spinosauruses.ts'
import { makeSpinosauruses } from './rescue/spinosaurus-view.ts'
import { Eels } from './rescue/eels.ts'
import { makeEels } from './rescue/eel-view.ts'
import { makeVictims } from './rescue/victims.ts'
import { makeBoat } from './boat/boat.ts'
import { makeHelicopter } from './helicopter/helicopter.ts'
import { Depth } from './depth/depth.ts'
import { Ocean } from './ocean/grid.ts'
import { Casings } from './render/casings.ts'
import { Lens } from './render/post.ts'
import { renderQuality, renderSize } from './render/quality.ts'
import { Tracers } from './render/tracers.ts'
import { TorpedoView } from './render/torpedoes.ts'
import { DamageSmoke } from './render/damage-smoke.ts'
import { MudSpray } from './render/mud-spray.ts'
import { ForestHud, type ForestHudAmmo, type ForestWeaponId } from './forest/hud.ts'
import { recordMissionStat } from './landing/stats.ts'
import { makeForest } from './render/forest.ts'
import { makeA10StrikeView } from './render/a10.ts'
import { makeForestThreatView } from './render/forest-threats.ts'
import { makeEnemyShellView, type EnemyShell } from './render/enemy-shells.ts'
import { makeLandVehicle } from './render/land-vehicle.ts'
import { TowMissileView } from './render/tow.ts'
import {
  LandVehicle,
  stepTowMissiles,
  type LandVehicleModel,
  type LandWorld,
  type TowMissile,
} from './simulation/land-vehicle.ts'
import { initialEnvironment } from './simulation/environment.ts'
import { ForestWeather } from './simulation/forest-weather.ts'
import {
  ForestThreats,
  type ForestArmorWeapon,
  type ForestThreat,
  type ForestThreatEvent,
  type ForestThreatKind,
  forestAirSupportCost,
  forestBounds,
  forestMissionSeconds,
  forestRepairCost,
  forestThreatModeSpecs,
  forestThreatSpecs,
  forestTowBlastRadius,
  isHighValueForestThreat,
} from './simulation/forest-threats.ts'
import { A10Strike, a10StrikeLeadSeconds } from './simulation/a10-strike.ts'
import { Torpedoes } from './simulation/torpedoes.ts'
import { groundHeight, surfaceDrag, surfaceGrip } from './simulation/terrain.ts'
import { crossesHighwayBarrier, highwayBarrierZ } from './simulation/highway-boundary.ts'
import { loadMaps, placeHelicopterLights, placeLights, worldUniforms } from './render/world.ts'
import { Chase } from './simulation/camera.ts'
import {
  Controls,
  initialBoat,
  initialCraft,
  initialAutoFire,
  initialEncounters,
  initialForestWeather,
  initialForestThreatMode,
  initialHeli,
  initialLandVehicle,
  initialWeather,
  initialDifficulty,
  notify,
} from './simulation/controls.ts'
import type { Craft, CraftKind } from './simulation/craft.ts'
import { Encounters } from './simulation/encounters.ts'
import {
  Gun,
  stepCasings,
  stepTracers,
  type GunCarrier,
  type SpentCasing,
  type Tracer,
  type TracerTarget,
} from './simulation/guns.ts'
import { Helicopter } from './simulation/helicopter.ts'
import { Vessel } from './simulation/vessel.ts'
import { Weather } from './simulation/weather.ts'
import { isArmedCraft, type BoatModelId, type HelicopterModelId } from './simulation/models.ts'

declare function loadingProgress(percent: number): void
const landingBackdrop = document.getElementById('landing-backdrop') as HTMLImageElement | null
const loadingImage = document.querySelector<HTMLImageElement>('#loading img')
if (landingBackdrop && loadingImage) landingBackdrop.src = loadingImage.src
const loading = document.getElementById('loading')!
const meter = document.getElementById('progress')!
meter.dataset.started = 'true'
meter.textContent = 'Menyiapkan scene'
loadingProgress(100)

function showError(error: unknown) {
  console.error(error)
  meter.hidden = true
  document.getElementById('failure')!.textContent =
    'Game tidak dapat dimulai. Pastikan WebGL 2 dan akselerasi perangkat keras aktif.'
  document.getElementById('retry')!.hidden = false
}

function reveal() {
  document.getElementById('settings')!.hidden = false
  loading.classList.add('ready')
  loading.setAttribute('aria-hidden', 'true')
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) loading.remove()
  else window.setTimeout(() => loading.remove(), 350)
}

async function launch() {
  const canvas = document.getElementById('game') as HTMLCanvasElement
  const renderer = new WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  })
  renderer.setClearColor(0x07101b, 1)
  renderer.domElement.style.display = 'block'
  const compact = matchMedia('(pointer:coarse)').matches
  const quality = renderQuality(compact)
  const hdr =
    renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float')
  const maps = loadMaps(renderer.capabilities.getMaxAnisotropy())
  const sound = new StormAudio()
  const world = worldUniforms(await maps)
  const ocean = new Ocean(renderer, world, hdr, compact)
  const depth = new Depth(world, hdr, compact)
  const options = new URLSearchParams(location.search)
  const environment = initialEnvironment(options)
  const forest = environment === 'forest' ? makeForest(0x51f0e57, compact, renderer) : null
  let landVehicle = environment === 'forest' ? new LandVehicle(initialLandVehicle(options)) : null
  let landView = landVehicle ? makeLandVehicle(landVehicle.model) : null
  // The ground the vehicle, bullets, casings and camera all share: relief, tyre
  // friction, rolling resistance and the same trunks and boulders that are drawn.
  const forestGround: LandWorld = {
    height: groundHeight,
    grip: surfaceGrip,
    drag: surfaceDrag,
    obstacles: forest?.obstacles,
  }
  const forestWeather = environment === 'forest' ? new ForestWeather(initialForestWeather(options)) : null
  const forestThreats =
    environment === 'forest'
      ? new ForestThreats(
          0x2f6e2b1d,
          difficultySettings[initialDifficulty(options)].predatorDamage,
          initialForestThreatMode(options),
        )
      : null
  const forestThreatView = environment === 'forest' ? makeForestThreatView() : null
  const enemyFire = environment === 'forest' ? makeEnemyShellView() : null
  // The finale air strike only exists in forest mode; the model preloads at
  // launch so the Warthog is ready when the last five seconds arrive.
  const a10Strike = forest ? new A10Strike() : null
  const a10View = forest ? makeA10StrikeView() : null
  const landingAmbient = { active: true, clock: 0 }
  if (forest) {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFSoftShadowMap
  }
  const prepareLandView = (view: ReturnType<typeof makeLandVehicle>) => {
    view.group.traverse((node) => {
      if (node instanceof Mesh) {
        node.castShadow = true
        node.receiveShadow = true
      }
    })
  }
  if (landView) prepareLandView(landView)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const flashes = !reduced && options.get('lightning') !== 'off'
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  const startBoat = initialBoat(options)
  const startHeli = initialHeli(options)
  const startWeather = initialWeather(options)
  const startCraft = initialCraft(options)
  let vessel = new Vessel(startBoat)
  let boat = makeBoat(world, startBoat)
  let heli = new Helicopter(startHeli)
  let copter = makeHelicopter(world, startHeli)
  copter.object.visible = false
  const rotorWash = { speed: 0 }
  const spray = new Spray(world, compact)
  const storm = new Lightning(world, flashes, seed ^ 0x243f6a88)
  const weather = new Weather(startWeather, seed ^ 0x6c8e9cf5)
  const events = new Encounters(ocean.sea.rogue, seed, initialEncounters(options))
  const camera = new Chase()
  camera.setCraft(
    forest ? 'land-vehicle' : startCraft,
    forest ? landVehicle!.model : startCraft === 'boat' ? startBoat : startHeli,
  )
  const audioRight = new Vector3()
  const audioOffset = new Vector3()
  function threatPan(x: number, z: number) {
    audioRight.set(1, 0, 0).applyQuaternion(camera.camera.quaternion)
    audioRight.y = 0
    audioRight.normalize()
    audioOffset.set(x - camera.camera.position.x, 0, z - camera.camera.position.z).normalize()
    return Math.max(-1, Math.min(1, audioOffset.dot(audioRight)))
  }
  const post = new Lens(renderer, world, hdr, quality.samples)
  const controls = new Controls(
    canvas,
    camera,
    sound,
    storm,
    events.enabled,
    startCraft,
    startWeather,
    startBoat,
    startHeli,
    initialAutoFire(options),
    initialDifficulty(options),
  )
  const effects = new Tracers()
  const torpedoes = new Torpedoes()
  const torpedoView = new TorpedoView()
  const damageSmoke = new DamageSmoke()
  const mudSpray = forest ? new MudSpray() : null
  const towView = forest ? new TowMissileView() : null
  const spentCasings = new Casings()
  const forestHud = forest
    ? new ForestHud({
        restart: () => restartForest(),
        pause: () => controls.togglePause(),
        camera: () => {
          const mode = controls.toggleCamera()
          notify(
            mode === 'pov'
              ? 'Kamera POV aktif · seret untuk melihat, R memusatkan'
              : 'Kamera belakang aktif',
            2200,
          )
          canvas.focus({ preventScroll: true })
          return mode
        },
        siren: (on) => {
          sound.setSiren(on)
          notify(on ? 'Sirene penyelamatan aktif' : 'Sirene dimatikan', 2200)
        },
        repair: () => {
          if (!landVehicle || !forestThreats || forestSummaryShown) return
          const cost = forestRepairCost(landVehicle.damage, fuel)
          if (cost <= 0) {
            notify('Integritas & bahan bakar sudah penuh', 2200)
            canvas.focus({ preventScroll: true })
            return
          }
          if (!forestThreats.spendPoints(cost)) {
            notify(
              `Poin belum cukup · ${forestThreats.points}/${cost} poin · hentikan ancaman`,
              3000,
            )
            canvas.focus({ preventScroll: true })
            return
          }
          landVehicle.damage = 0
          fuel = 1
          fuelLowNotified = false
          fuelEmptyNotified = false
          forestCriticalNotified = false
          notify(`Perbaikan selesai · -${cost} poin · integritas & bahan bakar 100%`, 2800)
          canvas.focus({ preventScroll: true })
        },
        selectWeapon: (weapon) => {
          selectForestWeapon(weapon)
          canvas.focus({ preventScroll: true })
        },
        airSupport: () => callForestAirSupport(),
      })
    : null
  const hud = forest
    ? null
    : new Hud({
        menu: () => returnToSeaMenu(),
        restart: () => restartGame(),
        pause: () => controls.togglePause(),
        camera: () => {
          const mode = controls.toggleCamera()
          canvas.focus({ preventScroll: true })
          return mode
        },
        siren: (on) => {
          sound.setSiren(on)
          notify(on ? 'Sirene penyelamatan aktif' : 'Sirene dimatikan', 2200)
        },
        repair: () => {
          vessel.damage = 0
          heli.damage = 0
          seaCriticalNotified = false
          fuel = 1
          fuelLowNotified = false
          fuelEmptyNotified = false
          hud!.say(
            'good',
            'Perbaikan selesai',
            'Lambung kendaraan dipulihkan dan bahan bakar diisi penuh (100%).',
            3600,
          )
          canvas.focus({ preventScroll: true })
        },
      })
  const scene = new Scene()
  if (forest) {
    scene.add(forest.group, ...(landView ? [landView.group] : []))
    if (forest.environment) scene.environment = forest.environment
    if (forestThreatView) scene.add(forestThreatView.group)
    if (enemyFire) scene.add(enemyFire.group)
    if (a10View) scene.add(a10View.group)
    if (mudSpray) scene.add(mudSpray.object)
    if (towView) scene.add(towView.group, towView.trailGroup)
    scene.add(effects.group, spentCasings.group, damageSmoke.group)
  } else {
    scene.add(
      makeSky(world),
      ocean.mesh,
      boat.group,
      copter.object,
      spray.group,
      storm.mesh,
      rain(world, compact),
      effects.group,
      torpedoView.group,
      damageSmoke.group,
      spentCasings.group,
    )
  }
  function applyWeather() {
    const w = weather.current
    if (forest) {
      scene.background = forest.background
      scene.fog = forest.fog
      if (forest.environment) scene.environment = forest.environment
      world.uClear.value = 1
      world.uRain.value = 0
      world.uStorm.value = 0
      world.uExposure.value = forestWeather?.current.exposure ?? 1.08
      storm.setActivity(0, 0)
      return
    }
    ocean.sea.setWeather(w)
    world.uClear.value = w.clear
    world.uRain.value = w.rain
    world.uExposure.value = w.exposure
    storm.setActivity(w.lightningRate, w.lightningPower)
  }
  applyWeather()
  function resize() {
    const w = Math.max(1, innerWidth)
    const h = Math.max(1, innerHeight)
    const size = renderSize(w, h, devicePixelRatio, quality)
    post.resize(size.width, size.height)
    camera.resize(w / h)
  }
  window.addEventListener('resize', resize)
  resize()
  let landingRenderSize = false
  const landingBackdrop = document.getElementById('landing-backdrop')
  if (landingBackdrop) landingBackdrop.style.opacity = '0'
  const forceCanvasSize = () => {
    const scale = Math.max(1, Math.min(1.5, devicePixelRatio || 1))
    const width = Math.max(1, Math.round(innerWidth * scale))
    const height = Math.max(1, Math.round(innerHeight * scale))
    if (canvas.width !== width || canvas.height !== height) post.resize(width, height)
    camera.resize(innerWidth / Math.max(1, innerHeight))
    landingRenderSize = true
  }
  forceCanvasSize()
  // Leave the landing showcase clean: threat models should depth-test normally
  // and stay visible again once the mission scene takes over.
  function restoreOceanThreatLayers() {
    if (forest) return
    for (const view of [pterosaurView, spinosaurusView]) {
      if (!view) continue
      view.group.visible = true
      view.group.renderOrder = 0
      view.group.traverse((node) => {
        if (!(node instanceof Mesh)) return
        const materials = Array.isArray(node.material) ? node.material : [node.material]
        for (const material of materials) material.depthTest = true
      })
    }
  }
  window.addEventListener('landing-ambient', (event) => {
    landingAmbient.active = (event as CustomEvent<boolean>).detail
    landingAmbient.clock = 0
    if (landingAmbient.active) {
      if (landingBackdrop) landingBackdrop.style.opacity = '0'
      forceCanvasSize()
    } else {
      landingRenderSize = false
      resize()
      restoreOceanThreatLayers()
    }
  })
  window.addEventListener('resize', () => {
    if (landingAmbient.active) forceCanvasSize()
  })
  const startTime = 2.3
  let time = startTime
  let last = 0
  // Enter the scene already under way. Integrate the actual hull and spray
  // through the preceding trough so there is no burst of particles at startup.
  vessel.position.set(-57, 0, -9.12)
  if (landVehicle) landVehicle.position.set(0, 0, 0)
  if (forest) {
    // The forest camera starts fresh at the vehicle instead of inheriting the
    // sea pre-roll's camera tracking and lift.
    camera.restart()
  } else {
    events.update(0, vessel.position)
    for (let i = 6; i > 0; i--) ocean.sea.update(startTime - 0.6 - i * 0.18, 0.18)
    for (let i = 11; i >= 0; i--) {
      const t = startTime - i * 0.05
      ocean.sea.update(t, 0.05)
      vessel.step(0.05, ocean.sea, controls.helm)
      camera.update(vessel, ocean.sea, 0.05)
      spray.update(vessel, ocean.sea, camera.camera.position, t, 0.05)
    }
  }
  // Hand the player over between boat and helicopter at the same spot on the sea.
  let craft: CraftKind = 'boat'
  let active: Craft = vessel
  const tracers: Tracer[] = []
  const casings: SpentCasing[] = []
  let gun: Gun | null = null
  let fireHeld = false
  const autoMuzzle = new Vector3()
  const autoAim = new Vector3()
  let forestGun: Gun | null = null
  let forestGunHeld = false
  let forestGunReloading = false
  let forestSecondaryGun: Gun | null = null
  let forestSecondaryReloading = false
  let forestSelectedWeapon: ForestWeaponId = 'primary'
  let forestTowHeld = false
  let forestTowReloading = false
  const forestTowMissiles: TowMissile[] = []
  const forestWeaponOrder: ForestWeaponId[] = ['primary', 'secondary', 'tow', 'all']

  function forestWeaponAvailable(weapon: ForestWeaponId) {
    if (!landVehicle) return false
    if (weapon === 'primary') return Boolean(landVehicle.gun)
    if (weapon === 'secondary') return Boolean(landVehicle.secondaryGun)
    if (weapon === 'tow') return Boolean(landVehicle.tow)
    // Combined fire only makes sense on a vehicle with at least two weapons.
    const count =
      (landVehicle.gun ? 1 : 0) +
      (landVehicle.secondaryGun ? 1 : 0) +
      (landVehicle.tow ? 1 : 0)
    return count >= 2
  }

  function announceAirSupportReady(pointsBefore: number) {
    if (!forestThreats || forestSummaryShown || a10Strike?.plan) return
    if (pointsBefore < forestAirSupportCost && forestThreats.points >= forestAirSupportCost) {
      notify('Poin cukup · Bantuan Udara siap dipanggil!', 3200)
    }
  }

  function announceForestThreatDown(kind: ForestThreatKind | undefined) {
    if (kind === 'giant') notify('Raksasa rimba berhasil dihentikan', 2400)
    else if (kind === 'monster') notify('Monster rimba berhasil dihentikan', 2200)
    else if (kind === 'reaper') notify('Malaikat maut berhasil dihentikan', 2200)
    else if (kind === 'rhamph') notify('Rhamphorhynchus ditembak jatuh', 2200)
    else if (kind === 't90') notify('Tank T-90M3 hancur', 2400)
    else if (kind === 'merkava') notify('Merkava Mark IV hancur', 2400)
  }

  // Explain vehicle armour the first time a weapon fails to bite on a tank.
  function showArmorHint() {
    if (armorHintShown) return
    armorHintShown = true
    if (landVehicle?.tow) {
      notify(
        'Baja tank memantulkan senapan mesin · pakai TOW (2 rudal untuk T-90M3, 3 untuk Merkava) atau meriam 25 mm beruntun',
        4200,
      )
    } else if (landVehicle?.gun?.roundClass === 'autocannon') {
      notify('Baja tank memantulkan senapan mesin · pakai meriam 30 mm dengan tembakan beruntun panjang', 3800)
    } else {
      notify(
        'Baja tank memantulkan senapan mesin · kendaraan ini tidak punya senjata anti-tank, hindari atau panggil Bantuan Udara',
        4000,
      )
    }
  }

  function reportForestThreatEvent(event: ForestThreatEvent, x = event.x, y = event.y, z = event.z) {
    if (!forestThreatView) return
    const killed = event.type === 'killed'
    const deflected = event.type === 'deflected'
    const pointsBefore = forestThreats ? forestThreats.points - (event.points ?? 0) : 0
    forestThreatView.impact(x, y, z, killed)
    const spec = event.kind ? forestThreatSpecs[event.kind] : null
    const size = spec ? Math.min(1, spec.height / 5.6) : 0.3
    const pan = threatPan(x, z)
    const vehicleThreat = spec?.category === 'vehicle'
    const flyingThreat = spec?.hover !== undefined
    if (killed) {
      forestKills++
      if (vehicleThreat) sound.explosion(pan, 0.95)
      else if (flyingThreat) sound.pterosaur('dead', pan)
      else sound.beast('dead', pan, size)
      announceForestThreatDown(event.kind)
      announceAirSupportReady(pointsBefore)
    } else if (vehicleThreat) {
      // Ricochets are sharp and metallic; rounds that bite into armour thud.
      if (deflected) sound.ricochet(pan, 90)
      else sound.ricochet(pan, 45)
      if (deflected || event.weapon === 'autocannon') showArmorHint()
    } else if (flyingThreat) {
      sound.pterosaur('hit', pan)
    } else {
      sound.beast('hit', pan, size)
    }
  }

  function applyForestThreatHit(
    id: number,
    damage: number,
    x: number,
    y: number,
    z: number,
    weapon?: ForestArmorWeapon,
  ) {
    if (!forestThreats || !forestThreatView || forestSummaryShown) return null
    const event = forestThreats.hit(id, damage, weapon)
    if (!event) return null
    reportForestThreatEvent(event, x, y, z)
    return event
  }

  function launchForestTow(
    target: { id: number; x: number; y: number; z: number } | null,
    fallbackDir?: ArrayLike<number>,
  ) {
    if (!landVehicle || forestSummaryShown) return false
    const spec = landVehicle.tow
    const state = landVehicle.towLauncherState
    if (!spec || !state) return false
    if (state.missiles <= 0 || state.cooldownRemaining > 0 || state.reloadRemaining > 0) return false
    let tx = 0
    let ty = 0
    let tz = 0
    if (target) {
      tx = target.x
      ty = target.y
      tz = target.z
    } else {
      landVehicle.turretLocal(autoMuzzle, spec.muzzle[0], spec.muzzle[1], spec.muzzle[2])
      const dir = fallbackDir ?? landVehicle.turretDirection(new Vector3(), ...spec.direction).toArray()
      // Without a lock, fly level down the bore instead of steering 900 m
      // toward a point far below the terrain.
      tx = autoMuzzle.x + dir[0] * spec.range
      ty = autoMuzzle.y
      tz = autoMuzzle.z + dir[2] * spec.range
    }
    const missile = landVehicle.fireTow(forestGunMount, target?.id ?? 0, tx, ty, tz)
    if (!missile) return false
    forestTowMissiles.push(missile)
    const flashPos = new Vector3(missile.x, missile.y, missile.z)
    const flashDir = new Vector3(missile.vx, missile.vy, missile.vz).normalize()
    towView?.launch(flashPos.x, flashPos.y, flashPos.z, flashDir.x, flashDir.y, flashDir.z)
    effects.flashAt(flashPos, flashDir, spec.flash)
    sound.fire(0.95, 1, 0.45)
    if (state.reloadRemaining > 0 && !forestTowReloading) {
      forestTowReloading = true
      notify(`Rudal TOW habis · memuat ulang ${spec.reload} dtk`, 2600)
    }
    return true
  }

  function nearestTowTarget(
    dir: ArrayLike<number>,
    range: number,
    targets: readonly TracerTarget[],
  ) {
    if (!landVehicle) return null
    const muzzle = landVehicle.tow?.muzzle
    if (!muzzle) return null
    const origin = landVehicle.turretLocal(autoMuzzle, muzzle[0], muzzle[1], muzzle[2])
    let best: { id: number; x: number; y: number; z: number; score: number } | null = null
    for (const target of targets) {
      const dx = target.x - origin.x
      const dy = target.y - origin.y
      const dz = target.z - origin.z
      const dist = Math.hypot(dx, dy, dz)
      if (dist > range || dist < 0.001) continue
      const cos = (dx * dir[0] + dy * dir[1] + dz * dir[2]) / dist
      if (cos < 0.55) continue
      const score = dist * (2 - cos)
      if (!best || score < best.score) {
        best = { id: target.id, x: target.x, y: target.y, z: target.z, score }
      }
    }
    return best
  }

  function selectForestWeapon(request: ForestWeaponId | 'cycle') {
    if (!landVehicle?.turret) return
    let weapon = request
    if (weapon === 'cycle') {
      const available = forestWeaponOrder.filter(forestWeaponAvailable)
      if (!available.length) return
      const current = available.indexOf(forestSelectedWeapon)
      weapon = available[(current + 1 + available.length) % available.length]
    }
    if (!forestWeaponAvailable(weapon)) {
      notify('Senjata tidak tersedia pada kendaraan ini', 1600)
      return
    }
    forestSelectedWeapon = weapon
    const label =
      weapon === 'primary'
        ? 'M242 25 mm'
        : weapon === 'secondary'
          ? 'M240C 7,62 mm'
          : weapon === 'tow'
            ? 'BGM-71 TOW'
            : 'Semua senjata'
    notify(`Senjata: ${label}`, 1400)
  }

  window.addEventListener('storm-forest-weapon', (event) => {
    if (!forest) return
    selectForestWeapon((event as CustomEvent<ForestWeaponId | 'cycle'>).detail)
  })
  // The land vehicle's turret swings the muzzle, ejection port and bore with its
  // simulation azimuth; the gun only supplies its weapon spec.
  const forestGunMount: GunCarrier = {
    get attitude() {
      return landVehicle!.attitude
    },
    get velocity() {
      return landVehicle!.velocity
    },
    local(out, x, y, z) {
      return landVehicle!.turretLocal(out, x, y, z)
    },
  }
  // A turret only fires an automatic burst once its bore has caught up with the
  // lead solution, so rear and flank targets are not hit by off-axis rounds.
  const TURRET_ALIGNMENT = 0.035
  let forestTime = 0
  let forestKills = 0
  let forestSummaryShown = false
  let forestCriticalNotified = false
  let forestModeSynced = false
  let finaleStrikeHandled = false
  let strikeHoldNotified = false
  const incomingShells: EnemyShell[] = []

  function hurtForestVehicle(amount: number) {
    if (!landVehicle || forestSummaryShown) return
    landVehicle.hit(amount)
    if (!forestCriticalNotified && landVehicle.damage >= 0.75) {
      forestCriticalNotified = true
      notify('Integritas kritis · menjauh atau tekan Perbaikan (pakai poin)', 2800)
    }
  }

  function fireEnemyShell(event: ForestThreatEvent) {
    if (!landVehicle || !event.kind) return
    const spec = forestThreatSpecs[event.kind]
    const aimX = event.targetX ?? landVehicle.position.x
    const aimZ = event.targetZ ?? landVehicle.position.z
    const fromY = event.y + spec.height * 0.7
    const aimY = groundHeight(aimX, aimZ) + 1.1
    incomingShells.push({
      fromX: event.x,
      fromY,
      fromZ: event.z,
      aimX,
      aimY,
      aimZ,
      age: 0,
      travel: Math.max(0.18, event.travel ?? 0.4),
      damage: event.damage ?? 0,
      blastRadius: event.blastRadius ?? spec.blastRadius ?? 4,
      heavy: event.kind === 'merkava',
    })
    const dir = new Vector3(aimX - event.x, aimY - fromY, aimZ - event.z).normalize()
    effects.flashAt(new Vector3(event.x, fromY, event.z), dir, event.kind === 'merkava' ? 2.8 : 2.3)
    sound.fire(0.92, 1, 0.3)
  }

  function stepEnemyShells(dt: number) {
    if (!landVehicle || incomingShells.length === 0) return
    for (let i = incomingShells.length - 1; i >= 0; i--) {
      const shell = incomingShells[i]
      shell.age += dt
      if (shell.age < shell.travel) continue
      incomingShells.splice(i, 1)
      enemyFire?.impact(shell.aimX, shell.aimY, shell.aimZ, shell.heavy)
      forestThreatView?.impact(shell.aimX, shell.aimY, shell.aimZ, true)
      sound.explosion(threatPan(shell.aimX, shell.aimZ), shell.heavy ? 0.95 : 0.8)
      if (forestSummaryShown) continue
      const missedBy = Math.hypot(
        landVehicle.position.x - shell.aimX,
        landVehicle.position.z - shell.aimZ,
      )
      // The shell lands where the vehicle was when the gun fired, so driving
      // clear of the blast radius dodges the damage entirely.
      if (missedBy <= shell.blastRadius) hurtForestVehicle(shell.damage)
    }
  }

  function strikeTargets() {
    return (forestThreats?.list ?? []).map((threat) => ({
      id: threat.id,
      kind: threat.kind,
      x: threat.x,
      y: threat.y,
      z: threat.z,
      radius: forestThreatSpecs[threat.kind].radius,
      height: forestThreatSpecs[threat.kind].height,
      vx: threat.vx,
      vz: threat.vz,
    }))
  }
  function callForestAirSupport() {
    if (!landVehicle || !forestThreats || !a10Strike || forestSummaryShown) return
    if (a10Strike.plan) {
      notify('Bantuan udara sedang beroperasi', 2400)
      return
    }
    if (forestTime >= forestMissionSeconds - a10StrikeLeadSeconds * 2) {
      notify('A-10 otomatis segera tiba · poin tidak dipakai', 3000)
      return
    }
    if (!forestThreats.spendPoints(forestAirSupportCost)) {
      notify(
        `Poin belum cukup · ${forestThreats.points}/${forestAirSupportCost} poin · hentikan ancaman`,
        3000,
      )
      return
    }
    a10Strike.start(strikeTargets(), landVehicle.position, landVehicle.heading)
    notify('A-10 Warthog dipanggil! Mengebom ancaman tersisa', 4200)
    sound.a10('arrive', 0)
    canvas.focus({ preventScroll: true })
  }
  function resetGuns() {
    // Tracers and casings live in world space. Keep them in flight while the
    // player swaps craft or changes model; only the weapon cadence is reset.
    const spec = active.spec
    gun = isArmedCraft(spec) && spec.gun ? new Gun(spec.gun) : null
    hud?.setArmed(Boolean(gun))
    if (!gun) {
      // Unarmed rescue craft carry no anti-submarine torpedoes or ammunition.
      torpedoes.shots.length = 0
      torpedoes.cooldown = 0
      torpedoView.update(torpedoes.shots)
    }
    fireHeld = false
  }
  function resetForestGun() {
    forestGun = landVehicle?.gun ? new Gun(landVehicle.gun) : null
    forestSecondaryGun = landVehicle?.secondaryGun ? new Gun(landVehicle.secondaryGun) : null
    forestGunHeld = false
    forestGunReloading = false
    forestSecondaryReloading = false
    forestTowHeld = false
    forestTowReloading = false
    forestSelectedWeapon = 'primary'
    forestTowMissiles.length = 0
    if (landVehicle?.towLauncherState && landVehicle.tow) {
      landVehicle.towLauncherState.missiles = landVehicle.tow.magazine
      landVehicle.towLauncherState.cooldownRemaining = 0
      landVehicle.towLauncherState.reloadRemaining = 0
    }
    towView?.clear()
  }

  function forestSecondaryAmmoState(): ForestHudAmmo | undefined {
    return forestSecondaryGun
      ? {
          rounds: forestSecondaryGun.rounds,
          magazine: forestSecondaryGun.magazine,
          reloading: forestSecondaryGun.reloadRemaining,
        }
      : undefined
  }

  function forestMissileAmmoState(): ForestHudAmmo | undefined {
    if (!landVehicle?.towLauncherState || !landVehicle.tow) return undefined
    const state = landVehicle.towLauncherState
    return {
      rounds: state.missiles,
      magazine: landVehicle.tow.magazine,
      reloading: state.reloadRemaining,
    }
  }

  function forestWeaponFlags() {
    return {
      weapons: Boolean(landVehicle?.secondaryGun || landVehicle?.tow),
      selectedWeapon: forestSelectedWeapon,
    }
  }
  function swap(next: CraftKind) {
    if (next === craft) return
    if (next === 'helicopter') {
      heli.deploy(vessel.position.x, vessel.position.z, vessel.heading, vessel.speed, ocean.sea)
      active = heli
    } else {
      vessel.relocate(heli.position.x, heli.position.z, heli.heading, heli.speed, ocean.sea)
      vessel.step(0.001, ocean.sea, { thrust: 0, turn: 0 })
      active = vessel
    }
    craft = next
    boat.group.visible = next === 'boat' && !camera.isPov
    copter.object.visible = next === 'helicopter'
    copter.hull.visible = !camera.isPov
    world.uCraft.value = next === 'boat' ? 1 : 0
    camera.setCraft(next, next === 'boat' ? vessel.model : heli.model)
    spray.resetSurface()
    resetGuns()
  }
  if (!forest) {
    swap(controls.craft)
    resetGuns()
  } else if (landVehicle) resetForestGun()

  function disposeGroup(root: Group) {
    root.userData.disposed = true
    const geometries = new Set<BufferGeometry>()
    const materials = new Set<Material>()
    root.traverse((node) => {
      if (!(node instanceof Mesh)) return
      geometries.add(node.geometry)
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        materials.add(material)
      }
    })
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) material.dispose()
  }

  function replaceVessel(next: BoatModelId) {
    if (next === vessel.model) return
    const old = vessel
    const nextVessel = new Vessel(next)
    nextVessel.relocate(old.position.x, old.position.z, old.heading, old.speed, ocean.sea)
    nextVessel.damage = old.damage
    nextVessel.step(0.001, ocean.sea, { thrust: 0, turn: 0 })
    const wasActive = active === old
    const wasVisible = boat.group.visible
    scene.remove(boat.group)
    boat.dispose?.()
    disposeGroup(boat.group)
    const nextBoat = makeBoat(world, next)
    scene.add(nextBoat.group)
    nextBoat.group.visible = wasVisible && craft === 'boat' && !camera.isPov
    boat = nextBoat
    vessel = nextVessel
    if (craft === 'boat') camera.setCraft('boat', vessel.model)
    if (wasActive) {
      active = nextVessel
      resetGuns()
    }
    spray.resetSurface()
  }

  function replaceHeli(next: HelicopterModelId) {
    if (next === heli.model) return
    const old = heli
    const wasActive = active === old
    const wasVisible = copter.object.visible
    const nextHeli = new Helicopter(next)
    if (old.position.lengthSq() > 0.01 || old.altitude !== 0) {
      const altitude = Math.min(
        Math.max(1, nextHeli.spec.ceiling - 1),
        Math.max(nextHeli.spec.clearance, old.altitude || old.position.y - ocean.sea.height(old.position.x, old.position.z)),
      )
      nextHeli.deploy(old.position.x, old.position.z, old.heading, old.speed, ocean.sea, altitude)
      nextHeli.hoist = Math.min(old.hoist, nextHeli.spec.hoistReach)
      nextHeli.hoistGoal = old.hoistGoal
      nextHeli.basketInWater = old.basketInWater
      nextHeli.rotor = old.rotor
      nextHeli.rotorAngle = old.rotorAngle
      nextHeli.tailAngle = old.tailAngle
    }
    nextHeli.damage = old.damage
    scene.remove(copter.object)
    copter.dispose?.()
    disposeGroup(copter.object)
    const nextCopter = makeHelicopter(world, next)
    scene.add(nextCopter.object)
    nextCopter.object.visible = wasVisible && craft === 'helicopter'
    nextCopter.hull.visible = !camera.isPov
    copter = nextCopter
    heli = nextHeli
    if (craft === 'helicopter') camera.setCraft('helicopter', heli.model)
    if (wasActive) {
      active = nextHeli
      resetGuns()
    }
    spray.resetSurface()
  }

  function replaceLandVehicle(next: LandVehicleModel) {
    if (!landVehicle || !landView || next === landVehicle.model) return
    const old = landVehicle
    scene.remove(landView.group)
    disposeGroup(landView.group)
    const replacement = new LandVehicle(next)
    replacement.position.copy(old.position)
    replacement.heading = old.heading
    replacement.speed = old.speed
    replacement.throttle = old.throttle
    replacement.damage = old.damage
    replacement.attitude.copy(old.attitude)
    replacement.velocity.copy(old.velocity)
    landVehicle = replacement
    camera.setCraft('land-vehicle', landVehicle.model)
    const nextView = makeLandVehicle(next)
    landView = nextView
    nextView.setHeadlights((1.6 - (forestWeather?.current.sun ?? 2.3)) / 1.3)
    prepareLandView(nextView)
    nextView.group.visible = !camera.isPov
    scene.add(nextView.group)
    void nextView.modelReady.then(() => {
      if (landView === nextView && !nextView.group.userData.disposed) prepareLandView(nextView)
    })
    mudSpray?.clear()
    resetForestGun()
  }

  // The rescue base stays at the origin where the player starts.
  const base = { x: vessel.position.x, z: vessel.position.z }
  const baseView = forest ? null : makeBase(world, base)
  if (baseView) scene.add(baseView.group)

  let run = 0
  let rescue!: Rescue
  let victimView!: ReturnType<typeof makeVictims>
  let sharks!: Sharks
  let sharkView!: ReturnType<typeof makeSharks>
  let pterosaurs!: Pterosaurs
  let pterosaurView!: ReturnType<typeof makePterosaurs>
  let spinosauruses!: Spinosauruses
  let spinosaurusView!: ReturnType<typeof makeSpinosauruses>
  let eels!: Eels
  let eelView!: ReturnType<typeof makeEels>
  let missionTime = 0
  let kills = 0
  let fuel = 1
  let fuelLowNotified = false
  let fuelEmptyNotified = false
  let summaryShown = false
  let seaCriticalNotified = false
  // After the mission the craft flies itself home. Touching the controls hands
  // them back to the player for a few seconds before the autopilot resumes.
  let manualHold = 0
  let winchRaised = false
  let basketWet = false
  let blockedHint = -99
  let boundaryNotice = 0
  let armorHintShown = false
  let tankRamNotice = -99

  function missionSeed(salt: number) {
    return (seed ^ salt ^ Math.imul(run + 1, 0x9e3779b9)) >>> 0
  }

  function startMission() {
    const difficulty = controls.difficulty
    if (forest) return
    rescue = new Rescue(missionSeed(0x51ed270b), base.x, base.z, craft, difficulty)
    victimView = makeVictims(world, rescue)
    sharks = new Sharks(missionSeed(0x2f6e2b1d), rescue.victims, difficulty)
    sharkView = makeSharks(world, sharks)
    pterosaurs = new Pterosaurs(missionSeed(0x6a09e667), rescue.victims, 3, difficulty)
    pterosaurView = makePterosaurs(world, pterosaurs)
    spinosauruses = new Spinosauruses(missionSeed(0xbb67ae85), rescue.victims, 2, difficulty)
    spinosaurusView = makeSpinosauruses(world, spinosauruses)
    eels = new Eels(missionSeed(0x3c6ef372), 1, controls.creatureStyle, controls.difficulty)
    eelView = makeEels(world, eels)
    scene.add(
      victimView.group,
      sharkView.group,
      pterosaurView.group,
      spinosaurusView.group,
      eelView.group,
    )
  }

  function clearMissionViews() {
    for (const view of [victimView, sharkView, pterosaurView, spinosaurusView, eelView]) {
      scene.remove(view.group)
      disposeGroup(view.group)
    }
  }

  /** Reset the sea mission while keeping the player's selected craft and settings. */
  function resetSeaMission() {
    controls.clearInput()
    run++
    clearMissionViews()
    startMission()
    missionTime = 0
    kills = 0
    fuel = 1
    fuelLowNotified = false
    fuelEmptyNotified = false
    sound.setSiren(false)
    summaryShown = false
    manualHold = 0
    winchRaised = false
    basketWet = false
    blockedHint = -99
    fireHeld = false
    vessel.relocate(base.x, base.z, 0, 0, ocean.sea)
    vessel.damage = 0
    vessel.step(0.001, ocean.sea, { thrust: 0, turn: 0 })
    heli.deploy(base.x, base.z, 0, 0, ocean.sea, homeAltitude.hover)
    heli.damage = 0
    seaCriticalNotified = false
    active = craft === 'boat' ? vessel : heli
    camera.restart()
    spray.resetSurface()
    tracers.splice(0, tracers.length)
    casings.splice(0, casings.length)
    torpedoes.shots.length = 0
    torpedoes.cooldown = 0
    torpedoView.update(torpedoes.shots)
    resetGuns()
    hud!.reset()
  }

  /** Leave the finished mission and return to the main menu with a fresh mission ready. */
  function returnToSeaMenu() {
    hud!.closeSummary(false)
    resetSeaMission()
    controls.requireStart()
    notify('Misi siap · tekan Mulai untuk memulai', 3000)
  }

  /** Replay immediately from the summary dialog without a stop at the main menu. */
  function restartGame() {
    hud!.closeSummary(false)
    resetSeaMission()
    controls.startPreparedMission()
    notify('Misi baru dimulai · semoga berhasil', 2400)
  }

  function restartForest() {
    if (!landVehicle || !landView || !forestThreats || !forestThreatView) return
    forestHud?.reset()
    controls.clearInput()
    scene.remove(landView.group)
    disposeGroup(landView.group)
    const model = controls.landVehicle
    const replacement = new LandVehicle(model)
    replacement.place(0, 0, 0)
    landVehicle = replacement
    camera.setCraft('land-vehicle', landVehicle.model)
    const nextView = makeLandVehicle(model)
    landView = nextView
    nextView.setHeadlights((1.6 - (forestWeather?.current.sun ?? 2.3)) / 1.3)
    prepareLandView(nextView)
    nextView.group.visible = !camera.isPov
    scene.add(nextView.group)
    void nextView.modelReady.then(() => {
      if (landView === nextView && !nextView.group.userData.disposed) prepareLandView(nextView)
    })
    forestThreats.reset(difficultySettings[controls.difficulty].predatorDamage, controls.forestThreatMode)
    forestThreatView.clear()
    incomingShells.length = 0
    enemyFire?.clear()
    forestModeSynced = false
    finaleStrikeHandled = false
    strikeHoldNotified = false
    a10Strike?.reset()
    a10View?.clear()
    forestTime = 0
    forestKills = 0
    fuel = 1
    fuelLowNotified = false
    fuelEmptyNotified = false
    sound.setSiren(false)
    forestSummaryShown = false
    forestCriticalNotified = false
    blockedHint = -99
    boundaryNotice = 0
    armorHintShown = false
    tankRamNotice = -99
    tracers.splice(0, tracers.length)
    casings.splice(0, casings.length)
    effects.update(tracers, 0)
    spentCasings.update(casings)
    mudSpray?.clear()
    resetForestGun()
    camera.restart()
    forestHud?.update({
      remaining: forestMissionSeconds,
      totalSeconds: forestMissionSeconds,
      vehicle: replacement.spec.name,
      integrity: 0,
      fuel,
      speed: 0,
      maxSpeed: replacement.spec.maxSpeed,
      x: replacement.position.x,
      z: replacement.position.z,
      heading: replacement.heading,
      paused: controls.paused,
      threatPoints: [],
      threats: 0,
      kills: 0,
      points: 0,
      airSupportCost: forestAirSupportCost,
      airSupportActive: false,
      ammo: forestGun
        ? { rounds: forestGun.rounds, magazine: forestGun.magazine, reloading: forestGun.reloadRemaining }
        : undefined,
      secondaryAmmo: forestSecondaryAmmoState(),
      missileAmmo: forestMissileAmmoState(),
      ...forestWeaponFlags(),
    })
    controls.requireStart()
    notify('Eksplorasi hutan siap · tekan Mulai untuk memulai', 3000)
  }

  if (!forest) {
    startMission()
    scene.add(pterosaurView.group, spinosaurusView.group)
  } else if (forestThreats && forestThreatView) {
    // Decorative landing wildlife uses the real tiger model/animation, not mission waves.
    forestThreats.seedAmbient('tiger', -22, 48, 0.55)
  }
  controls.requireStart()

  const targetList: TracerTarget[] = []
  const threatList: AimEntity[] = []
  const minimapThreats: { x: number; z: number }[] = []
  function gatherTargets() {
    targetList.length = 0
    targetList.push(...sharks.targets, ...pterosaurs.targets, ...spinosauruses.targets, ...eels.targets)
    return targetList
  }
  function gatherThreats() {
    threatList.length = 0
    threatList.push(
      ...sharks.sharks,
      ...pterosaurs.pterosaurs,
      ...spinosauruses.spinosauruses,
      ...eels.eels,
    )
    return threatList
  }
  function gatherMinimapThreats() {
    minimapThreats.length = 0
    for (const s of sharks.sharks) {
      if (s.state !== 'dead' && s.state !== 'gone') minimapThreats.push(s)
    }
    for (const p of pterosaurs.pterosaurs) {
      if (p.state !== 'falling' && p.state !== 'gone') minimapThreats.push(p)
    }
    for (const sp of spinosauruses.spinosauruses) {
      if (sp.state !== 'dead' && sp.state !== 'gone') minimapThreats.push(sp)
    }
    for (const e of eels.eels) {
      if (e.state !== 'dead' && e.state !== 'gone') minimapThreats.push(e)
    }
    return minimapThreats
  }

  function showSeaSummary(stats: MissionSummary) {
    if (!hud) return
    recordMissionStat({
      mode: 'sea',
      outcome: !stats.destroyed && stats.saved > 0 ? 'success' : 'failed',
      durationSec: stats.seconds,
      saved: stats.saved,
      kills: stats.kills,
      vehicle: active.spec.name,
    })
    window.dispatchEvent(new Event('landing-stats-updated'))
    hud.showSummary(stats)
  }

  function tick(ms: number) {
    const first = last === 0
    const delta = first ? 1 / 60 : Math.max(0, Math.min(0.067, (ms - last) * 0.001))
    last = ms
    if (first || controls.needsDraw) {
      const ambient = controls.landingActive
      const dt = controls.paused && !ambient ? 0 : delta
      if (controls.landingActive && !forest && pterosaurs && pterosaurView) {
        if (!landingRenderSize) forceCanvasSize()
        landingAmbient.clock += dt
        time = landingAmbient.clock
        world.uTime.value = time
        ocean.sea.update(time, dt)
        pterosaurs.pterosaurs.forEach((pterosaur, index) => {
          const phase = time * 0.42 + index * 2.1
          const radius = 88 + index * 17
          pterosaur.x = Math.cos(phase) * radius
          pterosaur.z = Math.sin(phase) * radius - 115
          pterosaur.y = 34 + Math.sin(phase * 1.7) * 5
          pterosaur.heading = Math.atan2(-Math.sin(phase), Math.cos(phase))
          pterosaur.vx = -Math.sin(phase) * radius * 0.42
          pterosaur.vz = Math.cos(phase) * radius * 0.42
          pterosaur.vy = Math.cos(phase * 1.7) * 3.5
          pterosaur.state = 'roam'
        })
        pterosaurView.update(time, dt)
        pterosaurView.group.visible = true
        pterosaurView.group.renderOrder = 3
        pterosaurView.group.traverse((node) => {
          if (node instanceof Mesh) {
            const materials = Array.isArray(node.material) ? node.material : [node.material]
            for (const material of materials) material.depthTest = false
          }
        })
        const landingSpino = spinosauruses.spinosauruses[0]
        if (landingSpino) {
          const phase = time * 0.14 + 1.1
          landingSpino.x = Math.cos(phase) * 42
          landingSpino.z = Math.sin(phase) * 28 + 4
          landingSpino.heading = Math.atan2(-Math.sin(phase) * 28, Math.cos(phase) * 42)
          landingSpino.speed = 5
          landingSpino.state = 'swim'
          landingSpino.heave = ocean.sea.height(landingSpino.x, landingSpino.z)
        }
        spinosaurusView.update(ocean.sea, time, dt)
        spinosaurusView.group.visible = true
        spinosaurusView.group.renderOrder = 3
        spinosaurusView.group.traverse((node) => {
          if (node instanceof Mesh) {
            const materials = Array.isArray(node.material) ? node.material : [node.material]
            for (const material of materials) material.depthTest = false
          }
        })
        camera.camera.position.set(0, 27, 112)
        camera.camera.lookAt(0, 5, -25)
        camera.camera.updateProjectionMatrix()
        camera.camera.updateMatrixWorld(true)
        camera.camera.matrixWorldInverse.copy(camera.camera.matrixWorld).invert()
        post.render(scene, camera.camera, dt)
        requestAnimationFrame(tick)
        return
      }
      if (landVehicle && landView) {
        if (ambient) {
          if (!landingRenderSize) forceCanvasSize()
          landingAmbient.clock += dt
          time = landingAmbient.clock
          world.uTime.value = time
          landVehicle.position.set(0, 0, 0)
          landVehicle.heading = 0
          landVehicle.speed = 0
          if (forestWeather) {
            forest?.setWeather(forestWeather.current)
            world.uExposure.value = forestWeather.current.exposure
          }
          if (forestThreats && forestThreatView) {
            const tiger = forestThreats.list.find((threat) => threat.kind === 'tiger')
            if (tiger) {
              const walkPhase = time * 0.32
              tiger.x = -22 + Math.sin(walkPhase) * 18
              tiger.z = 48 - Math.cos(walkPhase) * 5
              tiger.y = groundHeight(tiger.x, tiger.z)
              tiger.heading = Math.cos(walkPhase) >= 0 ? 0.55 : 0.55 + Math.PI
              tiger.phase = time * 1.25
              tiger.speed = 6.5
            }
            forestThreatView.update(forestThreats.list, time, dt, false)
          }
          landView.group.visible = true
          landView.update(landVehicle, null)
          camera.camera.position.set(78, 42, 96)
          camera.camera.lookAt(4, 5, 35)
          post.setSunShaft(forest ? 0.12 : 0, forest?.sunDir, camera.camera)
          post.render(scene, camera.camera, dt)
          requestAnimationFrame(tick)
          return
        }
        if (dt > 0 && controls.landVehicle !== landVehicle.model) replaceLandVehicle(controls.landVehicle)
        if (forestWeather) {
          if (controls.forestWeather !== forestWeather.mode) {
            forestWeather.setMode(controls.forestWeather, dt === 0)
          }
          if (dt > 0) forestWeather.update(dt)
          forest?.setWeather(forestWeather.current)
          world.uExposure.value = forestWeather.current.exposure
          // Dim, foggy and snowy weather switch the headlamps on to cut through it.
          landView.setHeadlights((1.6 - forestWeather.current.sun) / 1.3)
        }
        forestHud?.update({
          remaining: Math.max(0, forestMissionSeconds - forestTime),
          totalSeconds: forestMissionSeconds,
          vehicle: landVehicle.spec.name,
          integrity: landVehicle.damage,
          fuel,
          speed: landVehicle.speed,
          maxSpeed: landVehicle.spec.maxSpeed,
          x: landVehicle.position.x,
          z: landVehicle.position.z,
          heading: landVehicle.heading,
          paused: controls.paused,
          threatPoints: forestThreats?.list ?? [],
          threats: forestThreats?.count ?? 0,
          kills: forestKills,
          points: forestThreats?.points ?? 0,
          airSupportCost: forestAirSupportCost,
          airSupportActive: Boolean(a10Strike?.plan),
          ammo: forestGun
            ? { rounds: forestGun.rounds, magazine: forestGun.magazine, reloading: forestGun.reloadRemaining }
            : undefined,
          secondaryAmmo: forestSecondaryAmmoState(),
          missileAmmo: forestMissileAmmoState(),
          ...forestWeaponFlags(),
        })
        if (dt > 0 && !ambient) {
          time += dt
          world.uTime.value = time
          const forestLoad = 0.08 + 0.92 * Math.abs(landVehicle.throttle)
          fuel = Math.max(0, fuel - 0.0018 * forestLoad * dt)
          if (fuel <= 0.25 && !fuelLowNotified) {
            fuelLowNotified = true
            notify('Bahan bakar menipis · tekan Perbaikan untuk isi ulang (pakai poin)', 3400)
          }
          if (fuel === 0 && !fuelEmptyNotified) {
            fuelEmptyNotified = true
            notify('Bahan bakar habis · daya dorong dibatasi, isi ulang lewat Perbaikan (pakai poin)', 4000)
          }
          let forestInput = controls.sample()
          if (fuel === 0) forestInput = { ...forestInput, thrust: forestInput.thrust * 0.35 }
          const startX = landVehicle.position.x
          const startZ = landVehicle.position.z
          landVehicle.step(dt, forestInput, forestGround)
          let limited = false
          if (Math.abs(landVehicle.position.x) > forestBounds.x) {
            landVehicle.position.x = Math.sign(landVehicle.position.x) * forestBounds.x
            limited = true
          }
          if (Math.abs(landVehicle.position.z) > forestBounds.z) {
            landVehicle.position.z = Math.sign(landVehicle.position.z) * forestBounds.z
            limited = true
          }
          // Sweep the whole movement segment so a fast vehicle cannot tunnel through
          // the collapsed bridge between frames.
          if (crossesHighwayBarrier(startX, startZ, landVehicle.position.x, landVehicle.position.z)) {
            const sign = Math.sign(landVehicle.position.z - startZ) || Math.sign(landVehicle.position.z)
            landVehicle.position.z = sign * (highwayBarrierZ - 0.5)
            landVehicle.speed = 0
            landVehicle.velocity.set(0, 0, 0)
            limited = true
          }
          if (limited) {
            landVehicle.speed *= 0.5
            if (time > boundaryNotice) {
              boundaryNotice = time + 4
              notify('Batas area hutan · kembali ke jalan')
            }
          }
          if (forestThreats && forestThreatView && !forestSummaryShown) {
            forestTime += dt
            if (
              a10Strike &&
              !finaleStrikeHandled &&
              forestTime >= forestMissionSeconds - a10StrikeLeadSeconds
            ) {
              finaleStrikeHandled = true
              // A manual strike still in progress already covers the finale.
              if (!a10Strike.plan) {
                a10Strike.start(strikeTargets(), landVehicle.position, landVehicle.heading)
                notify('Bantuan datang! A-10 Warthog mengebom dan menembaki ancaman tersisa', 4200)
                sound.a10('arrive', 0)
              }
            }
            if (a10Strike?.plan) {
              a10Strike.syncTargets(strikeTargets())
              for (const event of a10Strike.update(dt)) {
                if (event.type !== 'strike') continue
                const pan = threatPan(event.x, event.z)
                if (event.method === 'bomb') sound.explosion(pan, event.threat ? 1 : 0.7)
                else sound.a10('cannon', pan)
                if (event.method === 'bomb') {
                  // Blast resolves with the bomb armour profile; a direct hit
                  // at the blast centre still kills both T-90M3 and Merkava IV.
                  const splash = forestThreats.blast(
                    event.x,
                    event.z,
                    event.blastRadius,
                    event.damage,
                    0,
                    'bomb',
                  )
                  for (const splashEvent of splash) reportForestThreatEvent(splashEvent)
                } else if (event.threat && event.id > 0) {
                  applyForestThreatHit(
                    event.id,
                    event.damage,
                    event.x,
                    event.y + event.height * 0.55,
                    event.z,
                    'autocannon',
                  )
                }
              }
            }
            // The first mission frame clears decorative landing wildlife and applies
            // the threat roster chosen before launch.
            if (!forestModeSynced && dt > 0) {
              forestModeSynced = true
              forestThreats.reset(
                difficultySettings[controls.difficulty].predatorDamage,
                controls.forestThreatMode,
              )
            }
            // No fresh waves arrive while the Warthog clears the forest.
            const events = forestThreats.update(dt, landVehicle.position, !a10Strike?.plan)
            for (const event of events) {
              if (event.type === 'wave') {
                notify(
                  `Gelombang ${event.wave} · ${event.count} ${forestThreatModeSpecs[forestThreats.mode].waveNotice}`,
                  2600,
                )
              } else if (event.type === 'attack') {
                if (event.ranged) {
                  fireEnemyShell(event)
                } else {
                  const spec = event.kind ? forestThreatSpecs[event.kind] : null
                  const size = spec ? Math.min(1, spec.height / 5.6) : 0.3
                  if (spec?.hover !== undefined) sound.pterosaur('attack', threatPan(event.x, event.z))
                  else sound.beast('attack', threatPan(event.x, event.z), size)
                  hurtForestVehicle(event.damage ?? 0)
                }
              }
            }
            // Land any tank shells that have reached their aim point this frame.
            stepEnemyShells(dt)
            // If the Warthog's multi-pass strike is still running when the
            // 05:00 countdown ends, wait for it to finish clearing threats.
            const strikeStillActive = Boolean(a10Strike?.plan)
            if (
              forestTime >= forestMissionSeconds &&
              strikeStillActive &&
              !strikeHoldNotified &&
              !forestSummaryShown
            ) {
              strikeHoldNotified = true
              notify('A-10 masih membersihkan ancaman tersisa', 2600)
            }
            const missionComplete =
              forestTime >= forestMissionSeconds && !strikeStillActive
            if (landVehicle.damage >= 1 || missionComplete) {
              forestSummaryShown = true
              const survived = landVehicle.damage < 1 && forestTime >= forestMissionSeconds
              const seconds = Math.min(forestMissionSeconds, forestTime)
              controls.setSuspended(true)
              recordMissionStat({
                mode: 'forest',
                outcome: survived ? 'success' : 'failed',
                durationSec: seconds,
                saved: 0,
                kills: forestKills,
                vehicle: landVehicle.spec.name,
              })
              window.dispatchEvent(new Event('landing-stats-updated'))
              forestHud?.showSummary({
                survived,
                seconds,
                vehicle: landVehicle.spec.name,
                integrity: landVehicle.damage,
                kills: forestKills,
              })
            }
          }
          const targets = (forestThreats?.targets() ?? []).map((target) => {
            const threat = forestThreats?.list.find((item) => item.id === target.id)
            return threat ? { ...target, vx: threat.vx, vz: threat.vz } : target
          })
          if (forestThreats && !forestSummaryShown) {
            const hitRadius = landVehicle.spec.radius
            for (const threat of [...forestThreats.list]) {
              const spec = forestThreatSpecs[threat.kind]
              // A flyer cruising overhead only collides with the vehicle during its dive.
              if (spec.hover !== undefined && threat.state !== 'attack') continue
              const dx = threat.x - landVehicle.position.x
              const dz = threat.z - landVehicle.position.z
              const distance = Math.hypot(dx, dz)
              const contactRange = hitRadius + spec.radius
              if (distance > contactRange) continue
              const impactSpeed = Math.hypot(landVehicle.velocity.x - threat.vx, landVehicle.velocity.z - threat.vz)
              const damage = Math.max(18, Math.min(180, impactSpeed * 7 + Math.max(0, landVehicle.spec.mass / 1000) * 10))
              const event = forestThreats.ram(threat.id, damage)
              if (!event) continue
              const killed = event.type === 'killed'
              forestThreatView?.impact(event.x, event.y, event.z, killed)
              if (killed) {
                const pointsBefore = forestThreats.points - (event.points ?? 0)
                forestKills++
                announceAirSupportReady(pointsBefore)
              }
              const pan = threatPan(event.x, event.z)
              if (killed) {
                if (spec.category === 'vehicle') sound.explosion(pan, 0.95)
                else if (spec.hover !== undefined) sound.pterosaur('dead', pan)
                else sound.beast('dead', pan, Math.min(1, spec.height / 5.6))
                announceForestThreatDown(threat.kind)
              } else if (spec.category === 'vehicle') {
                // Ramming a tank cannot pierce its armour; the player's own
                // vehicle takes the impact damage instead.
                sound.ricochet(pan, 90)
                const crush = Math.min(0.2, 0.04 + impactSpeed * 0.005)
                hurtForestVehicle(crush)
                if (forestTime > tankRamNotice) {
                  tankRamNotice = forestTime + 5
                  notify('Menabrak baja tank · kendaraan Anda rusak, tank tidak tergores', 2800)
                }
              } else if (spec.hover !== undefined) {
                sound.pterosaur('hit', pan)
              } else {
                sound.beast('hit', pan, Math.min(1, spec.height / 5.6))
              }
              const nx = distance > 0.001 ? dx / distance : 0
              const nz = distance > 0.001 ? dz / distance : 1
              threat.x += nx * (contactRange + 0.2)
              threat.z += nz * (contactRange + 0.2)
              landVehicle.speed *= 0.82
            }
          }
          const manualFire = controls.firing && !forestSummaryShown
          const selectedWeapon = forestSelectedWeapon
          const towSpec = landVehicle.tow
          const turretReady = Boolean(landVehicle.turret && forestThreats && !forestSummaryShown)
          const allWeapons = selectedWeapon === 'all'
          const canManualPrimary = manualFire && (selectedWeapon === 'primary' || allWeapons)
          const canManualSecondary = manualFire && (selectedWeapon === 'secondary' || allWeapons)
          const canManualTow = manualFire && (selectedWeapon === 'tow' || allWeapons)
          let primaryFiring = false
          let secondaryFiring = false
          let primaryAim: ArrayLike<number> | undefined
          let secondaryAim: ArrayLike<number> | undefined
          let turretEngaged = false
          if (turretReady && landVehicle.turret) {
            if (controls.autoFire) {
              // Auto-fire controls only the weapon selected by the player.
              const autoTowOnly = selectedWeapon === 'tow'
              // TOW is expensive: when auto-firing it only ever locks high-value
              // threats, and TOW-only auto-fire ignores packs of weak animals.
              const autoThreats = autoTowOnly
                ? forestThreats!.list.filter((threat) => isHighValueForestThreat(threat.kind))
                : forestThreats!.list
              const autoTowTargets = targets.filter((target) => isHighValueForestThreat(target.kind))
              const activeSpec =
                selectedWeapon === 'primary' || allWeapons
                  ? forestGun?.spec ?? forestSecondaryGun?.spec ?? towSpec
                  : selectedWeapon === 'secondary'
                    ? forestSecondaryGun?.spec
                    : towSpec
              if (activeSpec) {
                landVehicle.turretLocal(
                  autoMuzzle,
                  activeSpec.muzzle[0],
                  activeSpec.muzzle[1],
                  activeSpec.muzzle[2],
                )
                const pick = pickTarget(
                  {
                    x: autoMuzzle.x,
                    y: autoMuzzle.y,
                    z: autoMuzzle.z,
                    heading: landVehicle.heading,
                    speed: activeSpec.speed,
                    range: activeSpec.range,
                    arc: landVehicle.turret.arc,
                  },
                  autoThreats,
                  targets,
                )
                if (pick.fire) {
                  // Full-circle traverse: the turret slews to flank or rear threats
                  // first and opens fire as soon as the bore is on the target.
                  // The ring aims at the target itself rather than at the shot
                  // direction from the muzzle, so a flyer hovering almost straight
                  // overhead still gets a stable firing solution.
                  turretEngaged = true
                  const error = landVehicle.traverseTurretToward(
                    pick.fire.targetX,
                    pick.fire.targetZ,
                    dt,
                  )
                  if (Math.abs(error) <= TURRET_ALIGNMENT) {
                    if (allWeapons) {
                      if (forestGun) {
                        primaryFiring = true
                        primaryAim = pick.fire.dir
                      }
                      if (forestSecondaryGun) {
                        secondaryFiring = true
                        secondaryAim = pick.fire.dir
                      }
                      if (towSpec) {
                        const lock = nearestTowTarget(pick.fire.dir, towSpec.range, autoTowTargets)
                        if (lock) launchForestTow(lock)
                      }
                    } else if (selectedWeapon === 'primary' && forestGun) {
                      primaryFiring = true
                      primaryAim = pick.fire.dir
                    } else if (selectedWeapon === 'secondary' && forestSecondaryGun) {
                      secondaryFiring = true
                      secondaryAim = pick.fire.dir
                    } else if (selectedWeapon === 'tow' && towSpec) {
                      const lock = nearestTowTarget(pick.fire.dir, towSpec.range, autoTowTargets)
                      if (lock) launchForestTow(lock)
                    }
                  }
                } else {
                  landVehicle.centerTurret(dt)
                  if (pick.blocked && time - blockedHint > 12) {
                    blockedHint = time
                    notify('Ancaman di luar jangkauan tembak · dekati sasaran')
                  }
                }
              } else {
                landVehicle.centerTurret(dt)
              }
            } else {
              landVehicle.centerTurret(dt)
            }
          }
          // Manual fire follows the barrel's current bearing instead of the hull;
          // while the turret is slewing to an auto target it holds fire.
          if (!turretEngaged && canManualPrimary && forestGun) {
            primaryFiring = true
            const bore = forestGun.spec.direction
            landVehicle.turretDirection(autoAim, bore[0], bore[1], bore[2])
            primaryAim = [autoAim.x, autoAim.y, autoAim.z]
          }
          if (!turretEngaged && canManualSecondary && forestSecondaryGun) {
            secondaryFiring = true
            const bore = forestSecondaryGun.spec.direction
            landVehicle.turretDirection(autoAim, bore[0], bore[1], bore[2])
            secondaryAim = [autoAim.x, autoAim.y, autoAim.z]
          }
          if (!turretEngaged && canManualTow && !forestTowHeld && towSpec) {
            const bore = towSpec.direction
            landVehicle.turretDirection(autoAim, bore[0], bore[1], bore[2])
            const dir = [autoAim.x, autoAim.y, autoAim.z]
            launchForestTow(nearestTowTarget(dir, towSpec.range, targets), dir)
          }
          forestTowHeld = canManualTow
          if (forestGun) {
            const fired = forestGun.update(dt, forestGunMount, primaryFiring, tracers, casings, primaryAim)
            if (fired > 0) {
              effects.flashAt(forestGun.muzzle, forestGun.shotDirection, forestGun.spec.flash)
              sound.fire(forestGun.spec.tone, fired, 60 / forestGun.spec.rpm)
            }
            if (forestGun.reloading) {
              if (!forestGunReloading) {
                forestGunReloading = true
                notify(`Amunisi habis · memuat ulang ${forestGun.reloadTime} dtk`, 2400)
              }
            } else if (forestGunReloading) {
              forestGunReloading = false
              if (!forestSummaryShown) notify(`Senjata siap · ${forestGun.magazine} butir`, 1600)
            }
          }
          if (forestSecondaryGun) {
            const fired = forestSecondaryGun.update(
              dt,
              forestGunMount,
              secondaryFiring,
              tracers,
              casings,
              secondaryAim,
            )
            if (fired > 0) {
              effects.flashAt(forestSecondaryGun.muzzle, forestSecondaryGun.shotDirection, forestSecondaryGun.spec.flash)
              sound.fire(forestSecondaryGun.spec.tone, fired, 60 / forestSecondaryGun.spec.rpm)
            }
            if (forestSecondaryGun.reloading) {
              if (!forestSecondaryReloading) {
                forestSecondaryReloading = true
                notify(`M240C habis · memuat ulang ${forestSecondaryGun.reloadTime} dtk`, 2200)
              }
            } else if (forestSecondaryReloading) {
              forestSecondaryReloading = false
              if (!forestSummaryShown) notify(`M240C siap · ${forestSecondaryGun.magazine} butir`, 1600)
            }
          }
          landVehicle.updateSecondaryWeapons(dt)
          if (landVehicle.towLauncherState) {
            if (forestTowReloading && landVehicle.towLauncherState.reloadRemaining === 0) {
              forestTowReloading = false
              if (!forestSummaryShown) notify(`Rudal TOW siap · ${landVehicle.tow?.magazine ?? 0} rudal`, 1800)
            }
          }
          const anyTriggerHeld = primaryFiring || secondaryFiring || canManualTow
          if (!forestGun && !forestSecondaryGun && !towSpec && manualFire && !forestGunHeld) {
            notify('Ford F-150 tidak bersenjata · pilih kendaraan tempur di Setelan')
          }
          forestGunHeld = anyTriggerHeld || manualFire
          if (!forestSummaryShown) {
            stepTowMissiles(
              forestTowMissiles,
              dt,
              targets,
              (x, z) => forestGround.height(x, z),
              (impact) => {
                const pan = threatPan(impact.x, impact.z)
                const blastRadius = towSpec?.blastRadius ?? forestTowBlastRadius
                // The warhead hits the forest, not just its lock: nearby crowns
                // jolt and shed leaves, the ground is scuffed and scorched, and
                // every threat caught in the blast takes distance-scaled damage.
                const canopies = forest?.shockwave(impact.x, impact.z, blastRadius) ?? []
                // The warhead may burst on a creature's body above the terrain;
                // ground decals and debris still belong on the forest floor.
                const groundY = forestGround.height(impact.x, impact.z)
                towView?.impact(impact.x, impact.y, impact.z, canopies, groundY)
                sound.explosion(pan, 1)
                if (!forestThreats || !forestThreatView || forestSummaryShown) return
                const directHit = impact.hit && impact.targetId > 0
                if (directHit) {
                  applyForestThreatHit(
                    impact.targetId,
                    impact.damage,
                    impact.x,
                    impact.y,
                    impact.z,
                    'tow',
                  )
                }
                const splash = forestThreats.blast(
                  impact.x,
                  impact.z,
                  blastRadius,
                  impact.damage,
                  directHit ? impact.targetId : 0,
                )
                for (const event of splash) reportForestThreatEvent(event)
              },
            )
          }
          towView?.update(forestTowMissiles, dt)
          stepCasings(casings, dt, forestGround)
          stepTracers(
            tracers,
            dt,
            forestGround,
            (x, _y, z, vx, _vy, vz, _width, ricochet) => {
              if (ricochet) sound.ricochet(threatPan(x, z), Math.hypot(vx, vz))
            },
            {
              list: targets,
              hit: (target, x, y, z, _vx, _vy, _vz, _width, damage, round) => {
                if (!forestThreats || !forestThreatView || forestSummaryShown) return
                const event = forestThreats.hit(target.id, damage, round)
                if (!event) return
                reportForestThreatEvent(event, x, y, z)
              },
            },
          )
        }
        forest?.update(time, dt, landVehicle.position)
        if (forestThreats && forestThreatView) {
          forestThreatView.update(forestThreats.list, time, dt, !ambient)
        }
        enemyFire?.update(incomingShells, dt)
        if (a10Strike && a10View) {
          a10View.update(a10Strike.plan, a10Strike.elapsed, dt)
        }
        if (ambient && !forest) {
          requestAnimationFrame(tick)
          return
        }
        const nearestThreat = forestThreats?.list.reduce<ForestThreat | null>((nearest, threat) => {
          if (!nearest) return threat
          const d = (threat.x - landVehicle!.position.x) ** 2 + (threat.z - landVehicle!.position.z) ** 2
          const best = (nearest.x - landVehicle!.position.x) ** 2 + (nearest.z - landVehicle!.position.z) ** 2
          return d < best ? threat : nearest
        }, null)
        landView.update(landVehicle, nearestThreat)
        mudSpray?.update(landVehicle, dt)
        damageSmoke.update(landVehicle, time, dt)
        effects.update(tracers, dt)
        spentCasings.update(casings)
        camera.update(landVehicle, forestGround, delta)
        // A first-person camera sits inside the model, so hide its own hull.
        landView.group.visible = !camera.isPov
        const shaftStrength = forestWeather
          ? Math.max(0, Math.min(1, (forestWeather.current.sun - 0.85) / 1.8)) *
            (1 - forestWeather.current.snow * 0.8) *
            0.44
          : 0
        post.setSunShaft(shaftStrength, forest?.sunDir, camera.camera)
        post.render(scene, camera.camera, dt)
        requestAnimationFrame(tick)
        return
      }
      const changed = controls.encounters !== events.enabled
      const switched = controls.craft !== craft
      const boatChanged = controls.boat !== vessel.model
      const heliChanged = controls.heli !== heli.model
      const weatherChanged = controls.weather !== weather.mode
      const modelChanged = boatChanged || heliChanged
      if (boatChanged) replaceVessel(controls.boat)
      if (heliChanged) replaceHeli(controls.heli)
      if (switched) swap(controls.craft)
      if (weatherChanged) weather.setMode(controls.weather)
      if (controls.takeWinch() && craft === 'helicopter') {
        notify(heli.toggleWinch() ? 'Derek diturunkan' : 'Derek dinaikkan')
      }
      if (first || dt > 0 || changed || switched || modelChanged || weatherChanged) {
        if (dt > 0) weather.update(dt)
        applyWeather()
        time += dt
        world.uTime.value = time
        const hadWave = ocean.sea.rogue.amplitude > 0
        if (changed) events.setEnabled(controls.encounters)
        events.update(time - startTime, active.position)
        if (changed && (hadWave || ocean.sea.rogue.amplitude > 0)) spray.resetSurface()
        if (first || dt > 0) {
          if (dt > 0) {
            missionTime += dt
            const load =
              craft === 'helicopter'
                ? 0.32 + 0.68 * Math.abs(heli.throttle)
                : 0.1 + 0.9 * Math.abs(vessel.throttle)
            fuel = Math.max(0, fuel - 0.0022 * load * dt)
            if (fuel <= 0.25 && !fuelLowNotified) {
              fuelLowNotified = true
              notify('Bahan bakar menipis · tekan Perbaikan untuk isi ulang', 3400)
            }
            if (fuel === 0 && !fuelEmptyNotified) {
              fuelEmptyNotified = true
              notify('Bahan bakar habis · daya dorong dibatasi, tekan Perbaikan', 4000)
            }
          }
          ocean.sea.update(time, dt)
          let helm = controls.sample()
          if (fuel === 0 && dt > 0) helm = { ...helm, thrust: helm.thrust * 0.3 }
          if (rescue.complete && !rescue.home) {
            const touched = Math.abs(helm.thrust) + Math.abs(helm.turn) + Math.abs(helm.climb ?? 0) > 0.05
            manualHold = touched ? 4 : Math.max(0, manualHold - dt)
            if (manualHold === 0) {
              helm = steerHome(
                {
                  kind: craft,
                  x: active.position.x,
                  z: active.position.z,
                  heading: active.heading,
                  speed: active.speed,
                  altitude: heli.altitude,
                },
                rescue.base,
              )
              if (craft === 'helicopter' && !winchRaised && heli.hoistGoal) {
                heli.toggleWinch()
                winchRaised = true
              }
            }
          }
          active.step(dt, ocean.sea, helm)
          const rescueEvents = rescue.update(dt, {
            kind: craft,
            x: active.position.x,
            z: active.position.z,
            heading: active.heading,
            speed: active.speed,
            basketInWater: heli.basketInWater,
          })
          // A rescued survivor is in the basket: haul the winch up without a key press.
          if (craft === 'helicopter' && heli.hoistGoal && rescueEvents.some((e) => e.type === 'saved')) {
            heli.toggleWinch()
            winchRaised = false
            notify('Korban dalam keranjang · derek naik otomatis')
            spray.rescueBurst(active.position.x, active.position.y - heli.hoist, active.position.z, time)
          }
          const sharkEvents = sharks.update(
            dt,
            { x: active.position.x, z: active.position.z },
            ocean.sea,
          )
          const pterosaurEvents = pterosaurs.update(
            dt,
            {
              kind: craft,
              x: active.position.x,
              y: active.position.y,
              z: active.position.z,
            },
            ocean.sea,
          )
          const spinosaurusEvents = spinosauruses.update(
            dt,
            { kind: craft, x: active.position.x, z: active.position.z },
            ocean.sea,
          )
          const eelEvents = eels.update(
            dt,
            { kind: craft, x: active.position.x, z: active.position.z },
            ocean.sea,
          )
          for (const event of sharkEvents) {
            if (event.type === 'bite') {
              rescueEvents.push(...rescue.lose(event.victim))
            } else if (event.type === 'threat') {
              hud!.events([event])
            } else if (event.type === 'lunge') {
              hud!.events([event])
              const shark = sharks.sharks[event.shark]
              if (shark) sound.shark('attack', threatPan(shark.x, shark.z))
            }
          }
          for (const event of pterosaurEvents) {
            if (event.type === 'attack' && event.target === 'victim' && event.victim !== undefined) {
              hud!.events([event])
              sound.pterosaur('hit', threatPan(event.x, event.z))
              spray.splash(event.x, ocean.sea.height(event.x, event.z), event.z, time, 0.44)
              rescueEvents.push(...rescue.lose(event.victim))
            } else if (event.type === 'attack') {
              hud!.events([event])
              sound.pterosaur('hit', threatPan(event.x, event.z))
              const damageScale = difficultySettings[controls.difficulty].predatorDamage
              if (event.target === 'helicopter') heli.hit(0.12 * damageScale)
              else {
                vessel.hit(0.08 * damageScale)
                vessel.slam += 0.08 * damageScale
              }
            } else if (event.type === 'strike') {
              hud!.events([event])
              const pterosaur = pterosaurs.pterosaurs[event.pterosaur]
              if (pterosaur) sound.pterosaur('attack', threatPan(pterosaur.x, pterosaur.z))
            } else if (event.type === 'threat') {
              hud!.events([event])
            }
          }
          for (const event of eelEvents) {
            if (event.type === 'attack') {
              hud!.events([event])
              const damageScale = difficultySettings[controls.difficulty].predatorDamage
              if (craft === 'helicopter') heli.hit(0.35 * damageScale)
              else {
                vessel.hit(0.18 * damageScale)
                vessel.slam += 0.12 * damageScale
                vessel.speed *= Math.pow(0.72, damageScale)
              }
              sound.spinosaurus('attack', threatPan(event.x, event.z))
              spray.splash(event.x, ocean.sea.height(event.x, event.z), event.z, time, 0.78)
            } else hud!.events([event])
          }
          for (const event of spinosaurusEvents) {
            if (event.type === 'attack' && event.target === 'victim' && event.victim !== undefined) {
              hud!.events([event])
              sound.spinosaurus('hit', threatPan(event.x, event.z))
              spray.splash(event.x, ocean.sea.height(event.x, event.z), event.z, time, 0.58)
              rescueEvents.push(...rescue.lose(event.victim))
            } else if (event.type === 'attack') {
              hud!.events([event])
              sound.spinosaurus('attack', threatPan(event.x, event.z))
              const damageScale = difficultySettings[controls.difficulty].predatorDamage
              if (craft === 'boat') {
                vessel.hit(0.24 * damageScale)
                vessel.speed *= Math.pow(0.55, damageScale)
              } else heli.hit(0.28 * damageScale)
            } else if (event.type === 'threat') {
              hud!.events([event])
              const spinosaurus = spinosauruses.spinosauruses[event.spinosaurus]
              if (spinosaurus)
                sound.spinosaurus('attack', threatPan(spinosaurus.x, spinosaurus.z))
            }
          }
          hud!.events(rescueEvents)
          const craftDamage = active.damage
          if (!summaryShown && craftDamage >= 0.75 && !seaCriticalNotified) {
            seaCriticalNotified = true
            notify('Integritas kritis · menjauh atau tekan Perbaikan untuk memulihkan kondisi', 3600)
          }
          if (!summaryShown && craftDamage >= 1) {
            summaryShown = true
            controls.setSuspended(true)
            showSeaSummary({
              saved: rescue.saved,
              lost: rescue.lost,
              seconds: missionTime,
              kills,
              destroyed: true,
            })
          } else if (!summaryShown && rescueEvents.some((e) => e.type === 'home')) {
            summaryShown = true
            controls.setSuspended(true)
            showSeaSummary({
              saved: rescue.saved,
              lost: rescue.lost,
              seconds: missionTime,
              kills,
            })
          }

          const allTargets = gatherTargets()
          const allThreats = gatherThreats()
          // Only armed craft carry anti-submarine torpedoes; rescue models
          // focusing on speed have no weapons or ammunition.
          if (gun && controls.autoFire && torpedoes.update(dt, {
            x: active.position.x, y: active.position.y, z: active.position.z,
            vx: active.velocity?.x ?? active.course.x,
            vy: active.velocity?.y ?? 0,
            vz: active.velocity?.z ?? active.course.z,
          }, allThreats, allTargets)) {
            notify('Torpedo anti-kapal selam diluncurkan')
          }
          if (gun) torpedoes.step(dt, allTargets, (kind, id, x, y, z, damage) => {
            spray.rescueBurst(x, y, z, time)
            if (kind === 'shark') {
              const event = sharks.hit(id, damage)
              if (event?.type === 'killed') {
                kills++
                sound.shark('dead', threatPan(x, z))
                hud!.events([event])
              } else if (event) sound.shark('hit', threatPan(x, z))
            } else if (kind === 'spinosaurus') {
              const event = spinosauruses.hit(id, damage)
              if (event?.type === 'killed') {
                kills++
                sound.spinosaurus('dead', threatPan(x, z))
                hud!.events([event])
              } else if (event) sound.spinosaurus('hit', threatPan(x, z))
            } else {
              const event = eels.hit(id, damage)
              if (event?.type === 'killed') {
                kills++
                sound.spinosaurus('dead', threatPan(x, z))
                hud!.events([event])
              } else if (event) sound.spinosaurus('hit', threatPan(x, z))
            }
          })
          torpedoView.update(torpedoes.shots)
          const manual = controls.firing
          let firing = manual
          let aim: ArrayLike<number> | undefined
          if (gun && controls.autoFire) {
            active.local(autoMuzzle, gun.spec.muzzle[0], gun.spec.muzzle[1], gun.spec.muzzle[2])
            const pick = pickTarget(
              {
                x: autoMuzzle.x,
                y: autoMuzzle.y,
                z: autoMuzzle.z,
                heading: active.heading,
                speed: gun.spec.speed,
                range: gun.spec.range,
                arc: SEA_ARC,
              },
              allThreats,
              allTargets,
            )
            if (pick.fire) {
              firing = true
              aim = pick.fire.dir
            } else if (pick.blocked && time - blockedHint > 12) {
              blockedHint = time
              notify('Ancaman di luar sudut tembak · putar haluan ke arah sasaran')
            }
          }
          hud!.setAutoFire(controls.autoFire)
          hud!.setAutoFiring(!!aim)
          if (gun) {
            const fired = gun.update(dt, active, firing, tracers, casings, aim)
            if (fired > 0) {
              effects.flashAt(gun.muzzle, gun.shotDirection, gun.spec.flash)
              sound.fire(gun.spec.tone, fired, 60 / gun.spec.rpm)
            }
          } else if (firing && !fireHeld) {
            notify('Kendaraan ini tidak bersenjata · pilih model tempur di setelan')
          }
          fireHeld = firing
          stepCasings(casings, dt, ocean.sea)
          stepTracers(
            tracers,
            dt,
            ocean.sea,
            (x, y, z, vx, _vy, vz, width, ricochet) => {
              spray.splash(x, y, z, time, ricochet ? width * 1.7 : width)
              if (ricochet) sound.ricochet(threatPan(x, z), Math.hypot(vx, vz))
            },
            {
              list: allTargets,
              hit: (target, x, y, z, _vx, _vy, _vz, _width, damage) => {
                const kind = target.kind ?? 'shark'
                if (kind === 'eel') {
                  const event = eels.hit(target.id, damage)
                  if (!event) return
                  eelView.impact?.(x, y, z, event.type === 'killed')
                  if (event.type === 'killed') {
                    kills++
                    sound.spinosaurus('dead', threatPan(x, z))
                    hud!.events([event])
                  } else sound.spinosaurus('hit', threatPan(x, z))
                } else if (kind === 'pterosaur') {
                  const event = pterosaurs.hit(target.id, damage)
                  if (!event) return
                  const killed = event.type === 'killed'
                  pterosaurView.impact(x, y, z, killed)
                  if (killed) {
                    kills++
                    sound.pterosaur('dead', threatPan(x, z))
                    hud!.events([event])
                  } else {
                    sound.pterosaur('hit', threatPan(x, z))
                  }
                } else if (kind === 'spinosaurus') {
                  const event = spinosauruses.hit(target.id, damage)
                  if (!event) return
                  const killed = event.type === 'killed'
                  spinosaurusView.impact(x, y, z, killed)
                  if (killed) {
                    kills++
                    spray.splash(x, ocean.sea.height(x, z), z, time, 0.18)
                    sound.spinosaurus('dead', threatPan(x, z))
                    hud!.events([event])
                  } else {
                    sound.spinosaurus('hit', threatPan(x, z))
                  }
                } else {
                  const event = sharks.hit(target.id, damage)
                  if (!event) return
                  const killed = event.type === 'killed'
                  sharkView.impact(x, y, z, killed)
                  if (killed) {
                    kills++
                    spray.splash(x, ocean.sea.height(x, z), z, time, 0.14)
                    sound.shark('dead', threatPan(x, z))
                    hud!.events([event])
                  } else {
                    sound.shark('hit', threatPan(x, z))
                  }
                }
              },
            },
          )
        } else {
          // Rebase a paused hull without advancing the clock or helm.
          active.followWave(ocean.sea)
        }
        if (craft === 'boat') {
          boat.update(vessel, time, renderer)
          placeLights(world, vessel)
          ocean.upload(renderer, vessel, time)
        } else {
          copter.update(heli, dt)
          placeHelicopterLights(world, heli)
          rotorWash.speed = heli.washSpeed
          ocean.upload(renderer, rotorWash, time)
          if (heli.basketInWater && !basketWet) notify('Keranjang menyentuh air · dekati korban, derek naik otomatis')
          basketWet = heli.basketInWater
        }
        world.uStorm.value = ocean.sea.surge
      }
      camera.update(active, ocean.sea, delta)
      // Hide the active hull in first-person so it never blocks the view. The
      // helicopter's rescue hoist still hangs below the camera in POV.
      boat.group.visible = craft === 'boat' && !camera.isPov
      copter.object.visible = craft === 'helicopter'
      copter.hull.visible = !camera.isPov
      victimView.update(ocean.sea, time)
      baseView?.update(ocean.sea, time)
      const maxSpeedKmh =
        craft === 'boat'
          ? Math.max(95, active.spec.maxSpeed * 3.6)
          : active.spec.maxSpeed * 3.6
      const throttle =
        craft === 'boat'
          ? vessel.throttle
          : controls.helm.thrust ||
            (Math.abs(heli.speed) > 0.5
              ? Math.max(
                  -1,
                  Math.min(1, heli.speed / (heli.speed >= 0 ? heli.spec.cruise : heli.spec.reverse)),
                )
              : 0)
      hud!.update(
        rescue,
        active.speed,
        craft,
        pace(Math.abs(active.speed) * KNOTS),
        {
          sharks: sharks.threatCount,
          pterosaurs: pterosaurs.threatCount,
          spinosaurus: spinosauruses.threatCount,
          eels: eels.threatCount,
        },
        {
          x: active.position.x,
          z: active.position.z,
          heading: active.heading,
          altitude: craft === 'boat' ? 0 : Math.max(0, heli.altitude),
          fuel,
          integrity: active.damage,
          throttle,
          maxSpeedKmh,
          threats: gatherMinimapThreats(),
        },
        controls.paused,
      )
      const thunder = storm.update(
        time - startTime,
        camera.camera.position,
        active.position,
        events.enabled,
      )
      if (dt > 0) {
        spray.update(active, ocean.sea, camera.camera.position, time, dt)
        sound.update(
          time,
          active,
          ocean.sea.surge,
          thunder,
          camera.camera,
          storm.mesh.position,
          events,
          storm.pressure,
          weather.current,
        )
      }
      effects.update(tracers, dt)
      torpedoView.update(torpedoes.shots)
      spentCasings.update(casings)
      damageSmoke.update(active, time, dt)
      sharkView.update(ocean.sea, time, dt)
      pterosaurView.update(time, dt)
      spinosaurusView.update(ocean.sea, time, dt, (x, y, z, width) =>
        spray.splash(x, y, z, time, width),
      )
      eelView.update(ocean.sea, time, dt)
      depth.render(renderer, camera.camera, events, storm.reveal)
      post.render(scene, camera.camera, dt)
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame((ms) => {
    try {
      tick(ms)
      reveal()
      if (forest) {
        forestHud?.show()
        notify(
          'Hutan · W/S gas & rem · A/D kemudi · Q tembak · Pengaturan untuk cuaca & kendaraan',
          6000,
        )
      } else hud!.show()
    } catch (error) {
      showError(error)
    }
  })
}
launch().catch(showError)
