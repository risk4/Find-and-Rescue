import {
  AdditiveBlending,
  BoxGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three'

/** One enemy tank shell in flight, owned by the main loop until it lands. */
export interface EnemyShell {
  fromX: number
  fromY: number
  fromZ: number
  aimX: number
  aimY: number
  aimZ: number
  age: number
  travel: number
  damage: number
  blastRadius: number
  heavy: boolean
}

const MAX_SHELLS = 32
const MAX_FLASHES = 12
const zAxis = new Vector3(0, 0, 1)

/** Renders incoming tank shells as hot streaks plus a short impact flash. */
export function makeEnemyShellView() {
  const group = new Group()

  const streakMaterial = new MeshBasicMaterial({
    color: 0xffb066,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  streakMaterial.color.setRGB(4.4, 1.9, 0.55)
  const streaks = new InstancedMesh(new BoxGeometry(1, 1, 1), streakMaterial, MAX_SHELLS)
  streaks.instanceMatrix.setUsage(DynamicDrawUsage)
  streaks.count = 0
  streaks.frustumCulled = false
  streaks.renderOrder = 4
  group.add(streaks)

  type Flash = {
    mesh: Mesh<SphereGeometry, MeshBasicMaterial>
    life: number
    max: number
    size: number
  }
  const flashGeometry = new SphereGeometry(1, 10, 8)
  const flashes: Flash[] = []
  for (let i = 0; i < MAX_FLASHES; i++) {
    const material = new MeshBasicMaterial({
      color: 0xffa24a,
      toneMapped: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    const mesh = new Mesh(flashGeometry, material)
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.renderOrder = 5
    group.add(mesh)
    flashes.push({ mesh, life: 0, max: 0.42, size: 1 })
  }
  let nextFlash = 0
  const dummy = new Object3D()
  const dir = new Vector3()

  const update = (shells: readonly EnemyShell[], dt: number) => {
    const step = Math.max(0, dt)
    for (const flash of flashes) {
      if (flash.life <= 0) continue
      flash.life = Math.max(0, flash.life - step)
      if (flash.life <= 0) {
        flash.mesh.visible = false
        continue
      }
      const k = flash.life / flash.max
      flash.mesh.scale.setScalar(flash.size * (1.35 - k * 0.85))
      flash.mesh.material.opacity = k * 0.92
    }

    const count = Math.min(MAX_SHELLS, shells.length)
    const offset = shells.length - count
    for (let i = 0; i < count; i++) {
      const shell = shells[offset + i]
      const u = Math.max(0, Math.min(1, shell.age / Math.max(0.01, shell.travel)))
      const x = shell.fromX + (shell.aimX - shell.fromX) * u
      const y = shell.fromY + (shell.aimY - shell.fromY) * u
      const z = shell.fromZ + (shell.aimZ - shell.fromZ) * u
      dir.set(shell.aimX - shell.fromX, shell.aimY - shell.fromY, shell.aimZ - shell.fromZ)
      const distance = dir.length()
      if (distance > 0.001) dir.divideScalar(distance)
      else dir.set(0, 0, -1)
      const length = shell.heavy ? 11 : 8.5
      const width = shell.heavy ? 0.42 : 0.32
      dummy.position.set(
        x - dir.x * length * 0.5,
        y - dir.y * length * 0.5,
        z - dir.z * length * 0.5,
      )
      dummy.quaternion.setFromUnitVectors(zAxis, dir)
      dummy.scale.set(width, width, length)
      dummy.updateMatrix()
      streaks.setMatrixAt(i, dummy.matrix)
    }
    streaks.count = count
    streaks.instanceMatrix.needsUpdate = true
  }

  const impact = (x: number, y: number, z: number, heavy = false) => {
    const flash = flashes[nextFlash++ % flashes.length]
    flash.life = flash.max
    flash.size = heavy ? 3.4 : 2.6
    flash.mesh.position.set(x, y, z)
    flash.mesh.material.color.setHex(0xffa24a)
    flash.mesh.material.opacity = 0.92
    flash.mesh.scale.setScalar(flash.size)
    flash.mesh.visible = true
  }

  const clear = () => {
    streaks.count = 0
    for (const flash of flashes) {
      flash.life = 0
      flash.mesh.visible = false
    }
  }

  return { group, update, impact, clear }
}
