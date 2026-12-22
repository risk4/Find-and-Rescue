import {
  HalfFloatType,
  Mesh,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Scene,
  type PerspectiveCamera,
} from 'three'
import { clipCamera, fullScreen, type World } from './world.ts'
import film from './film.glsl?raw'

const blur = `
uniform sampler2D source;
uniform vec2 size;
uniform float cut;
void main() {
  vec2 d = .84/size;
  vec3 c = texture2D(source,vUv+d).rgb + texture2D(source,vUv-d).rgb +
           texture2D(source,vUv+vec2(d.x,-d.y)).rgb + texture2D(source,vUv+vec2(-d.x,d.y)).rgb;
  c = min(c*.25,vec3(12.));
  float power = max(max(c.r,c.g),c.b);
  c *= mix(1.,smoothstep(.32,1.48,power),cut);
  gl_FragColor = vec4(c,1.);
}`
export class Lens {
  private renderer: WebGLRenderer
  private world: World
  private frame: WebGLRenderTarget
  private pyramid: WebGLRenderTarget[]
  private bloom: Mesh<import('three').BufferGeometry, ShaderMaterial>
  private final: Mesh
  private wet = { value: 0 }
  private iris = { value: 1 }
  private sunShaft = { value: 0 }
  private sunScreen = { value: new Vector3(0.5, 0.7, 0) }
  private sunWorld = new Vector3()
  private camForward = new Vector3()
  private shadow = 0

  constructor(renderer: WebGLRenderer, world: World, hdr: boolean, samples = 2) {
    this.renderer = renderer
    this.world = world
    const type = hdr ? HalfFloatType : UnsignedByteType
    this.frame = new WebGLRenderTarget(1, 1, {
      type,
      depthBuffer: true,
      samples: Math.max(0, Math.min(samples, renderer.capabilities.maxSamples)),
    })
    this.pyramid = Array.from(
      { length: 5 },
      () => new WebGLRenderTarget(1, 1, { type, depthBuffer: false }),
    )
    this.bloom = fullScreen(blur, {
      source: { value: null },
      size: { value: new Vector2() },
      cut: { value: 0 },
    })
    this.final = fullScreen(film, {
      ...world,
      frame: { value: this.frame.texture },
      tight: { value: this.pyramid[1].texture },
      broad: { value: this.pyramid[3].texture },
      halo: { value: this.pyramid[4].texture },
      uIris: this.iris,
      uWet: this.wet,
      uSunShaft: this.sunShaft,
      uSunScreen: this.sunScreen,
    })
  }

  setSunShaft(strength: number, sunWorldDir?: Vector3, camera?: PerspectiveCamera) {
    if (strength <= 0.001 || !sunWorldDir || !camera) {
      this.sunShaft.value = 0
      return
    }
    this.camForward.set(0, 0, -1).applyQuaternion(camera.quaternion)
    const forwardDot = this.camForward.dot(sunWorldDir)
    const vis = Math.max(0, Math.min(1, (forwardDot + 0.25) / 0.8))
    if (vis <= 0.001) {
      this.sunShaft.value = 0
      return
    }
    this.sunWorld.copy(sunWorldDir).multiplyScalar(1000).add(camera.position).project(camera)
    this.sunScreen.value.set(
      this.sunWorld.x * 0.5 + 0.5,
      this.sunWorld.y * 0.5 + 0.5,
      vis * vis * (3 - 2 * vis),
    )
    this.sunShaft.value = strength
  }
  resize(w: number, h: number) {
    this.world.uSize.value.set(w, h)
    this.renderer.setSize(w, h, false)
    this.frame.setSize(w, h)
    for (const dest of this.pyramid) {
      w = Math.max(1, Math.round(w * 0.5))
      h = Math.max(1, Math.round(h * 0.5))
      dest.setSize(w, h)
    }
  }
  render(scene: Scene, camera: PerspectiveCamera, dt: number) {
    const { renderer, world } = this
    const flash = world.uFlash.value
    this.shadow = Math.max(flash, this.shadow * Math.exp(-dt * 2.32))
    this.iris.value = 1 / (1 + 0.265 * this.shadow)
    // Spray from a boarding wave wets the lens instantly; sustained weather
    // rain keeps a lighter film of beads on the glass until it clears.
    const rain = Math.min(1, Math.max(0, world.uRain.value))
    const shower = rain * (0.16 + 0.24 * Math.min(1, Math.max(0, world.uStorm.value)))
    this.wet.value = Math.max(
      world.uAxis.value.w,
      shower,
      this.wet.value * Math.exp(-dt * 0.65),
    )
    renderer.setRenderTarget(this.frame)
    renderer.render(scene, camera)
    const uniforms = this.bloom.material.uniforms
    let from = this.frame
    for (const dest of this.pyramid) {
      uniforms.size.value.set(from.width, from.height)
      uniforms.cut.value = from === this.frame ? 1 : 0
      uniforms.source.value = from.texture
      renderer.setRenderTarget(dest)
      renderer.render(this.bloom, clipCamera)
      from = dest
    }
    renderer.setRenderTarget(null)
    renderer.render(this.final, clipCamera)
  }
}
