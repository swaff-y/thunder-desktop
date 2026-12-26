import { describe, expect, it } from 'vitest'
import { contrast, THEMES, tokenReader } from './colour'
import { themeCss } from './themeCss'

// TD-148 (TD-144): text on an accent fill uses --color-text-on-accent. The
// fills it sits on are the resting accent and, for the cart's watch button,
// the accent-light hover. Nothing in the app puts text on accent-dark, where
// it would fail.
const token = tokenReader(themeCss)

describe.each(THEMES)('text on the accent in %s', (theme) => {
  it.each(['color-accent', 'color-accent-light'])('reads at 4.5:1 on --%s', (fill) => {
    expect(
      contrast(token('color-text-on-accent', theme), token(fill, theme))
    ).toBeGreaterThanOrEqual(4.5)
  })
})
