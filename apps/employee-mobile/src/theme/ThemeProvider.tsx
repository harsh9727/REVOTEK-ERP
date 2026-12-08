import React, { createContext, useCallback, useMemo, useState, type ReactNode } from 'react';
import { type AppTheme, getThemeForMode } from '@/theme/index';
import type { ThemeMode } from '@/types/common';

export interface ThemeContextValue {
  theme: AppTheme;
  mode: ThemeMode;
  setMode: (nextMode: ThemeMode) => void;
  toggleTheme: () => void;
}

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

interface ThemeProviderProps {
  children: ReactNode;
  initialMode?: ThemeMode;
}

export function ThemeProvider({
  children,
  initialMode = 'light',
}: ThemeProviderProps): React.JSX.Element {
  const [mode, setModeState] = useState<ThemeMode>(initialMode);

  const setMode = useCallback((nextMode: ThemeMode) => {
    setModeState(nextMode);
  }, []);

  const toggleTheme = useCallback(() => {
    setModeState((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const value = useMemo<ThemeContextValue>(() => {
    return {
      theme: getThemeForMode(mode),
      mode,
      setMode,
      toggleTheme,
    };
  }, [mode, setMode, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
