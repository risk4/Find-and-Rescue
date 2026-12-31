import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RGBAFormat,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  a10BombGravity,
  a10BombPosition,
  a10GunMuzzleSpeed,
  a10GunSolution,
  a10PlanePose,
  a10PlaneVelocity,
  type A10StrikeAssignment,
  type A10StrikePlan,
} from '../simulation/a10-strike.ts'
import { SpecGlossMaterialPlugin } from './gltf-spec-gloss.ts'

export const A10_MODEL_PATH = 'models/vehicles/a-10_thunderbolt_ii.glb'

/** Model length in metres; slightly exaggerated so the pass reads clearly. */
const A10_LENGTH = 21
const MAX_STREAKS = 160
const zAxis = new Vector3(0, 0, 1)

type Fireball = {
  sprite: Sprite
  material: SpriteMaterial
  age: number
  life: number
  from: number
  to: number
  rise: number
}

type ShockRing = {
  mesh: Mesh<RingGeometry, MeshBasicMaterial>
  age: number
  life: number
  from: number
  to: number
}

type SmokePuff = {
  sprite: Sprite
  material: SpriteMaterial
  age: number
  life: number
  vx: number
  vy: number
  vz: number
  from: number
  to: number
  opacity: number
}

type Bomb = {
  mesh: Group
  assignment: A10StrikeAssignment | null
}

type Streak = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  width: number
}

/** Soft radial alpha mask generated in memory for billboard fire and smoke. */
function makeRadialTexture(power: number, size = 64) {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = ((x + 0.5) / size) * 2 - 1
      const dy = ((y + 0.5) / size) * 2 - 1
      const falloff = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy))
      const i = (y * size + x) * 4
      data[i] = 255
      data[i + 1] = 255
      data[i + 2] = 255
      data[i + 3] = Math.round(255 * Math.pow(falloff, power))
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

/** Low-poly stand-in drawn until the imported Warthog GLB finishes loading. */
function makeFallbackPlane() {
  const group = new Group()
  const skin = new MeshStandardMaterial({ color: 0x5c6654, roughness: 0.62, metalness: 0.25 })
  const dark = new MeshStandardMaterial({ color: 0x2c3330, roughness: 0.55, metalness: 0.4 })

  const fuselage = new Mesh(new CylinderGeometry(0.8, 1.1, 13.5, 10), skin)
  fuselage.rotation.x = -Math.PI / 2
  group.add(fuselage)

  const nose = new Mesh(new ConeGeometry(0.8, 2.2, 10), skin)
  nose.rotation.x = -Math.PI / 2
  nose.position.z = -7.85
  group.add(nose)

  const wings = new Mesh(new BoxGeometry(19, 0.26, 3.3), skin)
  wings.position.set(0, -0.1, 0.4)
  group.add(wings)

  const tailplane = new Mesh(new BoxGeometry(7.4, 0.2, 1.9), skin)
  tailplane.position.set(0, 0.25, 6.3)
  group.add(tailplane)

  for (const side of [-1, 1]) {
    const fin = new Mesh(new BoxGeometry(0.24, 2.8, 2.2), skin)
    fin.position.set(side * 1.9, 1.55, 5.9)
    group.add(fin)
    const engine = new Mesh(new CylinderGeometry(0.82, 0.82, 3.6, 10), dark)
    engine.rotation.x = Math.PI / 2
    engine.position.set(side * 2.35, -0.25, 2.6)
    group.add(engine)
  }

  const canopy = new Mesh(new SphereGeometry(0.72, 10, 8), dark)
  canopy.scale.set(0.85, 0.62, 2.1)
  canopy.position.set(0, 0.72, -3.6)
  group.add(canopy)
  return group
}

