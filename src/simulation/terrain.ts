function smoothstep(edge0: number, edge1: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * Deterministic forest elevation. The trail corridor stays level so the 2D
 * vehicle handling and the road mesh remain aligned, while the forest floor
 * rolls gently on either side and rises into distant ridges.
 */
export function groundHeight(x: number, z: number) {
  const side = smoothstep(7, 70, Math.abs(x))
  const rolling =
    2.4 * Math.sin(x * 0.044 + z * 0.017) +
    1.7 * Math.sin(z * 0.063 - x * 0.021 + 1.4) +
    0.9 * Math.sin((x - z) * 0.11)
  const ridge = smoothstep(160, 760, Math.hypot(x, z)) * side * (12 + 4 * Math.sin(x * 0.01) * Math.cos(z * 0.008))
  return side * rolling + ridge
}
