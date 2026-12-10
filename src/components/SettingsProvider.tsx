'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from '@/lib/db';
import type { Settings } from '@/lib/types';

type SettingsContextValue = {
  settings: Settings;
  loaded: boolean;
  refreshSettings: () => Promise<void>;
  updateSettings: (partial: Partial<Settings>) => Promise<void>;
};

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  refreshSettings: async () => {},
  updateSettings: async () => {},
});

function applyDocumentSettings(settings: Settings): void {
  const root = document.documentElement;
  if (settings.theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.style.fontSize = `${settings.fontScale * 100}%`;
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  const refreshSettings = useCallback(async () => {
    try {
      const next = await getSettings();
      setSettings(next);
      applyDocumentSettings(next);
    } catch {
      // IndexedDB unavailable; keep default settings
    } finally {
      setLoaded(true);
    }
  }, []);

  const updateSettings = useCallback(async (partial: Partial<Settings>) => {
    await saveSettings(partial);
    const next = await getSettings();
    setSettings(next);
    applyDocumentSettings(next);
  }, []);

  useEffect(() => {
    void refreshSettings();
  }, [refreshSettings]);

  useEffect(() => {
    applyDocumentSettings(settings);
  }, [settings]);

  return (
    <SettingsContext.Provider
      value={{ settings, loaded, refreshSettings, updateSettings }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  return useContext(SettingsContext);
}
