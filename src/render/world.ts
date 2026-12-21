import {
  BufferGeometry,
  Camera,
  ClampToEdgeWrapping,
  Float32BufferAttribute,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  TextureLoader,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import skyUrl from '../textures/sky.jpg'
import sprayUrl from '../textures/spray.jpg'
import foamUrl from '../textures/foam.jpg'
import steelUrl from '../textures/metal.jpg'
import type { Helicopter } from '../simulation/helicopter.ts'
import type { Vessel } from '../simulation/vessel.ts'

export async function loadMaps(maxAnisotropy = 4) {
  const loader = new TextureLoader()
  const [sky, spray, foam, steel] = await Promise.all(
    [skyUrl, sprayUrl, foamUrl, steelUrl].map((url) => loader.loadAsync(url)),
  )
  sky.wrapS = sky.wrapT = ClampToEdgeWrapping
  for (const map of [foam, steel]) {
    map.wrapS = map.wrapT = RepeatWrapping
    map.anisotropy = Math.max(1, Math.min(4, maxAnisotropy))
  }
  return { sky, spray, foam, steel }
}

export function worldUniforms(maps: Awaited<ReturnType<typeof loadMaps>>) {
  return {
    uTime: { value: 0 },
    // 1 while the boat is the player's craft, 0 for the helicopter.
    uCraft: { value: 1 },
    uFlash: { value: 0 },
    uStorm: { value: 0 },
    uClear: { value: 0 },
    uRain: { value: 1 },
    uExposure: { value: 1 },
    uLight: { value: new Vector3(-0.18, 0.21, -1).normalize() },
    uBolt: { value: new Vector3() },
    uHull: { value: new Vector3() },
    uStern: { value: new Vector3() },
    uAxis: { value: new Vector4() },
    uWave: { value: new Vector4() },
    uRidge: { value: new Vector4() },
    uWhale: { value: null as Texture | null },
    uJellies: { value: null as Texture | null },
    uRuins: { value: null as Texture | null },
    uEncounter: { value: new Vector4() },
    uDeckL: { value: new Vector3() },
    uDeckR: { value: new Vector3() },
    uCabin: { value: new Vector3() },
    uSearch: { value: new Vector3() },
    uForward: { value: new Vector3() },
    uSky: { value: maps.sky },
    uSpray: { value: maps.spray },
    uFoam: { value: maps.foam },
    uSteel: { value: maps.steel },
    uSize: { value: new Vector2() },
  }
}
export type World = ReturnType<typeof worldUniforms>

export function placeLights(w: World, boat: Vessel) {
  const lights = boat.spec.lights
  w.uHull.value.copy(boat.position)
  w.uAxis.value.set(Math.cos(boat.heading), Math.sin(boat.heading), boat.speed, boat.impact)
  boat.local(w.uStern.value, ...lights.stern)
  boat.local(w.uDeckL.value, ...lights.deckL)
  boat.local(w.uDeckR.value, ...lights.deckR)
  boat.local(w.uCabin.value, ...lights.cabin)
  boat.local(w.uSearch.value, ...lights.search)
  w.uForward.value
    .set(...boat.spec.forward)
    .normalize()
    .applyQuaternion(boat.attitude)
}

export function placeHelicopterLights(w: World, heli: Helicopter) {
  const lights = heli.spec.lights
  // Hull effects on the water (bow wave, parted sea) are off; the wash is
  // stamped on the surface directly beneath the rotor.
  w.uHull.value.set(heli.position.x, heli.waterLevel, heli.position.z)
  w.uAxis.value.set(Math.cos(heli.heading), Math.sin(heli.heading), heli.washSpeed, 0)
  w.uStern.value.set(heli.position.x, heli.waterLevel, heli.position.z)
  heli.local(w.uDeckL.value, ...lights.deckL)
  heli.local(w.uDeckR.value, ...lights.deckR)
  heli.local(w.uCabin.value, ...lights.cabin)
  heli.local(w.uSearch.value, ...lights.search)
  w.uForward.value.set(...lights.forward).normalize().applyQuaternion(heli.attitude)
}

export const clipCamera = new Camera()
const screen = new BufferGeometry()
screen.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
export function fullScreen(fragment: string, uniforms: ShaderMaterial['uniforms']) {
  const mesh = new Mesh(
    screen,
    new ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = position.xy * .5 + .5;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
      fragmentShader: 'varying vec2 vUv;\n' + fragment,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}
