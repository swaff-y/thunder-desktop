import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

if (typeof window !== 'undefined' && !('thunder' in window)) {
  ;(window as unknown as { thunder: unknown }).thunder = {}
}

// jsdom has no matchMedia; tests that care about the OS appearance replace this.
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {}
    }) as unknown as MediaQueryList
}

// jsdom logs "Not implemented" for these, and a player calls both on unmount.
if (typeof HTMLMediaElement !== 'undefined') {
  HTMLMediaElement.prototype.pause = () => {}
  HTMLMediaElement.prototype.load = () => {}
}

afterEach(() => {
  cleanup()
})
