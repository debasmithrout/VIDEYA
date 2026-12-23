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
 * glass chrome elements. Caches active element bounds (invalidated on
 * scroll/resize/target change) and coalesces writes into a single-shot rAF
 * triggered ONLY while the pointer moves — never runs a permanent loop.
 */
export const glassTargets = [
  '.vd-glass-control', '.vd-glass-search', '.vd-glass-dock a', '.vd-glass-dock button',
  '.vd-glass-nav button', '.vd-glass-nav nav a', '.vd-glass-drawer nav a',
  '.vd-glass-modal button', '.vd-glass-drawer button', '.vd-glass-popover :is(button,a)', '.vd-spec summary',
  '[data-glass-switch]', '[data-glass-menu] a', '[data-glass-menu] button',
  '[data-glass-filter] button', '[role="tab"]', '[data-glass-sort]', '.vd-glass-popover',
].join(',');

export function attachGlassPointerHighlight(onSlow?: () => void, onLoss?: () => void): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => {};
  // A single static displacement field is sampled only by the active control.
  const ns = 'http://www.w3.org/2000/svg';
  const defs = document.createElementNS(ns, 'svg');
  defs.setAttribute('width', '0');
  defs.setAttribute('height', '0');
  defs.setAttribute('aria-hidden', 'true');
  defs.style.position = 'absolute';
  defs.innerHTML = '<defs><filter id="vd-reflection"><feTurbulence baseFrequency=".022" numOctaves="1" result="waves"/><feDisplacementMap in="SourceGraphic" in2="waves" scale="4" xChannelSelector="R" yChannelSelector="G"/></filter></defs>';
  document.body.append(defs);
  let active: HTMLElement | null = null;
  let bounds: DOMRect | undefined;
  let frame = 0;
  let late = 0;
  let start = 0;
  let x = 0;
  let y = 0;
  let held: number | null = null;
  const invalidateRect = () => { bounds = undefined; };
  const clear = () => {
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    if (active) {
      delete active.dataset.lens;
      for (const name of ['--lg-mx', '--lg-my']) active.style.removeProperty(name);
    }
    active = null;
    held = null;
    invalidateRect();
  };
  const flush = (now: number) => {
    frame = 0;
    if (!active?.isConnected || document.hidden) return clear();
    // Sample only scheduled interaction frames. Idle time never counts.
    late = now - start > 54 ? late + 1 : 0;
    if (late >= 4 && onSlow) { clear(); onSlow(); return; }
    bounds ??= active.getBoundingClientRect();
    const percent = (v: number, length: number) =>
      Math.min(100, Math.max(0, 100 * v / Math.max(1, length))).toFixed(1) + '%';
    active.style.setProperty('--lg-mx', percent(x - bounds.left, bounds.width));
    active.style.setProperty('--lg-my', percent(y - bounds.top, bounds.height));
  };
  const track = (event: PointerEvent) => {
    if (!event.isPrimary || document.hidden || (held !== null && held !== event.pointerId)) return;
    const down = event.type === 'pointerdown';
    if (!down && event.pointerType !== 'mouse' && held === null) return;
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>(glassTargets) : null;
    if (!target || target.matches(':disabled') || target.closest('[aria-disabled=true]')) return clear();
    if (active !== target) {
      if (held !== null) return clear();
      clear();
      active = target;
    }
    if (down) held = event.pointerId;
    active.dataset.lens = held === null ? 'hover' : 'press';
    x = event.clientX;
    y = event.clientY;
    if (!frame) {
      start = performance.now();
      frame = window.requestAnimationFrame(flush);
    }
  };
  const release = (e: PointerEvent) => { if (e.isPrimary && (held === null || held === e.pointerId)) clear(); };
  const leave = (e: PointerEvent) => {
    if (active && (!(e.relatedTarget instanceof Node) || !active.contains(e.relatedTarget))) release(e);
  };
  const lose = () => { clear(); onLoss?.(); };
  const abort = new AbortController();
  const options = { signal: abort.signal, passive: true, capture: true };
  window.addEventListener('pointerdown', track, options);
  window.addEventListener('pointermove', track, options);
  window.addEventListener('pointerup', release, options);
  window.addEventListener('pointercancel', release, options);
  window.addEventListener('pointerout', leave, options);
  window.addEventListener('scroll', clear, options);
  window.addEventListener('resize', clear, options);
  window.addEventListener('blur', clear, options);
  window.addEventListener('popstate', clear, options);
  document.addEventListener('visibilitychange', clear, options);
  document.addEventListener('webglcontextlost', lose, options);
  return () => { abort.abort(); defs.remove(); clear(); };
}
