function seededRand(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function drawTreeCrown(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  dark: string,
  mid: string,
  lit: string,
) {
  ctx.fillStyle = dark
  ctx.beginPath()
  ctx.arc(x, y + r * 0.14, r * 0.96, 0, Math.PI * 2)
  ctx.arc(x - r * 0.54, y + r * 0.25, r * 0.7, 0, Math.PI * 2)
  ctx.arc(x + r * 0.54, y + r * 0.25, r * 0.68, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = mid
  ctx.beginPath()
  ctx.arc(x - r * 0.08, y - r * 0.06, r * 0.82, 0, Math.PI * 2)
  ctx.arc(x - r * 0.45, y + r * 0.08, r * 0.56, 0, Math.PI * 2)
  ctx.arc(x + r * 0.42, y + r * 0.09, r * 0.54, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = lit
  ctx.beginPath()
  ctx.arc(x - r * 0.24, y - r * 0.3, r * 0.48, 0, Math.PI * 2)
  ctx.fill()
}

export function drawEnvironmentThumb(canvas: HTMLCanvasElement, kind: 'sea' | 'forest') {
  const w = 320
  const h = 160
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  if (kind === 'sea') {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62)
    sky.addColorStop(0, '#2564aa')
    sky.addColorStop(0.6, '#6ca9dc')
    sky.addColorStop(1, '#cbe3f5')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)

    for (const [cx, cy, rx] of [
      [75, 36, 56],
      [185, 26, 72],
      [260, 44, 52],
    ]) {
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx)
      cg.addColorStop(0, 'rgba(255, 255, 255, 0.62)')
      cg.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = cg
      ctx.beginPath()
      ctx.ellipse(cx, cy, rx, rx * 0.34, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.fillStyle = '#335975'
    ctx.beginPath()
    ctx.moveTo(0, h * 0.54)
    ctx.quadraticCurveTo(44, h * 0.36, 98, h * 0.55)
    ctx.lineTo(0, h * 0.58)
    ctx.fill()

    const sea = ctx.createLinearGradient(0, h * 0.52, 0, h)
    sea.addColorStop(0, '#1e6b9c')
    sea.addColorStop(0.55, '#0e456e')
    sea.addColorStop(1, '#072742')
    ctx.fillStyle = sea
    ctx.fillRect(0, h * 0.52, w, h * 0.48)

    ctx.strokeStyle = 'rgba(212, 240, 255, 0.45)'
    ctx.lineWidth = 2
    for (let i = 0; i < 6; i++) {
      const y = h * 0.6 + i * 11
      ctx.beginPath()
      ctx.moveTo(12 + (i % 2) * 28, y)
      ctx.quadraticCurveTo(w * 0.45, y - 5, w - 18, y + 3)
      ctx.stroke()
    }
    return
  }

  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.55)
  sky.addColorStop(0, '#4f8564')
  sky.addColorStop(1, '#a9cfa6')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)

  const rand = seededRand(9142)
  for (const [baseY, dark, mid, lit] of [
    [h * 0.48, '#234424', '#2e592f', '#4a7f41'],
    [h * 0.66, '#1a381b', '#234b22', '#3a6f32'],
    [h * 0.86, '#102612', '#173718', '#2a5625'],
  ] as const) {
    ctx.fillStyle = dark
    ctx.fillRect(0, baseY, w, h - baseY)
    for (let x = 0; x <= w + 24; x += 22) {
      drawTreeCrown(ctx, x + (rand() - 0.5) * 12, baseY + (rand() - 0.5) * 18, 18 + rand() * 14, dark, mid, lit)
    }
  }
}
