export interface ShinobiRankInfo {
  name: string;
  badge: string;
  colorHex: string;
  minXp: number;
  nextRankName: string | null;
  nextRankXp: number | null;
  progressPct: number;
  tierIndex: number;
}

export const SHINOBI_RANKS = [
  { name: 'Academy Student', badge: '🎓', colorHex: '#607D8B', minXp: 0 },
  { name: 'Genin', badge: '🍃', colorHex: '#43A047', minXp: 100 },
  { name: 'Chunin', badge: '⚔️', colorHex: '#1E88E5', minXp: 300 },
  { name: 'Tokubetsu Jonin', badge: '🌪️', colorHex: '#00ACC1', minXp: 600 },
  { name: 'Jonin', badge: '⚡', colorHex: '#8E24AA', minXp: 1000 },
  { name: 'ANBU Black Ops', badge: '🦊', colorHex: '#D81B60', minXp: 1600 },
  { name: 'Sannin', badge: '🐉', colorHex: '#F4511E', minXp: 2500 },
  { name: 'Kage', badge: '🔥', colorHex: '#FB8C00', minXp: 3800 },
  { name: 'Hokage', badge: '👑', colorHex: '#FFB300', minXp: 5500 },
] as const;

export function getShinobiRank(xp: number): ShinobiRankInfo {
  let idx = 0;
  for (let i = 0; i < SHINOBI_RANKS.length; i++) {
    if (xp >= SHINOBI_RANKS[i].minXp) {
      idx = i;
    }
  }

  const current = SHINOBI_RANKS[idx];
  const next = SHINOBI_RANKS[idx + 1] ?? null;

  let progressPct = 100;
  if (next) {
    const span = Math.max(1, next.minXp - current.minXp);
    progressPct = Math.min(100, Math.max(0, Math.round(((xp - current.minXp) / span) * 100)));
  }

  return {
    name: current.name,
    badge: current.badge,
    colorHex: current.colorHex,
    minXp: current.minXp,
    nextRankName: next ? next.name : null,
    nextRankXp: next ? next.minXp : null,
    progressPct,
    tierIndex: idx + 1,
  };
}
