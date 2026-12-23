import test from 'node:test';
import assert from 'node:assert/strict';
import { detectGlassCapability, attachGlassPointerHighlight } from '../src/lib/liquidGlass';

test('glass enhancement is safe without a renderer', () => {
  assert.equal(detectGlassCapability().tier, 'solid-fallback');
  attachGlassPointerHighlight()();
});

test('reduced motion and missing filters downgrade before pointer effects', () => {
  const win = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const css = Object.getOwnPropertyDescriptor(globalThis, 'CSS');
  try {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { matchMedia: () => ({ matches: true }) } });
    Object.defineProperty(globalThis, 'CSS', { configurable: true, value: { supports: () => true } });
    assert.equal(detectGlassCapability().tier, 'simplified-css');
    Object.defineProperty(globalThis, 'CSS', { configurable: true, value: { supports: () => false } });
    assert.equal(detectGlassCapability().tier, 'solid-fallback');
  } finally {
    if (win) Object.defineProperty(globalThis, 'window', win);
    else Reflect.deleteProperty(globalThis, 'window');
    if (css) Object.defineProperty(globalThis, 'CSS', css);
    else Reflect.deleteProperty(globalThis, 'CSS');
  }
});
