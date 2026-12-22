import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type GlassTier = 'off' | 'enhanced-css' | 'simplified-css' | 'solid-fallback';

export interface GlassCapabilityState {
  tier: GlassTier;
  webgl2Supported: boolean;
  backdropFilterSupported: boolean;
  reducedMotion: boolean;
  contextLost: boolean;
  reason: string;
}

export const CUSTOMER_THEME_STORAGE_KEY = 'videya_customer_theme';
export const CUSTOMER_GLASS_STORAGE_KEY = 'videya_customer_liquid_glass';

const OFF_CAPABILITY: GlassCapabilityState = {
  tier: 'off',
  webgl2Supported: false,
  backdropFilterSupported: false,
  reducedMotion: false,
  contextLost: false,
  reason: 'Liquid Glass is turned off (standard appearance active).',
};

export function isValidThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function readStoredCustomerTheme(): ThemePreference {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(CUSTOMER_THEME_STORAGE_KEY);
    return isValidThemePreference(raw) ? raw : 'light';
  } catch {
    return 'light';
  }
}

export function readStoredCustomerLiquidGlass(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(CUSTOMER_GLASS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function resolveThemePreference(
  preference: ThemePreference,
  systemPrefersDark: boolean
): ResolvedTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return 'light';
}

export function applyCustomerAppearanceToDom(
  resolved: ResolvedTheme,
  liquidGlass: boolean,
  glassTier: GlassTier = liquidGlass ? 'simplified-css' : 'off'
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;

  if (liquidGlass) {
    root.dataset.glass = 'true';
    root.dataset.glassTier = glassTier;
  } else {
    delete root.dataset.glass;
    delete root.dataset.glassTier;
  }

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', resolved === 'dark' ? '#0B0D11' : '#EFF1F4');
  }
}

export interface ThemeContextValue {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  liquidGlass: boolean;
  glassCapability: GlassCapabilityState;
  setThemePreference: (next: ThemePreference) => void;
  setLiquidGlass: (enabled: boolean) => void;
}

const DEFAULT_CONTEXT: ThemeContextValue = {
  themePreference: 'light',
  resolvedTheme: 'light',
  liquidGlass: false,
  glassCapability: OFF_CAPABILITY,
  setThemePreference: () => undefined,
  setLiquidGlass: () => undefined,
};

const ThemeContext = createContext<ThemeContextValue>(DEFAULT_CONTEXT);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(() =>
    readStoredCustomerTheme()
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    getSystemPrefersDark()
  );
  const [liquidGlass, setLiquidGlassState] = useState<boolean>(() =>
    readStoredCustomerLiquidGlass()
  );
  const [glassCapability, setGlassCapability] = useState<GlassCapabilityState>(OFF_CAPABILITY);
  const cleanupPointerRef = useRef<(() => void) | null>(null);

  const resolvedTheme = useMemo(
    () => resolveThemePreference(themePreference, systemPrefersDark),
    [themePreference, systemPrefersDark]
  );

  // Persist explicit preference & sync DOM attributes immediately
  const setThemePreference = useCallback((next: ThemePreference) => {
    const safeNext: ThemePreference = isValidThemePreference(next) ? next : 'light';
    setThemePreferenceState(safeNext);
    try {
      window.localStorage.setItem(CUSTOMER_THEME_STORAGE_KEY, safeNext);
    } catch {
      // Storage unavailable — continue with in-memory preference
    }
  }, []);

  const setLiquidGlass = useCallback((enabled: boolean) => {
    const safeEnabled = Boolean(enabled);
    setLiquidGlassState(safeEnabled);
    try {
      window.localStorage.setItem(CUSTOMER_GLASS_STORAGE_KEY, String(safeEnabled));
    } catch {
      // Storage unavailable — continue with in-memory preference
    }
  }, []);

  // Live OS color-scheme listener — active ONLY when user explicitly selects 'system'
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

  // Synchronize root attributes & meta theme-color
  useEffect(() => {
    applyCustomerAppearanceToDom(
      resolvedTheme,
      liquidGlass,
      liquidGlass ? glassCapability.tier : 'off'
    );
  }, [resolvedTheme, liquidGlass, glassCapability.tier]);

  // Lazy-load Liquid Glass capability probe & pointer specular sheen ONLY when enabled
  useEffect(() => {
    if (!liquidGlass) {
      if (cleanupPointerRef.current) {
        cleanupPointerRef.current();
        cleanupPointerRef.current = null;
      }
      setGlassCapability(OFF_CAPABILITY);
      return;
    }

    let cancelled = false;
    let detachMotion: (() => void) | null = null;

    void import('@/lib/liquidGlass')
      .then((mod) => {
        if (cancelled) return;
        const evaluate = () => {
          if (cancelled) return;
          const cap = mod.detectGlassCapability({
            onContextLost: () => {
              if (cancelled) return;
              setGlassCapability({
                tier: 'solid-fallback',
                webgl2Supported: false,
                backdropFilterSupported: mod.supportsBackdropFilter(),
                reducedMotion: mod.prefersReducedMotion(),
                contextLost: true,
                reason: 'Graphics context interrupted — fell back to crisp solid elevated chrome.',
              });
            },
          });
          setGlassCapability(cap);

          if (cleanupPointerRef.current) {
            cleanupPointerRef.current();
            cleanupPointerRef.current = null;
          }
          if (cap.tier === 'enhanced-css' && !cap.reducedMotion) {
            cleanupPointerRef.current = mod.attachGlassPointerHighlight(
              () => {
                cleanupPointerRef.current?.();
                cleanupPointerRef.current = null;
                setGlassCapability({ ...cap, tier: 'simplified-css', reason: 'Slow interaction frames. Using static glass.' });
              },
              () => {
                cleanupPointerRef.current?.();
                cleanupPointerRef.current = null;
                setGlassCapability({ ...cap, tier: 'solid-fallback', contextLost: true, reason: 'Graphics context lost. Using solid surfaces.' });
              },
            );
          }
        };

        evaluate();
        detachMotion = mod.subscribeReducedMotionChange(evaluate);
      })
      .catch(() => {
        if (cancelled) return;
        setGlassCapability({
          tier: 'solid-fallback',
          webgl2Supported: false,
          backdropFilterSupported: false,
          reducedMotion: false,
          contextLost: false,
          reason: 'Optional glass enhancement unavailable — using standard elevated surface.',
        });
      });

    return () => {
      cancelled = true;
      if (detachMotion) detachMotion();
      if (cleanupPointerRef.current) {
        cleanupPointerRef.current();
        cleanupPointerRef.current = null;
      }
    };
  }, [liquidGlass]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themePreference,
      resolvedTheme,
      liquidGlass,
      glassCapability,
      setThemePreference,
      setLiquidGlass,
    }),
    [themePreference, resolvedTheme, liquidGlass, glassCapability, setThemePreference, setLiquidGlass]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
