export type ThemeMode = 'light' | 'dark';

export type AppEnvironment = 'development' | 'staging' | 'production';

export type StatusTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

export interface PlaceholderModuleMetadata {
  title: string;
  phaseLabel: string;
  description: string;
  plannedCapabilities: readonly string[];
}
