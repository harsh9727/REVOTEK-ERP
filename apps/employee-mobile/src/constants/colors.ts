export interface ThemeColors {
  primary: string;
  primaryPressed: string;
  primaryLight: string;
  deepNavy: string;
  darkBlue: string;
  secondaryBlue: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  border: string;
  borderStrong: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  info: string;
  infoBg: string;
  tabBarBg: string;
  tabBarBorder: string;
  tabActive: string;
  tabInactive: string;
}

export const BRAND_COLORS = {
  primaryBlue: '#1769AA',
  deepNavy: '#102A43',
  darkBlue: '#0B3C68',
  secondaryBlue: '#3B82C4',
  background: '#F5F7FA',
  surface: '#FFFFFF',
  textPrimary: '#172B4D',
  textSecondary: '#64748B',
  border: '#E2E8F0',
  success: '#16A34A',
  warning: '#D97706',
  danger: '#DC2626',
} as const;

export const lightColors: ThemeColors = {
  primary: BRAND_COLORS.primaryBlue,
  primaryPressed: BRAND_COLORS.darkBlue,
  primaryLight: '#E8F2FA',
  deepNavy: BRAND_COLORS.deepNavy,
  darkBlue: BRAND_COLORS.darkBlue,
  secondaryBlue: BRAND_COLORS.secondaryBlue,
  background: BRAND_COLORS.background,
  surface: BRAND_COLORS.surface,
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#EDF2F7',
  textPrimary: BRAND_COLORS.textPrimary,
  textSecondary: BRAND_COLORS.textSecondary,
  textMuted: '#94A3B8',
  textInverse: '#FFFFFF',
  border: BRAND_COLORS.border,
  borderStrong: '#CBD5E1',
  success: BRAND_COLORS.success,
  successBg: '#DCFCE7',
  warning: BRAND_COLORS.warning,
  warningBg: '#FEF3C7',
  danger: BRAND_COLORS.danger,
  dangerBg: '#FEE2E2',
  info: BRAND_COLORS.secondaryBlue,
  infoBg: '#E0F2FE',
  tabBarBg: '#FFFFFF',
  tabBarBorder: BRAND_COLORS.border,
  tabActive: BRAND_COLORS.primaryBlue,
  tabInactive: BRAND_COLORS.textSecondary,
};

export const darkColors: ThemeColors = {
  primary: '#3B82C4',
  primaryPressed: '#2563EB',
  primaryLight: '#17324D',
  deepNavy: '#0B192C',
  darkBlue: '#102A43',
  secondaryBlue: '#60A5FA',
  background: '#0F172A',
  surface: '#1E293B',
  surfaceElevated: '#263449',
  surfaceMuted: '#283548',
  textPrimary: '#F1F5F9',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textInverse: '#FFFFFF',
  border: '#334155',
  borderStrong: '#475569',
  success: '#22C55E',
  successBg: '#143322',
  warning: '#F59E0B',
  warningBg: '#3B2810',
  danger: '#EF4444',
  dangerBg: '#3B181A',
  info: '#60A5FA',
  infoBg: '#172E4A',
  tabBarBg: '#1E293B',
  tabBarBorder: '#334155',
  tabActive: '#60A5FA',
  tabInactive: '#94A3B8',
};
