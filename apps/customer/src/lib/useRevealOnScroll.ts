import { useEffect, useRef, useState } from 'react';

interface RevealOptions {
  threshold?: number;
  rootMargin?: string;
}

/**
 * Lightweight IntersectionObserver hook for subtle GPU-friendly scroll reveals.
 * Falls back cleanly to visible under SSR, older browsers, or prefers-reduced-motion.
 */
export function useRevealOnScroll<T extends HTMLElement = HTMLElement>(
  options: RevealOptions = {}
) {
  const { threshold = 0.12, rootMargin = '0px 0px -40px 0px' } = options;
  const ref = useRef<T | null>(null);

  const canObserve =
    typeof window !== 'undefined' &&
    typeof window.IntersectionObserver === 'function' &&
    !(
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

  const [isVisible, setIsVisible] = useState<boolean>(() => !canObserve);

  useEffect(() => {
    if (!canObserve) {
      setIsVisible(true);
      return;
    }

    const node = ref.current;
    if (!node) {
      setIsVisible(true);
      return;
    }

    const observer = new window.IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold, rootMargin }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [canObserve, rootMargin, threshold]);

  return { ref, isVisible };
}
