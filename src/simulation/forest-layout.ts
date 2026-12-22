import { randomStream } from './math.ts'
import { groundHeight, streamCenterX, trailCenterX } from './terrain.ts'

export type TreeDetail = 'near' | 'far'

export interface TreeSpecies {
  preset: string
  /** Scale from the generator's unit-sized presets to real forest heights (roughly 17-21 m). */
  scale: number
  weight: number
  /** Trunk radius in metres at the reference scale. */
  trunk: number
}

export const forestSpecies: readonly TreeSpecies[] = [
  { preset: 'Oak Medium', scale: 0.3, weight: 0.27, trunk: 0.55 },
  { preset: 'Pine Medium', scale: 0.42, weight: 0.25, trunk: 0.4 },
  { preset: 'Aspen Medium', scale: 0.26, weight: 0.28, trunk: 0.32 },
  { preset: 'Ash Medium', scale: 0.26, weight: 0.2, trunk: 0.45 },
]

export interface TreePlacement {
  x: number
  y: number
  z: number
  preset: string
  variant: 0 | 1
  detail: TreeDetail
  shadow: boolean
  scale: number
  tiltX: number
  yaw: number
  tiltZ: number
  /** Brightness multiplier for the bark. */
  bark: number
  /** RGB multipliers for the foliage. */
  leaf: [number, number, number]
  /** Collision radius of the trunk. */
  radius: number
}

export interface BushPlacement {
  x: number
  y: number
  z: number
  scale: number
  yaw: number
  leaf: [number, number, number]
}

export interface RockPlacement {
  x: number
  y: number
  z: number
  sx: number
  sy: number
  sz: number
  rx: number
  ry: number
  rz: number
  shade: number
  /** Horizontal collision radius. */
  radius: number
  /** Boulders taller than a vehicle's ground clearance block it; small stones do not. */
  solid: boolean
}

/** A vertical cylinder vehicles and the camera cannot pass through. */
export interface Obstacle {
  x: number
  z: number
  r: number
  /** Height above the local ground; bullets pass over anything taller than this. Absent means unbounded. */
  h?: number
}

export interface ForestLayout {
  trees: TreePlacement[]
  bushes: BushPlacement[]
  rocks: RockPlacement[]
  obstacles: Obstacle[]
}

/** Bare trunk height in metres; above it the canopy is too thin to stop a bullet reliably. */
const TRUNK_HEIGHT = 9

type Band = {
  x0: number
  x1: number
  z0: number
  z1: number
  cell: number
  density: number
  detail: TreeDetail
  shadow: boolean
}

const bands: readonly Band[] = [
  // Keep the nearby corridor detailed, then extend the forest in a broad radius
  // so driving away from the trail does not expose an abrupt world edge.
  { x0: 12, x1: 48, z0: -520, z1: 520, cell: 10, density: 0.34, detail: 'near', shadow: true },
  { x0: 48, x1: 190, z0: -900, z1: 900, cell: 16, density: 0.16, detail: 'far', shadow: false },
  { x0: 190, x1: 650, z0: -1400, z1: 1400, cell: 24, density: 0.12, detail: 'far', shadow: false },
  { x0: 650, x1: 2200, z0: -2200, z1: 2200, cell: 40, density: 0.07, detail: 'far', shadow: false }
]

/**
 * Deterministic placement of every tree, bush and boulder. The renderer builds
 * its meshes from this list and the physics builds its collision field from the
 * same list, so a vehicle can never drive through something it can see.
 */
