import { darkColors, lightColors, type ThemeColors } from '@/constants/colors';
import { layout, type AppLayout } from '@/constants/layout';
import { radius, spacing, type AppRadius, type AppSpacing } from '@/constants/spacing';
import { typography, type AppTypography } from '@/constants/typography';
import type { ThemeMode } from '@/types/common';

export interface AppTheme {
  mode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  spacing: AppSpacing;
  radius: AppRadius;
  typography: AppTypography;
  layout: AppLayout;
}

export const lightTheme: AppTheme = {
  mode: 'light',
  isDark: false,
  colors: lightColors,
  spacing,
  radius,
  typography,
  layout,
};

export const darkTheme: AppTheme = {
  mode: 'dark',
  isDark: true,
  colors: darkColors,
  spacing,
  radius,
  typography,
  layout,
};

export function getThemeForMode(mode: ThemeMode): AppTheme {
  return mode === 'dark' ? darkTheme : lightTheme;
}
