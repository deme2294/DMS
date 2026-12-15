import React, { createContext, useContext, useEffect, useState } from 'react';

const STORAGE_KEY = 'dms_font_scale';
const MIN_SCALE = 0.85;
const MAX_SCALE = 1.3;
const STEP = 0.05;

interface FontScaleContextValue {
  scale: number;
  setScale: (value: number) => void;
  increaseScale: () => void;
  decreaseScale: () => void;
  resetScale: () => void;
}

const FontScaleContext = createContext<FontScaleContextValue>({
  scale: 1,
  setScale: () => {},
  increaseScale: () => {},
  decreaseScale: () => {},
  resetScale: () => {},
});

export function FontScaleProvider({ children }: { children: React.ReactNode }) {
  const [scale, setScaleState] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = parseFloat(saved);
        if (!Number.isNaN(parsed) && parsed >= MIN_SCALE && parsed <= MAX_SCALE) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return 1;
  });

  useEffect(() => {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(scale.toFixed(2))));
    document.documentElement.style.setProperty('--font-scale', String(clamped));
    document.documentElement.style.fontSize = `${clamped * 100}%`;
    try {
      localStorage.setItem(STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage access errors
    }
  }, [scale]);

  const setScale = (value: number) => {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(value.toFixed(2))));
    setScaleState(clamped);
  };

  const increaseScale = () => setScale(scale + STEP);
  const decreaseScale = () => setScale(scale - STEP);
  const resetScale = () => setScale(1);

  return (
    <FontScaleContext.Provider value={{ scale, setScale, increaseScale, decreaseScale, resetScale }}>
      {children}
    </FontScaleContext.Provider>
  );
}

export function useFontScale() {
  return useContext(FontScaleContext);
}
