import { API_BASE_URL } from '../config/api';
import { ShinobiRankInfo } from '../types';

export const ANIME_AVATARS = [
  {
    key: 'flame_shinobi',
    label: 'Flame Shinobi',
    source: require('../../assets/avatars/flame_shinobi.png'),
  },
  {
    key: 'shadow_blade',
    label: 'Shadow Blade',
    source: require('../../assets/avatars/shadow_blade.png'),
  },
  {
    key: 'sakura_healer',
    label: 'Sakura Healer',
    source: require('../../assets/avatars/sakura_healer.png'),
  },
  {
    key: 'lightning_rogue',
    label: 'Lightning Rogue',
    source: require('../../assets/avatars/lightning_rogue.png'),
  },
  {
    key: 'mist_strategist',
    label: 'Mist Strategist',
    source: require('../../assets/avatars/mist_strategist.png'),
  },
  {
    key: 'sage_master',
    label: 'Sage Master',
    source: require('../../assets/avatars/sage_master.png'),
  },
] as const;

export const SHINOBI_RANK_TIERS = [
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

export function computeShinobiRank(xp: number): ShinobiRankInfo {
  let idx = 0;
  for (let i = 0; i < SHINOBI_RANK_TIERS.length; i++) {
    if (xp >= SHINOBI_RANK_TIERS[i].minXp) idx = i;
  }
  const cur = SHINOBI_RANK_TIERS[idx];
  const next = SHINOBI_RANK_TIERS[idx + 1] ?? null;
  const progressPct = next
    ? Math.min(100, Math.max(0, Math.round(((xp - cur.minXp) / (next.minXp - cur.minXp)) * 100)))
    : 100;
  return {
    name: cur.name,
    badge: cur.badge,
    colorHex: cur.colorHex,
    minXp: cur.minXp,
    nextRankName: next ? next.name : null,
    nextRankXp: next ? next.minXp : null,
    progressPct,
    tierIndex: idx + 1,
  };
}

export function getAvatarSource(avatarKey?: string) {
  const found = ANIME_AVATARS.find((a) => a.key === avatarKey);
  return found ? found.source : ANIME_AVATARS[0].source;
}

export function buildPublicProfileUrl(username: string): string {
  const origin = API_BASE_URL.replace(/\/api\/?$/, '');
  return `${origin}/u/${encodeURIComponent(username)}`;
}