export function generateForestLayout(seed = 0x51f0e57, compact = false): ForestLayout {
  const rand = randomStream(seed)
  const densityScale = compact ? 0.42 : 1
  const totalWeight = forestSpecies.reduce((sum, s) => sum + s.weight, 0)
  const pickSpecies = () => {
    let roll = rand() * totalWeight
    for (const s of forestSpecies) {
      roll -= s.weight
      if (roll <= 0) return s
    }
    return forestSpecies[forestSpecies.length - 1]
  }

  const trees: TreePlacement[] = []
  const obstacles: Obstacle[] = []
  for (const band of bands) {
    for (const side of [-1, 1]) {
      for (let z = band.z0; z <= band.z1; z += band.cell) {
        for (let x = band.x0; x <= band.x1; x += band.cell) {
          const pz = z + (rand() - 0.5) * band.cell * 0.92
          const px = trailCenterX(pz) + (x + (rand() - 0.5) * band.cell * 0.92) * side
          if (rand() > band.density * densityScale) continue
          if (Math.abs(px - streamCenterX(pz)) < 4.2) continue
          const chosen = pickSpecies()
          const variant = rand() < 0.5 ? 0 : 1
          const scale = chosen.scale * (0.86 + rand() * 0.34)
          const tiltX = (rand() - 0.5) * 0.05
          const yaw = rand() * Math.PI * 2
          const tiltZ = (rand() - 0.5) * 0.05
          const bark = 0.86 + rand() * 0.14
          const leafShade = 0.82 + rand() * 0.2
          const leaf: [number, number, number] = [
            leafShade * (0.92 + rand() * 0.12),
            leafShade,
            leafShade * 0.88,
          ]
          const radius = chosen.trunk * (scale / chosen.scale)
          const y = groundHeight(px, pz)
          trees.push({
            x: px,
            y,
            z: pz,
            preset: chosen.preset,
            variant,
            detail: band.detail,
            shadow: band.shadow,
            scale,
            tiltX,
            yaw,
            tiltZ,
            bark,
            leaf,
            radius,
          })
          obstacles.push({ x: px, z: pz, r: radius, h: TRUNK_HEIGHT })
        }
      }
    }
  }

  // Low shrubs fill the trail edges; vehicles push straight through them
  // without disappearing inside the foliage.
  const bushes: BushPlacement[] = []
  const bushCount = Math.round((compact ? 26 : 62) * densityScale)
  for (let i = 0; i < bushCount; i++) {
    const side = rand() > 0.5 ? 1 : -1
    const pz = -520 + rand() * 1040
    const px = trailCenterX(pz) + side * (8.5 + rand() * 30)
    if (Math.abs(px - streamCenterX(pz)) < 3.6) continue
    const shade = 0.78 + rand() * 0.2
    bushes.push({
      x: px,
      y: groundHeight(px, pz),
      z: pz,
      scale: 0.065 + rand() * 0.05,
      yaw: rand() * Math.PI * 2,
      leaf: [shade * 0.9, shade, shade * 0.82],
    })
  }

  // Scattered boulders along the verges and creek banks.
  const rocks: RockPlacement[] = []
  const rockCount = compact ? 55 : 135
  for (let i = 0; i < rockCount; i++) {
    const pz = -480 + rand() * 960
    const alongStream = i % 3 === 0
    const side = rand() > 0.5 ? 1 : -1
    const size = alongStream ? 0.45 + rand() * 1.1 : 0.35 + rand() * 1.25
    const px = alongStream
      ? streamCenterX(pz) + side * (2.6 + rand() * 2.2)
      : trailCenterX(pz) + side * (6.5 + rand() * 46)
    const sx = size
    const sy = size * (0.55 + rand() * 0.5)
    const sz = size * (0.7 + rand() * 0.6)
    const y = groundHeight(px, pz) + size * 0.22
    const rx = rand() * Math.PI
    const ry = rand() * Math.PI
    const rz = rand() * Math.PI
    const shade = 0.72 + rand() * 0.35
    const radius = 0.5 * (sx + sz) * 0.85
    const solid = size * 0.22 + sy > 0.65
    rocks.push({ x: px, y, z: pz, sx, sy, sz, rx, ry, rz, shade, radius, solid })
    if (solid) obstacles.push({ x: px, z: pz, r: radius, h: size * 0.22 + sy })
  }

  return { trees, bushes, rocks, obstacles }
}

/** Uniform grid over circular obstacles for cheap collision and line-of-sight queries. */
export class ObstacleField {
  private readonly cells = new Map<number, Obstacle[]>()
  private maxRadius = 0
  readonly cell: number

  constructor(obstacles: Iterable<Obstacle> = [], cell = 12) {
    this.cell = cell
    for (const obstacle of obstacles) this.add(obstacle)
  }

  private key(ix: number, iz: number) {
    return (ix + 8192) * 16384 + (iz + 8192)
  }

  add(obstacle: Obstacle) {
    const ix = Math.floor(obstacle.x / this.cell)
    const iz = Math.floor(obstacle.z / this.cell)
    const key = this.key(ix, iz)
    const bucket = this.cells.get(key)
    if (bucket) bucket.push(obstacle)
    else this.cells.set(key, [obstacle])
    this.maxRadius = Math.max(this.maxRadius, obstacle.r)
  }

  /** Visits every obstacle whose circle may overlap the disc centred on (x, z). */
  near(x: number, z: number, radius: number, visit: (obstacle: Obstacle) => void) {
    const reach = radius + this.maxRadius
    const x0 = Math.floor((x - reach) / this.cell)
    const x1 = Math.floor((x + reach) / this.cell)
    const z0 = Math.floor((z - reach) / this.cell)
    const z1 = Math.floor((z + reach) / this.cell)
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const bucket = this.cells.get(this.key(ix, iz))
        if (bucket) for (const obstacle of bucket) visit(obstacle)
      }
    }
  }

  /** True when a disc of the given radius at (x, z) touches any obstacle. */
  blocked(x: number, z: number, radius = 0) {
    let hit = false
    this.near(x, z, radius, (o) => {
      if (Math.hypot(x - o.x, z - o.z) < o.r + radius) hit = true
    })
    return hit
  }

  /**
   * Fraction (0..1) along the 3D segment a→b where a round first meets a trunk
   * or boulder, or -1 when it passes clear. Rounds fly over low rocks and under
   * nothing: each obstacle only counts up to its own height above the ground.
   */
  strike(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    ground: (x: number, z: number) => number,
  ) {
    const length = Math.hypot(bx - ax, by - ay, bz - az)
    const steps = Math.max(1, Math.ceil(length / 0.5))
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const x = ax + (bx - ax) * t
      const y = ay + (by - ay) * t
      const z = az + (bz - az) * t
      let hit = false
      this.near(x, z, 0, (o) => {
        if (hit || Math.hypot(x - o.x, z - o.z) >= o.r) return
        const floor = ground(o.x, o.z)
        if (y >= floor - 0.5 && y <= floor + (o.h ?? Infinity)) hit = true
      })
      if (hit) return t
    }
    return -1
  }

  /**
   * Fraction (0..1) of the segment a→b that can be travelled by a disc of the
   * given radius before touching an obstacle. 1 means the view is clear.
   */
  clearFraction(ax: number, az: number, bx: number, bz: number, radius = 0) {
    const length = Math.hypot(bx - ax, bz - az)
    if (length < 1e-6) return 1
    const steps = Math.max(1, Math.ceil(length / 0.6))
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      if (this.blocked(ax + (bx - ax) * t, az + (bz - az) * t, radius)) return (i - 1) / steps
    }
    return 1
  }
}

export function makeObstacleField(layout: Pick<ForestLayout, 'obstacles'>) {
  return new ObstacleField(layout.obstacles)
}
