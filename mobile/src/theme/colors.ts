export interface AppPalette {
  mode: 'light' | 'dark';
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  primary: string;
  primaryDark: string;
  accent: string;
  accentDark: string;
  blue: string;
  blueDark: string;
  purple: string;
  danger: string;
  dangerDark: string;
  gold: string;
  goldDark: string;
  locked: string;
  lockedDark: string;
  successBg: string;
  warningBg: string;
  warningBorder: string;
  infoBg: string;
  infoBorder: string;
  dangerBg: string;
  chipBg: string;
  pathTrack: string;
  shadow: string;
}

export const lightPalette: AppPalette = {
  mode: 'light',
  background: '#F4F7FB',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#EEF2F7',
  border: '#DCE3EE',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  primary: '#22C55E',
  primaryDark: '#16A34A',
  accent: '#FF6B35',
  accentDark: '#D9480F',
  blue: '#0EA5E9',
  blueDark: '#0284C7',
  purple: '#8B5CF6',
  danger: '#EF4444',
  dangerDark: '#DC2626',
  gold: '#F59E0B',
  goldDark: '#D97706',
  locked: '#CBD5E1',
  lockedDark: '#94A3B8',
  successBg: '#ECFDF5',
  warningBg: '#FFFBEB',
  warningBorder: '#FCD34D',
  infoBg: '#F0F9FF',
  infoBorder: '#7DD3FC',
  dangerBg: '#FEF2F2',
  chipBg: '#F1F5F9',
  pathTrack: '#CBD5E1',
  shadow: '#0F172A',
};

export const darkPalette: AppPalette = {
  mode: 'dark',
  background: '#090D16',
  surface: '#111827',
  surfaceElevated: '#182235',
  surfaceMuted: '#1E293B',
  border: '#263248',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  primary: '#22C55E',
  primaryDark: '#15803D',
  accent: '#FF7A45',
  accentDark: '#C2410C',
  blue: '#38BDF8',
  blueDark: '#0284C7',
  purple: '#A855F7',
  danger: '#F87171',
  dangerDark: '#B91C1C',
  gold: '#FBBF24',
  goldDark: '#B45309',
  locked: '#273449',
  lockedDark: '#1A2436',
  successBg: '#0D2A1F',
  warningBg: '#271E0B',
  warningBorder: '#854D0E',
  infoBg: '#0C2438',
  infoBorder: '#0369A1',
  dangerBg: '#2D1418',
  chipBg: '#1E293B',
  pathTrack: '#263248',
  shadow: '#000000',
};

// Backward-compatible static export for screens that haven't switched to useTheme() yet
export const colors = lightPalette;
