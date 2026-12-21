/** Rendering limits tuned to keep the scene responsive across desktop and touch devices. */
export interface RenderQuality {
  maxPixelRatio: number
  pixelBudget: number
  samples: number
  anisotropy: number
}

export interface RenderSize {
  width: number
  height: number
  scale: number
}

export function renderQuality(compact: boolean): RenderQuality {
  return compact
    ? { maxPixelRatio: 1.25, pixelBudget: 1.31e6, samples: 0, anisotropy: 2 }
    : { maxPixelRatio: 1.75, pixelBudget: 2.53e6, samples: 2, anisotropy: 4 }
}

export function renderSize(
  width: number,
  height: number,
  devicePixelRatio: number,
  quality: RenderQuality,
): RenderSize {
  const w = Math.max(1, width)
  const h = Math.max(1, height)
  const dpr = Number.isFinite(devicePixelRatio) ? Math.max(1, devicePixelRatio) : 1
  const scale = Math.min(
    dpr,
    quality.maxPixelRatio,
    Math.sqrt(quality.pixelBudget / (w * h)),
  )
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scale,
  }
}
