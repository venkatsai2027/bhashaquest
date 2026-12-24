import React, { createContext, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { AppPalette, darkPalette, lightPalette } from '../theme/colors';

const THEME_STORAGE_KEY = 'bq_theme_mode';

interface ThemeContextValue {
  mode: 'light' | 'dark';
  isDark: boolean;
  palette: AppPalette;
  toggleTheme: () => void;
  setThemeMode: (mode: 'light' | 'dark') => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  isDark: true,
  palette: darkPalette,
  toggleTheme: () => {},
  setThemeMode: () => {},
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Default to Midnight Shinobi Dark Mode for a bold, modern look
  const [mode, setMode] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    SecureStore.getItemAsync(THEME_STORAGE_KEY)
      .then((saved) => {
        if (saved === 'light' || saved === 'dark') {
          setMode(saved);
        }
      })
      .catch(() => {});
  }, []);

  const setThemeMode = (next: 'light' | 'dark') => {
    setMode(next);
    SecureStore.setItemAsync(THEME_STORAGE_KEY, next).catch(() => {});
  };

  const toggleTheme = () => {
    setThemeMode(mode === 'dark' ? 'light' : 'dark');
  };

  const palette = mode === 'dark' ? darkPalette : lightPalette;

  return (
    <ThemeContext.Provider
      value={{
        mode,
        isDark: mode === 'dark',
        palette,
        toggleTheme,
        setThemeMode,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
