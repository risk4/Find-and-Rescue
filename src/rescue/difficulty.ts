export type Difficulty = 'relaxed' | 'standard' | 'extreme'

export const difficultySettings: Record<Difficulty, {
  sharkInterval: number
  sharkCap: number
  pterosaurInterval: number
  pterosaurCap: number
  spinosaurusInterval: number
  spinosaurusCap: number
  eelInterval: number
  eelCap: number
  predatorDamage: number
}> = {
  relaxed: { sharkInterval: 210, sharkCap: 2, pterosaurInterval: 180, pterosaurCap: 2, spinosaurusInterval: 240, spinosaurusCap: 1, eelInterval: 180, eelCap: 2, predatorDamage: 0.78 },
  standard: { sharkInterval: 150, sharkCap: 5, pterosaurInterval: 120, pterosaurCap: 4, spinosaurusInterval: 180, spinosaurusCap: 3, eelInterval: 110, eelCap: 4, predatorDamage: 1 },
  extreme: { sharkInterval: 95, sharkCap: 7, pterosaurInterval: 80, pterosaurCap: 6, spinosaurusInterval: 110, spinosaurusCap: 4, eelInterval: 70, eelCap: 5, predatorDamage: 1.25 },
}
