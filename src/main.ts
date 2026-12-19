import { pickTarget, type AimEntity } from './rescue/autofire'
import { Mesh, Scene, Vector3, WebGLRenderer, type Group, type Material } from 'three'
import { StormAudio } from './atmosphere/audio.ts'
import { Lightning } from './atmosphere/lightning.ts'
import { rain } from './atmosphere/rain.ts'
import { makeSky } from './atmosphere/sky.ts'
import { Spray } from './atmosphere/spray.ts'
import { homeAltitude, steerHome } from './rescue/base.ts'
import { makeBase } from './rescue/base-view.ts'
import { Hud } from './rescue/hud.ts'
import { KNOTS, pace, Rescue } from './rescue/rescue.ts'
import { Sharks } from './rescue/sharks.ts'
import { makeSharks } from './rescue/shark-view.ts'
import { Pterosaurs } from './rescue/pterosaurs.ts'
import { makePterosaurs } from './rescue/pterosaur-view.ts'
import { Spinosauruses } from './rescue/spinosauruses.ts'
import { makeSpinosauruses } from './rescue/spinosaurus-view.ts'
import { makeVictims } from './rescue/victims.ts'
import { makeBoat } from './boat/boat.ts'
import { makeHelicopter } from './helicopter/helicopter.ts'
import { Depth } from './depth/depth.ts'
import { Ocean } from './ocean/grid.ts'
import { Casings } from './render/casings.ts'
import { Lens } from './render/post.ts'
import { Tracers } from './render/tracers.ts'
import { loadMaps, placeHelicopterLights, placeLights, worldUniforms } from './render/world.ts'
import { Chase } from './simulation/camera.ts'
import {
  Controls,
  initialBoat,
  initialCraft,
  initialAutoFire,
  initialEncounters,
  initialHeli,
  initialWeather,
  notify,
} from './simulation/controls.ts'
import type { Craft, CraftKind } from './simulation/craft.ts'
import { Encounters } from './simulation/encounters.ts'
import {
  Gun,
  stepCasings,
  stepTracers,
  type SpentCasing,
  type Tracer,
  type TracerTarget,
} from './simulation/guns.ts'
import { Helicopter } from './simulation/helicopter.ts'
import { Vessel } from './simulation/vessel.ts'
import { Weather } from './simulation/weather.ts'
import type { BoatModelId, HelicopterModelId } from './simulation/models.ts'

