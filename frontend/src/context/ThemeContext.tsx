import { createContext, useContext, useEffect, useState, useCallback, useMemo, startTransition, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { updateMyTheme } from '../api/authApi';

export type ThemePreference = 'system' | 'light' | 'dark';
export type EffectiveTheme = 'light' | 'dark';

interface ThemeContextType {
  themePreference: ThemePreference;
  effectiveTheme: EffectiveTheme;
  setThemePreference: (pref: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const LOCAL_STORAGE_KEY = 'themePreference';

const getSystemTheme = (): EffectiveTheme => {
  if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
};

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const { user, updateUser } = useAuth();
  
  // Initial state logic: preference from user DB > localStorage > default light (white)
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY) as ThemePreference | null;
    if (saved && ['light', 'dark'].includes(saved)) {
      return saved;
    }
    return 'light';
  });

  const [effectiveTheme, setEffectiveTheme] = useState<EffectiveTheme>(() => {
    if (themePreference === 'system') return getSystemTheme();
    return themePreference;
  });

  // Sync user preference from AuthContext when user logs in or loads
  useEffect(() => {
    if (user?.themePreference && ['system', 'light', 'dark'].includes(user.themePreference)) {
      setThemePreferenceState(user.themePreference as ThemePreference);
      localStorage.setItem(LOCAL_STORAGE_KEY, user.themePreference);
    }
  }, [user?.themePreference]);

  // Handle system preference changes & recalculate effective theme
  useEffect(() => {
    const calculateEffectiveTheme = (): EffectiveTheme => {
      if (themePreference === 'system') {
        return getSystemTheme();
      }
      return themePreference;
    };

    const newEffective = calculateEffectiveTheme();
    setEffectiveTheme(newEffective);

    const applyThemeToDom = (mode: EffectiveTheme) => {
      if (document.documentElement.getAttribute('data-theme') !== mode) {
        document.documentElement.setAttribute('data-theme', mode);
      }
      if (document.documentElement.style.colorScheme !== mode) {
        document.documentElement.style.colorScheme = mode;
      }
      document.documentElement.classList.toggle('dark', mode === 'dark');
      if (document.body) {
        if (document.body.getAttribute('data-theme') !== mode) {
          document.body.setAttribute('data-theme', mode);
        }
        document.body.classList.toggle('dark', mode === 'dark');
      }
    };

    const rafId = requestAnimationFrame(() => applyThemeToDom(newEffective));

    // Media query listener for OS mode changes
    if (themePreference === 'system' && typeof window !== 'undefined' && window.matchMedia) {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const handleChange = (e: MediaQueryListEvent) => {
        const updated = e.matches ? 'dark' : 'light';
        startTransition(() => {
          setEffectiveTheme(updated);
        });
        requestAnimationFrame(() => applyThemeToDom(updated));
      };

      if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', handleChange);
        return () => {
          cancelAnimationFrame(rafId);
          mediaQuery.removeEventListener('change', handleChange);
        };
      }
    }

    return () => cancelAnimationFrame(rafId);
  }, [themePreference]);

  const setThemePreference = useCallback(async (newPref: ThemePreference) => {
    localStorage.setItem(LOCAL_STORAGE_KEY, newPref);
    const calculated = newPref === 'system' ? getSystemTheme() : newPref;

    startTransition(() => {
      setThemePreferenceState(newPref);
      setEffectiveTheme(calculated);
      if (user) {
        updateUser({ themePreference: newPref });
      }
    });

    if (user) {
      try {
        await updateMyTheme(newPref);
      } catch (err) {
        console.error('Failed to sync theme preference to database:', err);
      }
    }
  }, [user, updateUser]);

  const value = useMemo(
    () => ({ themePreference, effectiveTheme, setThemePreference }),
    [themePreference, effectiveTheme, setThemePreference]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
