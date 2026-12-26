import {
  CanvasTexture,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three'
import type { Helicopter } from '../simulation/helicopter.ts'
import { helicopterSpecs, type HelicopterModelId } from '../simulation/models.ts'
import { clamp, damp } from '../simulation/math.ts'
import type { World } from '../render/world.ts'
import { Yard } from '../boat/yard.ts'
import common from '../render/common.glsl?raw'
import finish from './finish.glsl?raw'
import disc from './disc.glsl?raw'
import { basketGeometry, cableGeometry, fuselage, rotorGeometry, tailRotorGeometry } from './model.ts'
import { variantBody, variantRotor, variantTailRotor } from './variants.ts'

// Shared with the survivors, which use the same weathered, wet-paint finish.
export function finishMaterial(world: World) {
  return new ShaderMaterial({
    uniforms: { ...world },
    vertexShader: `
      attribute vec3 albedo, surface;
      varying vec3 vTint, vFinish, vNormal, vWorld, vLocal, vAxis;
      void main() {
        vTint=albedo; vFinish=surface;
        vNormal=mat3(modelMatrix)*normal;
        vWorld=(modelMatrix*vec4(position,1.)).xyz;
        // Mesh space drives the paint texture, so spinning blades keep theirs.
        vLocal=position;
        vAxis=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader: common + finish,
  })
}

export function makeHelicopter(world: World, model: HelicopterModelId = 'rescue') {
  const spec = helicopterSpecs[model]
  const body = new Yard()
  if (model === 'rescue') fuselage(body)
  else variantBody(body, spec)
  const material = finishMaterial(world)
  const spin = { value: 1 }
  const blur = new ShaderMaterial({
    uniforms: { ...world, uSpin: spin },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    vertexShader: `
      varying vec3 vWorld;
      varying vec2 vRadial;
      void main() {
        vRadial = vec2(position.x + position.y, position.z);
        vWorld=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader: common + disc,
  })

  const hull = new Group()
  const fuselageMesh = new Mesh(body.finish(), material)
  const flat = new CircleGeometry(1, 56).rotateX(-Math.PI / 2)
  const upright = new CircleGeometry(1, 32).rotateY(Math.PI / 2)
  const rotors: { mesh: Mesh; blur: Mesh; speed: number }[] = []
  const addRotor = (hub: { x: number; y: number; z: number }, radius: number, speed: number, geometry = variantRotor(spec, speed < 0)) => {
    const rotor = new Mesh(geometry, material)
    rotor.position.set(hub.x, hub.y, hub.z)
    const rotorBlur = new Mesh(flat, blur)
    rotorBlur.position.copy(rotor.position)
    rotorBlur.scale.set(radius, 1, radius)
    rotorBlur.renderOrder = 2
    rotors.push({ mesh: rotor, blur: rotorBlur, speed })
    hull.add(rotor, rotorBlur)
  }
  if (model === 'rescue') addRotor(spec.hub, spec.rotorRadius, 1, rotorGeometry())
  else {
    addRotor(spec.hub, spec.rotorRadius, 1)
    if (spec.coaxial && spec.upperHub) addRotor(spec.upperHub, spec.rotorRadius, -1)
  }
  let tail: Mesh | undefined
  let tailBlur: Mesh | undefined
  if (spec.tailRotorRadius > 0 && spec.tailBlades > 0) {
    tail = new Mesh(model === 'rescue' ? tailRotorGeometry() : variantTailRotor(spec), material)
    tail.position.set(spec.tailHub.x, spec.tailHub.y, spec.tailHub.z)
    tailBlur = new Mesh(upright, blur)
    tailBlur.position.copy(tail.position)
    tailBlur.scale.set(1, spec.tailRotorRadius, spec.tailRotorRadius)
    tailBlur.renderOrder = 2
    hull.add(tail, tailBlur)
  }
  hull.add(fuselageMesh)
  const decals: Mesh[] = []
  let decalTexture: CanvasTexture | undefined
  if (model === 'mh60r') {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 256
    const ctx = canvas.getContext('2d')!
    ctx.font = 'bold 116px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 14
    ctx.strokeStyle = '#17232b'
    ctx.strokeText('Azmi Coast Guard', 512, 128)
    ctx.fillStyle = '#ffffff'
    ctx.fillText('Azmi Coast Guard', 512, 128)
    decalTexture = new CanvasTexture(canvas)
    for (const side of [-1, 1]) {
      const decal = new Mesh(
        new PlaneGeometry(2.7, 0.66),
        new MeshBasicMaterial({ map: decalTexture, transparent: true, side: DoubleSide, depthWrite: false }),
      )
      decal.position.set(side * 1.08, 1.72, -0.05)
      decal.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2
      hull.add(decal)
      decals.push(decal)
    }
  }

  // The hoist hangs in world space, so it lives beside the airframe group.
  const hoist = new Group()
  const cable = new Mesh(cableGeometry(), material)
  const basket = new Mesh(basketGeometry(), material)
  cable.frustumCulled = basket.frustumCulled = false
  hoist.add(cable, basket)
  hoist.visible = false

  const object = new Group()
  object.add(hull, hoist)

  const anchor = new Vector3()
  const down = new Vector3(0, -1, 0)
  const aim = new Vector3()
  const swing = { x: 0, z: 0 }
  const yaw = new Quaternion()

  return {
    object,
    /** Airframe only; the rescue hoist hangs separately so POV can hide the hull. */
    hull,
    dispose() {
      for (const decal of decals) {
        decal.geometry.dispose()
        ;(decal.material as MeshBasicMaterial).dispose()
      }
      decalTexture?.dispose()
    },
    update(heli: Helicopter, dt: number) {
      hull.position.copy(heli.position)
      hull.quaternion.copy(heli.attitude)
      for (const r of rotors) {
        r.mesh.rotation.y = heli.rotorAngle * r.speed
        r.blur.visible = heli.rotor > 0.02
      }
      if (tail) tail.rotation.x = heli.tailAngle
      if (tailBlur) tailBlur.visible = heli.rotor > 0.02
      spin.value = heli.rotor
      const length = heli.hoist
      hoist.visible = length > 0.02
      if (!hoist.visible) {
        swing.x = swing.z = 0
        return
      }
      const w = spec.winch
      heli.local(anchor, w.x, w.y, w.z)
      // Air drag trails the basket behind the aircraft's ground track.
      const lag = 0.02 * Math.min(length, 26)
      const reach = 0.45 * length
      swing.x = damp(swing.x, clamp(-heli.course.x * lag, -reach, reach), 1.7, dt)
      swing.z = damp(swing.z, clamp(-heli.course.z * lag, -reach, reach), 1.7, dt)
      const horizontal = Math.min(Math.hypot(swing.x, swing.z), length * 0.999)
      const drop = Math.sqrt(length * length - horizontal * horizontal)
      aim.set(swing.x, -drop, swing.z).normalize()
      cable.position.copy(anchor)
      cable.quaternion.setFromUnitVectors(down, aim)
      cable.scale.set(1, length, 1)
      basket.position.copy(anchor).addScaledVector(aim, length)
      basket.quaternion.copy(yaw.setFromAxisAngle(down.clone().negate(), heli.heading))
    },
  }
}
