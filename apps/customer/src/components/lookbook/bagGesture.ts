import type { StartProductDragPayload } from './InThisLookPanel';
import { isPointInDropZone } from './lookbookBagUtils';

type Gesture = {
  start: StartProductDragPayload;
  target: HTMLElement;
  onLift: () => void;
  onZone: (over: boolean, near: boolean) => void;
  onEnd: (valid: boolean | null) => void;
};

export function settleTilt(current: number, travel: number, steady: boolean) {
  if (steady) return 0;
  const target = Math.max(-6, Math.min(6, travel * .23));
  return current * .62 + target * .38;
}

export function startBagGesture({start, target, onLift, onZone, onEnd}: Gesture) {
  const { source, pointerId, clientX, clientY } = start;
  const touch = start.pointerType === 'touch';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const listeners = new AbortController();
  const { signal } = listeners;
  let ghost: HTMLElement | undefined;
  let origin: DOMRect;
  let zone: DOMRect;
  let x = clientX, y = clientY;
  let frame = 0, delay = 0;
  let over = false, near = false;

  let previousX = x, tilt = 0;
  function paint() {
    frame = 0;
    if (!ghost) return;
    const inside = isPointInDropZone(x, y, zone, 12);
    const close = isPointInDropZone(x, y, zone, 46);
    if (over !== inside || near !== close) onZone(inside, close);
    over = inside;
    near = close;
    const pull = close && !reduced ? .18 : 0;
    tilt = settleTilt(tilt, x - previousX, reduced || inside);
    previousX = x;
    const dx = x - clientX + (zone.left + zone.width / 2 - x) * pull;
    const dy = y - clientY + (zone.top + zone.height / 2 - y) * pull - (inside ? 22 : 0);
    ghost.style.transform = `translate3d(${dx}px,${dy}px,0) rotate(${tilt}deg) scale(${inside ? .32 : .78})`;
    if (!over && Math.abs(tilt) > .09) frame = requestAnimationFrame(paint);
  }

  function lift() {
    if (signal.aborted || ghost) return;
    origin = source.getBoundingClientRect();
    zone = target.getBoundingClientRect();
    ghost = source.cloneNode(true) as HTMLElement;
    ghost.inert = true;
    ghost.classList.add('garment-lift');
    ghost.removeAttribute('data-drag-product-id');
    ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    ghost.setAttribute('aria-hidden','true');
    ghost.dataset.testid = 'lookbook-drag-ghost';
    Object.assign(ghost.style, {
      position:'fixed', zIndex:110, pointerEvents:'none', margin:0, transition:'none',
      background:'white', boxShadow:'0 18px 36px #10111438', opacity:.94,
      left:origin.left+'px', top:origin.top+'px', width:origin.width+'px', height:origin.height+'px',
      transformOrigin:`${clientX-origin.left}px ${clientY-origin.top}px`
    });
    document.body.append(ghost);
    onLift();
    paint();
    if (!reduced && ghost.animate) ghost.animate([{scale:'1.25'}, {scale:'1'}], {duration:150});
    // Read once after activation. Never measure in the move handler.
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { zone = target.getBoundingClientRect(); paint(); });
  }

  function finish(valid: boolean | null) {
    if (signal.aborted) return;
    listeners.abort();
    clearTimeout(delay);
    cancelAnimationFrame(frame);
    const preview = ghost;
    if (preview) {
      if (reduced || !preview.animate) preview.remove();
      else {
        const end = valid
          ? `translate3d(${zone.left + zone.width/2 - clientX}px,${zone.top + zone.height/2 - clientY}px,0) scale(.06)`
          : 'translate3d(0,0,0) scale(1)';
        const motion = preview.animate(
          [{transform:preview.style.transform}, {transform:end, opacity:valid ? 0 : .8}],
          {duration:valid ? 270 : 320,easing:valid ? 'cubic-bezier(.45,0,.82,.55)' : 'cubic-bezier(.17,.84,.32,1.07)',fill:'forwards'}
        );
        motion.onfinish = motion.oncancel = () => preview.remove();
      }
    }
    // Commit exactly once on release. Animation completion only removes the preview.
    onEnd(preview ? valid : null);
  }

  const cancel = () => finish(null);
  window.addEventListener('pointermove', e => {
    if (e.pointerId !== pointerId) return;
    x = e.clientX; y = e.clientY;
    const distance = Math.hypot(x - clientX, y - clientY);
    if (!ghost) {
      if (touch && distance > 10) cancel();
      else if (!touch && distance >= 6) lift();
    } else if (!frame) frame = requestAnimationFrame(paint);
  }, {signal});
  window.addEventListener('pointerup', e => {
    if (e.pointerId !== pointerId) return;
    if (!ghost) return cancel();
    cancelAnimationFrame(frame);
    zone = target.getBoundingClientRect();
    x = e.clientX; y = e.clientY;
    paint();
    finish(over);
  }, {signal});
  window.addEventListener('pointercancel', e => { if (e.pointerId === pointerId) cancel(); }, {signal});
  window.addEventListener('touchmove', e => {
    if (ghost && e.cancelable) e.preventDefault();
  }, {passive:false, signal});
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopImmediatePropagation(); cancel(); }
  }, {capture:true, signal});
  window.addEventListener('blur', cancel, {signal});
  window.addEventListener('resize', cancel, {signal});
  document.addEventListener('visibilitychange', cancel, {signal});
  window.addEventListener('scroll', () => {
    if (ghost) zone = target.getBoundingClientRect();
  }, {capture:true, passive:true, signal});
  if (touch) delay = window.setTimeout(lift, 220);
  return cancel;
}
