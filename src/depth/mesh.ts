import { BufferGeometry, Float32BufferAttribute } from 'three'

type Point = [number, number, number]
type Patch = (u: number, v: number) => Point

// A parametric surface builder. Keep separate UV islands for each anatomical
// part or piece of masonry while submitting one indexed mesh to the renderer.
export class Surface {
  private vertices: number[] = []
  private coords: number[] = []
  private indices: number[] = []
  private tags: number[] = []

  patch(m: number, n: number, tag: number, point: Patch) {
    const offset = this.vertices.length / 3
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= m; i++) {
        const u = i / m,
          v = j / n
        const [x, y, z] = point(u, v)
        this.vertices.push(x, y, z)
        this.coords.push(u, v)
        this.tags.push(tag)
        if (i === m || j === n) continue
        const a = offset + i + j * (m + 1)
        const b = a + m + 1
        this.indices.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
  }

  geometry() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.vertices, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.coords, 2))
    g.setAttribute('part', new Float32BufferAttribute(this.tags, 1))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
}
