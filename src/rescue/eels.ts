import type { Sea } from '../ocean/spectrum.ts'
import type { TracerTarget } from '../simulation/guns.ts'
import { randomStream, TAU } from '../simulation/math.ts'

export type EelStyle = 'monster' | 'realistic'
export type EelState = 'swim' | 'attack' | 'retreat' | 'dead' | 'gone'
export type EelObserver = { kind: 'boat' | 'helicopter'; x: number; z: number }
export type EelEvent =
  | { type: 'threat'; eel: number }
  | { type: 'attack'; eel: number; target: 'boat' | 'helicopter'; x: number; z: number }
  | { type: 'wounded'; eel: number; health: number }
  | { type: 'killed'; eel: number }

export interface Eel {
  readonly kind: 'eel'
  readonly id: number
  x: number; z: number; vx: number; vz: number; heading: number
  speed: number; state: EelState; stateTime: number; health: number; deadTime: number; hitFlash: number
}

const HEALTH = 14
const PARTS = [
  { x: 0, y: 0.12, z: -0.65, r: 0.92 },
  { x: 0, y: 0.08, z: 1.3, r: 0.78 },
  { x: 0, y: 0.02, z: 3.8, r: 0.67 },
  { x: 0, y: -0.02, z: 6.3, r: 0.52 },
  { x: 0, y: -0.02, z: 9.0, r: 0.36 },
  { x: 0, y: 0, z: 12.5, r: 0.18 },
]

/** Large sea eels hunt only the active boat or helicopter; victims are never considered. */
export class Eels {
  readonly eels: Eel[] = []
  readonly style: EelStyle
  private readonly rand: () => number
  private readonly targetList: TracerTarget[] = []
  private clock = 0

  constructor(seed: number, count = 1, style: EelStyle = 'monster') {
    this.style = style
    this.rand = randomStream(seed)
    for (let i = 0; i < count; i++) {
      const a = this.rand() * TAU
      const radius = 145 + this.rand() * 90
      this.eels.push({ kind: 'eel', id: i, x: Math.sin(a) * radius, z: -Math.cos(a) * radius,
        vx: 0, vz: 0, heading: a + Math.PI, speed: 4, state: 'swim', stateTime: 0,
        health: HEALTH, deadTime: 0, hitFlash: 0 })
    }
  }

  get targets(): readonly TracerTarget[] { return this.targetList }
  get threatCount() { return this.eels.filter(e => e.state === 'attack').length }
  get activeCount() { return this.eels.filter(e => !['dead', 'gone'].includes(e.state)).length }

  update(dt: number, observer: EelObserver, sea: Pick<Sea, 'height'>): EelEvent[] {
    const events: EelEvent[] = []
    this.clock += Math.max(0, dt)
    for (const eel of this.eels) {
      eel.hitFlash = Math.max(0, eel.hitFlash - dt)
      if (eel.state === 'gone') continue
      if (eel.state === 'dead') {
        eel.deadTime += dt
        if (eel.deadTime >= 5) eel.state = 'gone'
        continue
      }
      if (dt > 0) {
        eel.stateTime += dt
        const dx = observer.x - eel.x, dz = observer.z - eel.z
        const distance = Math.hypot(dx, dz)
        if (eel.state === 'swim' && distance < 72) {
          eel.state = 'attack'; eel.stateTime = 0; events.push({ type: 'threat', eel: eel.id })
        }
        if (eel.state === 'attack' && distance < 6) {
          events.push({ type: 'attack', eel: eel.id, target: observer.kind, x: eel.x, z: eel.z })
          eel.state = 'retreat'; eel.stateTime = 0
        }
        if (eel.state === 'retreat' && eel.stateTime > 4) { eel.state = 'swim'; eel.stateTime = 0 }
        const targetHeading = eel.state === 'retreat'
          ? Math.atan2(-dx, dz) : Math.atan2(dx, -dz)
        const delta = Math.atan2(Math.sin(targetHeading - eel.heading), Math.cos(targetHeading - eel.heading))
        eel.heading += delta * Math.min(1, dt * (eel.state === 'attack' ? 1.5 : 0.55))
        eel.speed += ((eel.state === 'attack' ? 12 : eel.state === 'retreat' ? 5 : 3.6) - eel.speed) * Math.min(1, dt)
        const ox = eel.x, oz = eel.z
        eel.x += Math.sin(eel.heading) * eel.speed * dt
        eel.z -= Math.cos(eel.heading) * eel.speed * dt
        eel.vx = (eel.x - ox) / dt; eel.vz = (eel.z - oz) / dt
      }
    }
    this.targetList.length = 0
    for (const eel of this.eels) {
      if (eel.state === 'dead' || eel.state === 'gone') continue
      const baseY = sea.height(eel.x, eel.z) - 0.05
      const s = Math.sin(eel.heading), c = Math.cos(eel.heading)
      for (const p of PARTS) this.targetList.push({ kind: 'eel', id: eel.id,
        x: eel.x + p.x * c - p.z * s, y: baseY + p.y, z: eel.z + p.x * s + p.z * c, radius: p.r })
    }
    return events
  }

  isAlive(id: number) { const eel = this.eels.find(e => e.id === id); return !!eel && !['dead', 'gone', 'retreat'].includes(eel.state) }

  hit(id: number, damage = 1): EelEvent | null {
    const eel = this.eels.find(e => e.id === id)
    if (!eel || ['dead', 'gone', 'retreat'].includes(eel.state)) return null
    eel.health = Math.max(0, eel.health - damage); eel.hitFlash = 0.42
    if (eel.health === 0) {
      eel.state = 'dead'; eel.deadTime = 0; eel.speed = 0; eel.vx = 0; eel.vz = 0
      for (let i = this.targetList.length - 1; i >= 0; i--) if (this.targetList[i].id === id) this.targetList.splice(i, 1)
      return { type: 'killed', eel: id }
    }
    return { type: 'wounded', eel: id, health: eel.health }
  }
}
