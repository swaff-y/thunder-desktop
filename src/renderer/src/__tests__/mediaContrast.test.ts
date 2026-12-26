import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast, over, tokenReader, WHITE } from './colour'
import { themeCss } from './themeCss'

// TD-132: text over an image uses the media tokens, which stay the same in
// every theme. Where the strong scrim is at full strength (under Light's tile
// text) they must read at WCAG AA (4.5:1) even over a pure white image. This
// checks the token values, not where a gradient reaches full strength.
const token = tokenReader(
  [themeCss, readFileSync(resolve(__dirname, '../theme/bootstrap-overrides.css'), 'utf8')].join(
    '\n'
  )
)

describe('media text tokens over the full-strength scrim', () => {
  const behindText = over(token('color-scrim-strong'), WHITE)

  it.each(['color-on-media', 'color-on-media-muted'])(
    '--%s reads at 4.5:1 over a white image',
    (name) => {
      expect(contrast(token(name), behindText)).toBeGreaterThanOrEqual(4.5)
    }
  )
})
