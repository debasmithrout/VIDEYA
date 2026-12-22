import type { GlassCapabilityState } from '@/context/ThemeContext';

/**
 * Original, zero-dependency, React 18 / Tailwind 3.4 compatible Liquid Glass
 * capability detector and pointer-highlight enhancer.
 *
 * Strictly capability-based: never classifies devices by brand, model, or price.
 * Never starts a permanent requestAnimationFrame or WebGL render loop.
 * Lazy-imported by ThemeContext ONLY when the user turns Liquid Glass ON.
 */

export interface DetectGlassOptions {
  onContextLost?: () => void;
}

export function supportsBackdropFilter(): boolean {
  if (typeof window === 'undefined' || typeof CSS === 'undefined' || typeof CSS.supports !== 'function') {
    return false;
  }
  return (
    CSS.supports('backdrop-filter', 'blur(12px)') ||
    CSS.supports('-webkit-backdrop-filter', 'blur(12px)')
  );
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function probeWebGL2Capability(onContextLost?: () => void): boolean {
  if (typeof document === 'undefined') return false;
  let canvas: HTMLCanvasElement | null = null;
  try {
    canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const handleLost = (ev: Event) => {
      ev.preventDefault();
      if (onContextLost) onContextLost();
    };
    canvas.addEventListener('webglcontextlost', handleLost, { once: true });

    const gl = canvas.getContext('webgl2', {
      powerPreference: 'low-power',
      failIfMajorPerformanceCaveat: true,
      alpha: true,
      antialias: false,
    });
    if (!gl) {
      canvas.removeEventListener('webglcontextlost', handleLost);
      return false;
    }

    // Immediately release the ephemeral probe context so zero persistent GPU memory is held.
    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (loseExt) {
      loseExt.loseContext();
    }
    canvas.removeEventListener('webglcontextlost', handleLost);
    return true;
  } catch {
    return false;
  } finally {
    canvas = null;
  }
}

export function detectGlassCapability(options: DetectGlassOptions = {}): GlassCapabilityState {
  const backdrop = supportsBackdropFilter();
  const reduced = prefersReducedMotion();
  const webgl2 = probeWebGL2Capability(options.onContextLost);

  if (!backdrop) {
    return {
      tier: 'solid-fallback',
      webgl2Supported: webgl2,
      backdropFilterSupported: false,
      reducedMotion: reduced,
      contextLost: false,
      reason: 'Browser does not support backdrop blur — using crisp solid elevated chrome.',
    };
  }

  if (reduced) {
    return {
      tier: 'simplified-css',
      webgl2Supported: webgl2,
      backdropFilterSupported: true,
      reducedMotion: true,
      contextLost: false,
      reason: 'Reduced Motion active — static frosted chrome without specular shimmer.',
    };
  }

  if (webgl2) {
    return {
      tier: 'enhanced-css',
      webgl2Supported: true,
      backdropFilterSupported: true,
      reducedMotion: false,
      contextLost: false,
      reason: 'Translucent blur + specular hairline highlights active on selective chrome.',
    };
  }

  return {
    tier: 'simplified-css',
    webgl2Supported: false,
    backdropFilterSupported: true,
    reducedMotion: false,
    contextLost: false,
    reason: 'Simplified frosted chrome active (WebGL2 unavailable on this runtime).',
  };
}

export function subscribeReducedMotionChange(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }
  mq.addListener(onChange);
  return () => mq.removeListener(onChange);
}

/**
 * Updates CSS pointer coordinates (--lg-mx / --lg-my) strictly on approved
 * .vd-glass-interactive elements. Zero animation loop; pauses when tab hidden.
 */
export function attachGlassPointerHighlight(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => undefined;
  }

  let activeEl: HTMLElement | null = null;
  let paused = document.visibilityState === 'hidden';

  const onMove = (event: PointerEvent) => {
    if (paused || event.pointerType === 'touch') return;
    const target = (event.target as HTMLElement | null)?.closest?.(
      '.vd-glass-nav, .vd-glass-drawer, .vd-glass-modal, .vd-glass-control'
    ) as HTMLElement | null;
    if (!target) {
      if (activeEl) {
        activeEl.style.removeProperty('--lg-mx');
        activeEl.style.removeProperty('--lg-my');
        activeEl = null;
      }
      return;
    }
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
    if (activeEl && activeEl !== target) {
      activeEl.style.removeProperty('--lg-mx');
      activeEl.style.removeProperty('--lg-my');
    }
    activeEl = target;
    target.style.setProperty('--lg-mx', `${xPct.toFixed(1)}%`);
    target.style.setProperty('--lg-my', `${yPct.toFixed(1)}%`);
  };

  const onVisibility = () => {
    paused = document.visibilityState === 'hidden';
    if (paused && activeEl) {
      activeEl.style.removeProperty('--lg-mx');
      activeEl.style.removeProperty('--lg-my');
      activeEl = null;
    }
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    window.removeEventListener('pointermove', onMove);
    document.removeEventListener('visibilitychange', onVisibility);
    if (activeEl) {
      activeEl.style.removeProperty('--lg-mx');
      activeEl.style.removeProperty('--lg-my');
      activeEl = null;
    }
  };
}