/** Renders the A-10 strike: model flight, guided bombs, cannon tracers and explosions. */
export function makeA10StrikeView() {
  const group = new Group()
  const plane = new Group()
  plane.rotation.order = 'YXZ'
  plane.visible = false
  group.add(plane)

  const fallback = makeFallbackPlane()
  plane.add(fallback)

  // Twin engine exhaust glows stay attached to the airframe.
  const glowGeometry = new SphereGeometry(1, 8, 6)
  const engineGlows: Mesh<SphereGeometry, MeshBasicMaterial>[] = []
  for (const side of [-1, 1]) {
    const material = new MeshBasicMaterial({
      color: 0xffa040,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    })
    const glow = new Mesh(glowGeometry, material)
    glow.position.set(side * 1.5, 0.35, 5.0)
    glow.scale.set(0.38, 0.38, 1.45)
    glow.visible = false
    plane.add(glow)
    engineGlows.push(glow)
  }

  const glowTexture = makeRadialTexture(1.9)
  const smokeTexture = makeRadialTexture(1.35)
  const fireballs: Fireball[] = []
  for (let i = 0; i < 48; i++) {
    // Normal blending keeps overlapping fireballs a saturated orange instead
    // of stacking into a white blob when several bursts land near the camera.
    const material = new SpriteMaterial({
      map: glowTexture,
      color: 0xff9b3d,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    })
    material.color.setRGB(1, 0.38, 0.06)
    const sprite = new Sprite(material)
    sprite.visible = false
    sprite.renderOrder = 6
    group.add(sprite)
    fireballs.push({ sprite, material, age: -1, life: 0.6, from: 1, to: 10, rise: 0 })
  }

  const rings: ShockRing[] = []
  const ringGeometry = new RingGeometry(0.78, 1, 32)
  for (let i = 0; i < 32; i++) {
    const material = new MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0,
      side: DoubleSide,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    })
    const mesh = new Mesh(ringGeometry, material)
    mesh.rotation.x = -Math.PI / 2
    mesh.visible = false
    mesh.renderOrder = 5
    group.add(mesh)
    rings.push({ mesh, age: -1, life: 0.5, from: 1, to: 10 })
  }

  const smokePuffs: SmokePuff[] = []
  for (let i = 0; i < 110; i++) {
    const material = new SpriteMaterial({
      map: smokeTexture,
      color: 0x34312e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const sprite = new Sprite(material)
    sprite.visible = false
    sprite.renderOrder = 4
    group.add(sprite)
    smokePuffs.push({
      sprite,
      material,
      age: -1,
      life: 1.5,
      vx: 0,
      vy: 4,
      vz: 0,
      from: 1,
      to: 4,
      opacity: 0.6,
    })
  }

  const bombs: Bomb[] = []
  const bombBody = new MeshStandardMaterial({ color: 0x343a37, roughness: 0.5, metalness: 0.55 })
  const bombNose = new MeshStandardMaterial({ color: 0x7b6a3d, roughness: 0.55, metalness: 0.35 })
  {
    const bodyGeometry = new CylinderGeometry(0.22, 0.22, 1.35, 8)
    bodyGeometry.rotateX(Math.PI / 2)
    const noseGeometry = new ConeGeometry(0.22, 0.5, 8)
    noseGeometry.rotateX(Math.PI / 2)
    const finGeometry = new BoxGeometry(0.8, 0.08, 0.4)
    for (let i = 0; i < 24; i++) {
      const mesh = new Group()
      const body = new Mesh(bodyGeometry, bombBody)
      const nose = new Mesh(noseGeometry, bombNose)
      nose.position.z = 0.92
      const finA = new Mesh(finGeometry, bombBody)
      finA.position.z = -0.62
      const finB = new Mesh(finGeometry, bombBody)
      finB.rotation.z = Math.PI / 2
      finB.position.z = -0.62
      mesh.add(body, nose, finA, finB)
      mesh.visible = false
      group.add(mesh)
      bombs.push({ mesh, assignment: null })
    }
  }

  const streakMaterial = new MeshBasicMaterial({
    color: 0xffc66e,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  streakMaterial.color.setRGB(0.85, 0.22, 0.02)
  const streakGeometry = new BoxGeometry(1, 1, 1)
  const streaksMesh = new InstancedMesh(streakGeometry, streakMaterial, MAX_STREAKS)
  streaksMesh.instanceMatrix.setUsage(DynamicDrawUsage)
  streaksMesh.count = 0
  streaksMesh.frustumCulled = false
  streaksMesh.renderOrder = 7
  group.add(streaksMesh)
  const streaks: Streak[] = []
  const dummy = new Object3D()
  const dir = new Vector3()

  const muzzleMaterial = new SpriteMaterial({
    map: glowTexture,
    color: 0xffd891,
    toneMapped: false,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  muzzleMaterial.color.setRGB(1.05, 0.46, 0.08)
  const muzzleFlash = new Sprite(muzzleMaterial)
  muzzleFlash.visible = false
  muzzleFlash.renderOrder = 8
  group.add(muzzleFlash)

  const muzzleLocal = new Vector3(-0.25, -0.6, -8.7)
  const muzzleWorld = new Vector3()
  const targetPoint = new Vector3()
  const shotDir = new Vector3()
  const quat = new Quaternion()
  let activePlan: A10StrikePlan | null = null
  let lastElapsed = 0
  let clock = 0
  let muzzleHot = false
  const gunShots = new Map<A10StrikeAssignment, number>()

  const resetEffectPools = () => {
    for (const fireball of fireballs) {
      fireball.age = -1
      fireball.sprite.visible = false
    }
    for (const ring of rings) {
      ring.age = -1
      ring.mesh.visible = false
    }
    for (const puff of smokePuffs) {
      puff.age = -1
      puff.sprite.visible = false
    }
    for (const bomb of bombs) {
      bomb.assignment = null
      bomb.mesh.visible = false
    }
    streaks.length = 0
    streaksMesh.count = 0
    gunShots.clear()
    muzzleHot = false
    muzzleFlash.visible = false
  }

  const spawnFireball = (x: number, y: number, z: number, from: number, to: number, life: number, rise: number, color: [number, number, number]) => {
    const slot = fireballs.find((item) => item.age < 0) ?? fireballs[0]
    slot.age = 0
    slot.life = life
    slot.from = from
    slot.to = to
    slot.rise = rise
    slot.sprite.position.set(x, y, z)
    slot.sprite.scale.setScalar(from)
    slot.material.rotation = Math.random() * Math.PI * 2
    slot.material.color.setRGB(color[0], color[1], color[2])
    slot.material.opacity = 1
    slot.sprite.visible = true
  }

  const spawnRing = (x: number, y: number, z: number, to: number, life: number) => {
    const slot = rings.find((item) => item.age < 0) ?? rings[0]
    slot.age = 0
    slot.life = life
    slot.from = 1.2
    slot.to = to
    slot.mesh.position.set(x, y, z)
    slot.mesh.scale.setScalar(slot.from)
    slot.mesh.material.opacity = 0.85
    slot.mesh.visible = true
  }

  const spawnSmoke = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    from: number,
    to: number,
    life: number,
    shade: number,
  ) => {
    const slot = smokePuffs.find((item) => item.age < 0) ?? smokePuffs[0]
    slot.age = 0
    slot.life = life
    slot.vx = vx
    slot.vy = vy
    slot.vz = vz
    slot.from = from
    slot.to = to
    slot.opacity = 0.38 + shade * 0.2
    slot.sprite.position.set(x, y, z)
    slot.sprite.scale.setScalar(from)
    slot.material.rotation = Math.random() * Math.PI * 2
    const tone = 0.22 + shade * 0.2
    slot.material.color.setRGB(tone * 1.05, tone, tone * 0.94)
    slot.material.opacity = slot.opacity
    slot.sprite.visible = true
  }

  const spawnExplosion = (assignment: A10StrikeAssignment) => {
    const big = assignment.method === 'bomb'
    const cy = assignment.y + assignment.height * (big ? 0.5 : 0.55)
    const radius = Math.max(1, assignment.radius)
    // Fire core, rolling outer fireball and flattening shock rings on the ground.
    spawnFireball(assignment.x, cy, assignment.z, 1, big ? 7 : 4.2, big ? 0.5 : 0.3, big ? 1.6 : 0.8, [1, 0.4, 0.07])
    spawnFireball(
      assignment.x + (Math.random() - 0.5) * radius,
      cy + 0.5,
      assignment.z + (Math.random() - 0.5) * radius,
      1.4,
      big ? 11 : 6,
      big ? 0.8 : 0.44,
      big ? 3 : 1.4,
      [0.78, 0.2, 0.025],
    )
    if (big) {
      spawnFireball(
        assignment.x + (Math.random() - 0.5) * radius * 0.8,
        cy + 0.9,
        assignment.z + (Math.random() - 0.5) * radius * 0.8,
        1.1,
        9,
        0.66,
        4.5,
        [0.52, 0.1, 0.012],
      )
    }
    spawnRing(assignment.x, assignment.y + 0.18, assignment.z, big ? 12 : 6.5, big ? 0.6 : 0.36)
    if (big) spawnRing(assignment.x, assignment.y + 0.32, assignment.z, 7.5, 0.8)

    const puffs = big ? 8 : 5
    for (let i = 0; i < puffs; i++) {
      const angle = Math.random() * Math.PI * 2
      const spread = Math.random() * radius * 1.1
      spawnSmoke(
        assignment.x + Math.cos(angle) * spread,
        assignment.y + 0.5 + Math.random() * assignment.height * 0.5,
        assignment.z + Math.sin(angle) * spread,
        Math.cos(angle) * (1.2 + Math.random() * 2.6),
        (big ? 3.4 : 2) + Math.random() * (big ? 4 : 2.2),
        Math.sin(angle) * (1.2 + Math.random() * 2.6),
        big ? 1.2 : 0.8,
        (big ? 4.4 : 2.6) + Math.random() * (big ? 3.2 : 1.6),
        (big ? 1.4 : 0.9) + Math.random() * 0.7,
        Math.random(),
      )
    }
  }

  const spawnBomb = (assignment: A10StrikeAssignment) => {
    const bomb = bombs.find((item) => !item.assignment) ?? bombs[0]
    bomb.assignment = assignment
    bomb.mesh.visible = true
  }

  const fireGun = (
    assignment: A10StrikeAssignment,
    shots: number,
    plan: A10StrikePlan,
    elapsed: number,
  ) => {
    plane.updateMatrixWorld(true)
    muzzleWorld.copy(muzzleLocal).applyMatrix4(plane.matrixWorld)
    muzzleHot = true
    muzzleFlash.position.copy(muzzleWorld)
    const flash = 2.5 + Math.sin(clock * 58) * 0.55
    muzzleFlash.scale.set(flash, flash, 1)
    muzzleFlash.visible = true
    targetPoint.set(assignment.x, assignment.y + assignment.height * 0.55, assignment.z)
    const aircraftVelocity = a10PlaneVelocity(plan, Math.min(plan.duration, elapsed))
    for (let i = 0; i < shots; i++) {
      if (streaks.length >= MAX_STREAKS) streaks.shift()
      const spread = 0.65 + assignment.radius * 0.35
      const tx = targetPoint.x + (Math.random() - 0.5) * spread * 2
      const ty = targetPoint.y + (Math.random() - 0.5) * spread * 1.6
      const tz = targetPoint.z + (Math.random() - 0.5) * spread * 2
      const solution = a10GunSolution(
        muzzleWorld,
        aircraftVelocity,
        { x: tx, y: ty, z: tz },
        a10GunMuzzleSpeed,
      )
      if (!solution) continue
      shotDir.set(solution.vx, solution.vy, solution.vz).normalize()
      streaks.push({
        x: muzzleWorld.x + shotDir.x * 1.5,
        y: muzzleWorld.y + shotDir.y * 1.5,
        z: muzzleWorld.z + shotDir.z * 1.5,
        vx: solution.vx,
        vy: solution.vy,
        vz: solution.vz,
        life: solution.timeOfFlight + 0.04,
        width: 0.13,
      })
    }
    // Brief cannon gas flash left in the air behind the muzzle.
    if (Math.random() < 0.22) {
      spawnSmoke(
        muzzleWorld.x,
        muzzleWorld.y,
        muzzleWorld.z,
        -shotDir.x * 4,
        0.6,
        -shotDir.z * 4,
        0.5,
        1.7,
        0.34,
        0.15,
      )
    }
  }

  const advanceEffects = (dt: number) => {
    clock += dt
    for (const fireball of fireballs) {
      if (fireball.age < 0) continue
      fireball.age += dt
      if (fireball.age >= fireball.life) {
        fireball.age = -1
        fireball.sprite.visible = false
        continue
      }
      const k = fireball.age / fireball.life
      const eased = 1 - (1 - k) * (1 - k)
      fireball.sprite.scale.setScalar(fireball.from + (fireball.to - fireball.from) * eased)
      fireball.sprite.position.y += fireball.rise * dt
      fireball.material.opacity = (1 - k) * (1 - k) * 0.9
    }
    for (const ring of rings) {
      if (ring.age < 0) continue
      ring.age += dt
      if (ring.age >= ring.life) {
        ring.age = -1
        ring.mesh.visible = false
        continue
      }
      const k = ring.age / ring.life
      ring.mesh.scale.setScalar(ring.from + (ring.to - ring.from) * (1 - (1 - k) * (1 - k)))
      ring.mesh.material.opacity = (1 - k) * 0.8
    }
    for (const puff of smokePuffs) {
      if (puff.age < 0) continue
      puff.age += dt
      if (puff.age >= puff.life) {
        puff.age = -1
        puff.sprite.visible = false
        continue
      }
      const k = puff.age / puff.life
      puff.vy += dt * 1.1
      puff.sprite.position.x += puff.vx * dt
      puff.sprite.position.y += puff.vy * dt
      puff.sprite.position.z += puff.vz * dt
      puff.sprite.scale.setScalar(puff.from + (puff.to - puff.from) * Math.sqrt(k))
      puff.material.opacity = (1 - k) * (1 - k) * puff.opacity
    }
    for (let i = streaks.length - 1; i >= 0; i--) {
      const streak = streaks[i]
      // GAU-8 rounds are ballistic after leaving the muzzle.
      streak.vy -= a10BombGravity * dt
      streak.x += streak.vx * dt
      streak.y += streak.vy * dt
      streak.z += streak.vz * dt
      streak.life -= dt
      if (streak.life <= 0) streaks.splice(i, 1)
    }
  }

  const drawStreaks = () => {
    const count = Math.min(MAX_STREAKS, streaks.length)
    for (let i = 0; i < count; i++) {
      const streak = streaks[i]
      dir.set(streak.vx, streak.vy, streak.vz)
      const speed = dir.length()
      if (speed > 0.0001) dir.divideScalar(speed)
      else dir.set(0, 0, -1)
      const length = Math.min(17, Math.max(3, speed * 0.016))
      dummy.position.set(
        streak.x - dir.x * length * 0.5,
        streak.y - dir.y * length * 0.5,
        streak.z - dir.z * length * 0.5,
      )
      dummy.quaternion.setFromUnitVectors(zAxis, dir)
      dummy.scale.set(streak.width, streak.width, length)
      dummy.updateMatrix()
      streaksMesh.setMatrixAt(i, dummy.matrix)
    }
    streaksMesh.count = count
    streaksMesh.instanceMatrix.needsUpdate = true
  }

  const updateBombs = (plan: A10StrikePlan | null, t: number) => {
    for (const bomb of bombs) {
      const assignment = bomb.assignment
      if (!assignment || !plan) continue
      if (t >= assignment.at) {
        bomb.assignment = null
        bomb.mesh.visible = false
        continue
      }
      const position = a10BombPosition(plan, assignment, t)
      const ahead = a10BombPosition(plan, assignment, t + 0.02)
      bomb.mesh.position.set(position.x, position.y, position.z)
      dir.set(ahead.x - position.x, ahead.y - position.y, ahead.z - position.z)
      if (dir.lengthSq() > 1e-8) {
        dir.normalize()
        quat.setFromUnitVectors(zAxis, dir)
        bomb.mesh.quaternion.copy(quat)
      }
    }
  }

  const clear = () => {
    activePlan = null
    lastElapsed = 0
    clock = 0
    plane.visible = false
    resetEffectPools()
  }

  const update = (plan: A10StrikePlan | null, elapsed: number, dt: number) => {
    const step = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0))
    advanceEffects(step)
    if (!plan) {
      if (activePlan) {
        // The pass just finished: hide the aircraft, but let smoke, fireballs
        // and debris from the last impacts fade out naturally.
        activePlan = null
        lastElapsed = 0
      }
      plane.visible = false
      for (const glow of engineGlows) glow.visible = false
      muzzleFlash.visible = false
      drawStreaks()
      return
    }
    if (plan !== activePlan || elapsed < lastElapsed - 1e-6) {
      activePlan = plan
      lastElapsed = 0
      resetEffectPools()
    }
    const t = Math.max(0, Math.min(plan.duration, elapsed))
    const pose = a10PlanePose(plan, t)
    plane.position.set(pose.x, pose.y, pose.z)
    plane.rotation.set(pose.pitch, -pose.heading, pose.bank)
    plane.visible = t < plan.duration - 0.02
    for (const glow of engineGlows) {
      glow.visible = plane.visible
      glow.material.opacity = 0.65 + Math.sin(clock * 36 + glow.position.x) * 0.18
    }
    plane.updateMatrixWorld(true)

    muzzleHot = false
    for (const assignment of plan.assignments) {
      if (lastElapsed < assignment.startAt && assignment.startAt <= t) {
        if (assignment.method === 'bomb') spawnBomb(assignment)
      }
      if (assignment.method === 'gun') {
        const burst = assignment.burst > 0 ? assignment.burst : 0.18
        const burstEnd = assignment.startAt + burst
        if (lastElapsed < burstEnd && t >= assignment.startAt) {
          const rounds = Math.max(1, assignment.rounds)
          const firedWindow = Math.min(t, burstEnd) - assignment.startAt
          const targetShots = Math.max(
            1,
            Math.min(rounds, Math.ceil((Math.max(0, firedWindow) / burst) * rounds)),
          )
          const already = gunShots.get(assignment) ?? 0
          if (targetShots > already) {
            fireGun(assignment, targetShots - already, plan, Math.max(assignment.startAt, t))
            gunShots.set(assignment, targetShots)
          }
        }
      }
      if (lastElapsed < assignment.at && assignment.at <= t) {
        spawnExplosion(assignment)
      }
    }
    if (!muzzleHot) muzzleFlash.visible = false
    updateBombs(plan, t)
    drawStreaks()
    lastElapsed = t
  }

  // Load the imported Warthog in the background; the fallback covers the
  // unlikely case that the asset is unavailable or fails to parse.
  if (typeof document !== 'undefined') {
    const loader = new GLTFLoader()
    loader.register((parser) => new SpecGlossMaterialPlugin(parser))
    void loader
      .loadAsync(new URL(A10_MODEL_PATH, document.baseURI).href)
      .then((gltf) => {
        const model = gltf.scene
        // The file ships gear-up, gear-down and landing-light variants side by
        // side; drop them all so the Warthog flies clean and its bounds only
        // describe the airframe.
        const unwanted: Object3D[] = []
        model.traverse((node) => {
          if (/landing/i.test(node.name)) unwanted.push(node)
        })
        for (const node of unwanted) node.removeFromParent()
        model.updateMatrixWorld(true)
        // The Sketchfab file points its nose down +X and is centred off-axis.
        const bounds = new Box3().setFromObject(model)
        const size = bounds.getSize(new Vector3())
        const center = bounds.getCenter(new Vector3())
        const length = size.x > 0.001 ? size.x : Math.max(size.z, 1)
        model.position.sub(center)
        model.traverse((node) => {
          if (!(node instanceof Mesh)) return
          node.castShadow = false
          node.receiveShadow = false
        })
        const holder = new Group()
        // Turn the nose from native +X onto the scene's forward (-Z) axis.
        holder.rotation.y = Math.PI / 2
        holder.scale.setScalar(A10_LENGTH / length)
        holder.add(model)
        fallback.visible = false
        plane.add(holder)
      })
      .catch((error: unknown) => {
        console.error(`Unable to load A-10 model: ${A10_MODEL_PATH}`, error)
      })
  }

  return { group, update, clear }
}