declare function loadingProgress(percent: number): void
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
  const canvas = document.querySelector('canvas')!
  const renderer = new WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  })
  const compact = matchMedia('(pointer:coarse)').matches
  const hdr =
    renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float')
  const maps = loadMaps()
  const sound = new StormAudio()
  const world = worldUniforms(await maps)
  const ocean = new Ocean(renderer, world, hdr, compact)
  const depth = new Depth(world, hdr, compact)
  const options = new URLSearchParams(location.search)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const flashes = !reduced && options.get('lightning') !== 'off'
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  const startBoat = initialBoat(options)
  const startHeli = initialHeli(options)
  const startWeather = initialWeather(options)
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
  const audioRight = new Vector3()
  const audioOffset = new Vector3()
  function threatPan(x: number, z: number) {
    audioRight.set(1, 0, 0).applyQuaternion(camera.camera.quaternion)
    audioRight.y = 0
    audioRight.normalize()
    audioOffset.set(x - camera.camera.position.x, 0, z - camera.camera.position.z).normalize()
    return Math.max(-1, Math.min(1, audioOffset.dot(audioRight)))
  }
  const post = new Lens(renderer, world, hdr)
  const controls = new Controls(
    canvas,
    camera,
    sound,
    storm,
    events.enabled,
    initialCraft(options),
    startWeather,
    startBoat,
    startHeli,
    initialAutoFire(options),
  )
  const effects = new Tracers()
  const spentCasings = new Casings()
  const hud = new Hud({
    resume: () => {
      controls.setSuspended(false)
      canvas.focus({ preventScroll: true })
    },
    restart: () => restartGame(),
  })
  const scene = new Scene()
  scene.add(
    makeSky(world),
    ocean.mesh,
    boat.group,
    copter.object,
    spray.group,
    storm.mesh,
    rain(world, compact),
    effects.group,
    spentCasings.group,
  )
  function applyWeather() {
    const w = weather.current
    ocean.sea.setWeather(w)
    world.uClear.value = w.clear
    world.uRain.value = w.rain
    world.uExposure.value = w.exposure
    storm.setActivity(w.lightningRate, w.lightningPower)
  }
  applyWeather()
  function resize() {
    const w = Math.max(1, innerWidth),
      h = Math.max(1, innerHeight)
    const scale = Math.min(devicePixelRatio, Math.sqrt((compact ? 1.31e6 : 2.53e6) / (w * h)))
    post.resize(Math.round(w * scale), Math.round(h * scale))
    camera.resize(w / h)
  }
  window.addEventListener('resize', resize)
  resize()
  const startTime = 2.3
  let time = startTime
  let last = 0
  // Enter the scene already under way. Integrate the actual hull and spray
  // through the preceding trough so there is no burst of particles at startup.
  vessel.position.set(-57, 0, -9.12)
  events.update(0, vessel.position)
  for (let i = 6; i > 0; i--) ocean.sea.update(startTime - 0.6 - i * 0.18, 0.18)
  for (let i = 11; i >= 0; i--) {
    const t = startTime - i * 0.05
    ocean.sea.update(t, 0.05)
    vessel.step(0.05, ocean.sea, controls.helm)
    camera.update(vessel, ocean.sea, 0.05)
    spray.update(vessel, ocean.sea, camera.camera.position, t, 0.05)
  }
  // Hand the player over between boat and helicopter at the same spot on the sea.
  let craft: CraftKind = 'boat'
  let active: Craft = vessel
  const tracers: Tracer[] = []
  const casings: SpentCasing[] = []
  let gun: Gun | null = null
  let fireHeld = false
  const autoMuzzle = new Vector3()
  function resetGuns() {
    // Tracers and casings live in world space. Keep them in flight while the
    // player swaps craft or changes model; only the weapon cadence is reset.
    gun = active.spec.gun ? new Gun(active.spec.gun) : null
    hud.setArmed(!!gun)
    fireHeld = false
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
    boat.group.visible = next === 'boat'
    copter.object.visible = next === 'helicopter'
    world.uCraft.value = next === 'boat' ? 1 : 0
    camera.setCraft(next)
    spray.resetSurface()
    resetGuns()
  }
  swap(controls.craft)
  resetGuns()

  function disposeGroup(root: Group) {
    const materials = new Set<Material>()
    root.traverse((node) => {
      if (!(node instanceof Mesh)) return
      node.geometry.dispose()
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        materials.add(material)
      }
    })
    for (const material of materials) material.dispose()
  }

  function replaceVessel(next: BoatModelId) {
    if (next === vessel.model) return
    const old = vessel
    const nextVessel = new Vessel(next)
    nextVessel.relocate(old.position.x, old.position.z, old.heading, old.speed, ocean.sea)
    nextVessel.step(0.001, ocean.sea, { thrust: 0, turn: 0 })
    const wasActive = active === old
    const wasVisible = boat.group.visible
    scene.remove(boat.group)
    disposeGroup(boat.group)
    const nextBoat = makeBoat(world, next)
    scene.add(nextBoat.group)
    nextBoat.group.visible = wasVisible && craft === 'boat'
    boat = nextBoat
    vessel = nextVessel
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
    scene.remove(copter.object)
    disposeGroup(copter.object)
    const nextCopter = makeHelicopter(world, next)
    scene.add(nextCopter.object)
    nextCopter.object.visible = wasVisible && craft === 'helicopter'
    copter = nextCopter
    heli = nextHeli
    if (wasActive) {
      active = nextHeli
      resetGuns()
    }
    spray.resetSurface()
  }

  // The rescue base stays at the origin where the player starts.
  const base = { x: vessel.position.x, z: vessel.position.z }
  const baseView = makeBase(world, base)
  scene.add(baseView.group)

  let run = 0
  let rescue!: Rescue
  let victimView!: ReturnType<typeof makeVictims>
  let sharks!: Sharks
  let sharkView!: ReturnType<typeof makeSharks>
  let pterosaurs!: Pterosaurs
  let pterosaurView!: ReturnType<typeof makePterosaurs>
  let spinosauruses!: Spinosauruses
  let spinosaurusView!: ReturnType<typeof makeSpinosauruses>
  let missionTime = 0
  let kills = 0
  let summaryShown = false
  // After the mission the craft flies itself home. Touching the controls hands
  // them back to the player for a few seconds before the autopilot resumes.
  let manualHold = 0
  let winchRaised = false
  let basketWet = false
  let blockedHint = -99

  function missionSeed(salt: number) {
    return (seed ^ salt ^ Math.imul(run + 1, 0x9e3779b9)) >>> 0
  }

  function startMission() {
    rescue = new Rescue(missionSeed(0x51ed270b), base.x, base.z)
    victimView = makeVictims(world, rescue)
    sharks = new Sharks(missionSeed(0x2f6e2b1d), rescue.victims)
    sharkView = makeSharks(world, sharks)
    pterosaurs = new Pterosaurs(missionSeed(0x6a09e667), rescue.victims)
    pterosaurView = makePterosaurs(world, pterosaurs)
    spinosauruses = new Spinosauruses(missionSeed(0xbb67ae85), rescue.victims)
    spinosaurusView = makeSpinosauruses(world, spinosauruses)
    scene.add(
      victimView.group,
      sharkView.group,
      pterosaurView.group,
      spinosaurusView.group,
    )
  }

  function clearMissionViews() {
    for (const view of [victimView, sharkView, pterosaurView, spinosaurusView]) {
      scene.remove(view.group)
      disposeGroup(view.group)
    }
  }

  function restartGame() {
    hud.closeSummary(false)
    controls.setSuspended(false)
    controls.clearInput()
    run++
    clearMissionViews()
    startMission()
    missionTime = 0
    kills = 0
    summaryShown = false
    manualHold = 0
    winchRaised = false
    basketWet = false
    blockedHint = -99
    fireHeld = false
    vessel.relocate(base.x, base.z, 0, 0, ocean.sea)
    vessel.step(0.001, ocean.sea, { thrust: 0, turn: 0 })
    heli.deploy(base.x, base.z, 0, 0, ocean.sea, homeAltitude.hover)
    active = craft === 'boat' ? vessel : heli
    camera.restart()
    spray.resetSurface()
    tracers.splice(0, tracers.length)
    casings.splice(0, casings.length)
    resetGuns()
    hud.reset()
    notify('Misi baru dimulai · selamatkan 5 korban dari ancaman laut dan udara', 3000)
    canvas.focus({ preventScroll: true })
  }

  startMission()

  const targetList: TracerTarget[] = []
  const threatList: AimEntity[] = []
  function gatherTargets() {
    targetList.length = 0
    targetList.push(...sharks.targets, ...pterosaurs.targets, ...spinosauruses.targets)
    return targetList
  }
  function gatherThreats() {
    threatList.length = 0
    threatList.push(
      ...sharks.sharks,
      ...pterosaurs.pterosaurs,
      ...spinosauruses.spinosauruses,
    )
    return threatList
  }

  function tick(ms: number) {
    const first = last === 0
    const delta = first ? 1 / 60 : Math.max(0, Math.min(0.067, (ms - last) * 0.001))
    last = ms
    if (first || controls.needsDraw) {
      const dt = controls.paused ? 0 : delta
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
          if (dt > 0) missionTime += dt
          ocean.sea.update(time, dt)
          let helm = controls.sample()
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
          for (const event of sharkEvents) {
            if (event.type === 'bite') {
              rescueEvents.push(...rescue.lose(event.victim))
            } else if (event.type === 'threat') {
              hud.events([event])
            } else if (event.type === 'lunge') {
              hud.events([event])
              const shark = sharks.sharks[event.shark]
              if (shark) sound.shark('attack', threatPan(shark.x, shark.z))
            }
          }
          for (const event of pterosaurEvents) {
            if (event.type === 'attack' && event.target === 'victim' && event.victim !== undefined) {
              hud.events([event])
              sound.pterosaur('hit', threatPan(event.x, event.z))
              rescueEvents.push(...rescue.lose(event.victim))
            } else if (event.type === 'attack') {
              hud.events([event])
              sound.pterosaur('hit', threatPan(event.x, event.z))
            } else if (event.type === 'strike') {
              hud.events([event])
              const pterosaur = pterosaurs.pterosaurs[event.pterosaur]
              if (pterosaur) sound.pterosaur('attack', threatPan(pterosaur.x, pterosaur.z))
            } else if (event.type === 'threat') {
              hud.events([event])
            }
          }
          for (const event of spinosaurusEvents) {
            if (event.type === 'attack' && event.target === 'victim' && event.victim !== undefined) {
              hud.events([event])
              sound.spinosaurus('hit', threatPan(event.x, event.z))
              rescueEvents.push(...rescue.lose(event.victim))
            } else if (event.type === 'attack') {
              hud.events([event])
              sound.spinosaurus('attack', threatPan(event.x, event.z))
              if (craft === 'boat') vessel.speed *= 0.55
            } else if (event.type === 'threat') {
              hud.events([event])
              const spinosaurus = spinosauruses.spinosauruses[event.spinosaurus]
              if (spinosaurus)
                sound.spinosaurus('attack', threatPan(spinosaurus.x, spinosaurus.z))
            }
          }
          hud.events(rescueEvents)
          if (!summaryShown && rescueEvents.some((e) => e.type === 'home')) {
            summaryShown = true
            controls.setSuspended(true)
            hud.showSummary({
              saved: rescue.saved,
              lost: rescue.lost,
              seconds: missionTime,
              kills,
            })
          }

          const allTargets = gatherTargets()
          const allThreats = gatherThreats()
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
          hud.setAutoFire(controls.autoFire)
          hud.setAutoFiring(!!aim)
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
            (x, y, z, _vx, _vy, _vz, width) => {
              spray.splash(x, y, z, time, width)
            },
            {
              list: allTargets,
              hit: (target, x, y, z, _vx, _vy, _vz, _width, damage) => {
                const kind = target.kind ?? 'shark'
                if (kind === 'pterosaur') {
                  const event = pterosaurs.hit(target.id, damage)
                  if (!event) return
                  const killed = event.type === 'killed'
                  pterosaurView.impact(x, y, z, killed)
                  if (killed) {
                    kills++
                    sound.pterosaur('dead', threatPan(x, z))
                    hud.events([event])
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
                    hud.events([event])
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
                    hud.events([event])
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
      victimView.update(ocean.sea, time)
      baseView.update(ocean.sea, time)
      hud.update(
        rescue,
        active.speed,
        craft,
        pace(Math.abs(active.speed) * KNOTS),
        {
          sharks: sharks.threatCount,
          pterosaurs: pterosaurs.threatCount,
          spinosaurus: spinosauruses.threatCount,
        },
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
      spentCasings.update(casings)
      sharkView.update(ocean.sea, time, dt)
      pterosaurView.update(time, dt)
      spinosaurusView.update(ocean.sea, time, dt, (x, y, z, width) =>
        spray.splash(x, y, z, time, width),
      )
      depth.render(renderer, camera.camera, events, storm.reveal)
      post.render(scene, camera.camera, dt)
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame((ms) => {
    try {
      tick(ms)
      reveal()
      hud.show()
    } catch (error) {
      showError(error)
    }
  })
}
launch().catch(showError)
