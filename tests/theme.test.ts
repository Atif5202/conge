import test from 'node:test';
import assert from 'node:assert/strict';
import { getPreferredTheme } from '../src/shared/theme';

test('theme defaults to light regardless of the operating system preference', () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: { getItem: () => null },
      matchMedia: () => ({ matches: true }),
    },
  });

  try {
    assert.equal(getPreferredTheme(), 'light');
  } finally {
    if (originalWindow) {
      Object.defineProperty(globalThis, 'window', originalWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});
