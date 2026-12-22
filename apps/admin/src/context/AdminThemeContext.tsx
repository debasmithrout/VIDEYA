import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type AdminThemePreference = 'light' | 'dark' | 'system';
export type AdminResolvedTheme = 'light' | 'dark';

export const ADMIN_THEME_STORAGE_KEY = 'videya_admin_theme';

export function isValidAdminThemePreference(value: unknown): value is AdminThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function readStoredAdminTheme(): AdminThemePreference {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY);
    return isValidAdminThemePreference(raw) ? raw : 'light';
  } catch {
    return 'light';
  }
}

export function getAdminSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function resolveAdminTheme(
  preference: AdminThemePreference,
  systemPrefersDark: boolean
): AdminResolvedTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return 'light';
}

export function applyAdminThemeToDom(resolved: AdminResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved === 'dark' ? '#0B0E14' : '#F5F7FA');
  }
}

export interface AdminThemeContextValue {
  themePreference: AdminThemePreference;
  resolvedTheme: AdminResolvedTheme;
  setThemePreference: (next: AdminThemePreference) => void;
  toggleResolvedTheme: () => void;
}

const DEFAULT_VALUE: AdminThemeContextValue = {
  themePreference: 'light',
  resolvedTheme: 'light',
  setThemePreference: () => undefined,
  toggleResolvedTheme: () => undefined,
};

const AdminThemeContext = createContext<AdminThemeContextValue>(DEFAULT_VALUE);

export function AdminThemeProvider({ children }: { children: ReactNode }) {
  const [themePreference, setThemePreferenceState] = useState<AdminThemePreference>(() =>
    readStoredAdminTheme()
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    getAdminSystemPrefersDark()
  );

  const resolvedTheme = useMemo(
    () => resolveAdminTheme(themePreference, systemPrefersDark),
    [themePreference, systemPrefersDark]
  );

  const setThemePreference = useCallback((next: AdminThemePreference) => {
    const safeNext: AdminThemePreference = isValidAdminThemePreference(next) ? next : 'light';
    setThemePreferenceState(safeNext);
    try {
      window.localStorage.setItem(ADMIN_THEME_STORAGE_KEY, safeNext);
    } catch {
      // Ignore storage errors — keep in-memory theme active
    }
  }, []);

  const toggleResolvedTheme = useCallback(() => {
    const next: AdminThemePreference = resolvedTheme === 'dark' ? 'light' : 'dark';
    setThemePreference(next);
  }, [resolvedTheme, setThemePreference]);

  useEffect(() => {
    if (themePreference !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(mq.matches);

    const onChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, [themePreference]);

  useEffect(() => {
    applyAdminThemeToDom(resolvedTheme);
  }, [resolvedTheme]);

  const value = useMemo<AdminThemeContextValue>(
    () => ({
      themePreference,
      resolvedTheme,
      setThemePreference,
      toggleResolvedTheme,
    }),
    [themePreference, resolvedTheme, setThemePreference, toggleResolvedTheme]
  );

  return <AdminThemeContext.Provider value={value}>{children}</AdminThemeContext.Provider>;
}

export function useAdminTheme(): AdminThemeContextValue {
  return useContext(AdminThemeContext);
}
