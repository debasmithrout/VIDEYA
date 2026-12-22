import { useEffect, useRef } from 'react';

export function useDialogFocus(open: boolean) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dialog = root.current;
    if (!open || !dialog) return;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const controls = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href],button:enabled,input:enabled,select:enabled,textarea:enabled,[tabindex="0"]'
    )).filter(el => el.getClientRects().length && el.tabIndex >= 0);
    if (!dialog.contains(document.activeElement)) (dialog.querySelector<HTMLElement>('[data-dialog-focus]') ?? controls()[0])?.focus({ preventScroll:true });
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = controls();
      const first = items[0], last = items[items.length - 1];
      if (document.activeElement === (event.shiftKey ? first : last) || !dialog.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    document.addEventListener('keydown', trap);
    return () => {
      document.removeEventListener('keydown', trap);
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
    };
  }, [open]);
  return root;
}
