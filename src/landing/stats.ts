export interface MissionRecord {
  mode: 'sea' | 'forest'
  outcome: 'success' | 'failed'
  durationSec: number
  saved: number
  kills: number
  vehicle: string
  at: number
}

export interface LandingStats {
  missions: number
  wins: number
  rescued: number
  kills: number
  bestForestSec: number
  records: MissionRecord[]
}

const STATS_KEY = 'panyabungan.rescue.stats.v1'

const defaultStats: LandingStats = {
  missions: 0,
  wins: 0,
  rescued: 0,
  kills: 0,
  bestForestSec: 0,
  records: [],
}

export function loadLandingStats(): LandingStats {
  try {
    const raw = localStorage.getItem(STATS_KEY)
    if (!raw) return { ...defaultStats, records: [] }
    const parsed = JSON.parse(raw) as Partial<LandingStats>
    return {
      missions: Math.max(0, Number(parsed.missions) || 0),
      wins: Math.max(0, Number(parsed.wins) || 0),
      rescued: Math.max(0, Number(parsed.rescued) || 0),
      kills: Math.max(0, Number(parsed.kills) || 0),
      bestForestSec: Math.max(0, Number(parsed.bestForestSec) || 0),
      records: Array.isArray(parsed.records) ? parsed.records.slice(0, 8) : [],
    }
  } catch {
    return { ...defaultStats, records: [] }
  }
}

export function recordMissionStat(record: Omit<MissionRecord, 'at'>): LandingStats {
  const stats = loadLandingStats()
  const entry: MissionRecord = { ...record, at: Date.now() }
  stats.missions += 1
  if (record.outcome === 'success') stats.wins += 1
  stats.rescued += Math.max(0, record.saved)
  stats.kills += Math.max(0, record.kills)
  if (record.mode === 'forest' && record.durationSec > stats.bestForestSec) {
    stats.bestForestSec = record.durationSec
  }
  stats.records = [entry, ...stats.records]
    .sort((a, b) => (b.outcome === 'success' ? 1 : 0) - (a.outcome === 'success' ? 1 : 0) || b.kills - a.kills || b.durationSec - a.durationSec)
    .slice(0, 6)
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats))
  } catch {
    // Ignore storage quota errors in private browsing.
  }
  return stats
}
