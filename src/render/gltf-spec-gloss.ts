import { Color, LinearSRGBColorSpace, MeshStandardMaterial, SRGBColorSpace } from 'three'
import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js'

// Three.js no longer ships the legacy spec/gloss extension, but several
// supplied GLBs (the pterosaur, the replacement zombie and Spinosaurus) still
// store their diffuse texture and tint there.
export class SpecGlossMaterialPlugin implements GLTFLoaderPlugin {
  readonly name = 'KHR_materials_pbrSpecularGlossiness'
  private readonly parser: GLTFParser

  constructor(parser: GLTFParser) {
    this.parser = parser
  }

  getMaterialType(materialIndex: number) {
    const material = this.parser.json.materials?.[materialIndex]
    return material?.extensions?.[this.name] ? MeshStandardMaterial : null
  }

  extendMaterialParams(materialIndex: number, materialParams: Record<string, unknown>) {
    const material = this.parser.json.materials?.[materialIndex]
    const extension = material?.extensions?.[this.name]
    if (!extension) return Promise.resolve()
    const diffuse = extension.diffuseFactor
    if (Array.isArray(diffuse)) {
      materialParams.color = new Color().setRGB(
        diffuse[0],
        diffuse[1],
        diffuse[2],
        LinearSRGBColorSpace,
      )
      materialParams.opacity = diffuse[3] ?? 1
    }
    const pending: Promise<unknown>[] = []
    if (extension.diffuseTexture) {
      pending.push(
        this.parser.assignTexture(materialParams, 'map', extension.diffuseTexture, SRGBColorSpace),
      )
    }
    return Promise.all(pending)
  }
}
