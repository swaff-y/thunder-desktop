import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { themeCss } from './themeCss'

// TD-132: text over an image uses the media tokens, which stay the same in
// every theme. Where the strong scrim is at full strength (under Light's tile
// text) they must read at WCAG AA (4.5:1) even over a pure white image. This
// checks the token values, not where a gradient reaches full strength.
const css = [
  themeCss,
  readFileSync(resolve(__dirname, '../theme/bootstrap-overrides.css'), 'utf8')
].join('\n')

type Rgba = [number, number, number, number]

function token(name: string): Rgba {
  const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(css)?.[1].trim()
  if (!value) throw new Error(`--${name} is not defined`)
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1]
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16))
    return [r, g, b, 1]
  }
  const rgba = /^rgba\(([^)]+)\)$/.exec(value)?.[1].split(',').map(Number)
  if (rgba?.length === 4) {
    const [r, g, b, a] = rgba
    return [r, g, b, a]
  }
  throw new Error(`--${name} is not a hex or rgba colour: ${value}`)
}

function over([r, g, b, a]: Rgba, [br, bg, bb]: Rgba): Rgba {
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a), 1]
}

function luminance([r, g, b]: Rgba): number {
  const [lr, lg, lb] = [r, g, b].map((c) => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
}

function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const WHITE_IMAGE: Rgba = [255, 255, 255, 1]

describe('media text tokens over the full-strength scrim', () => {
  const behindText = over(token('color-scrim-strong'), WHITE_IMAGE)

  it.each(['color-on-media', 'color-on-media-muted'])(
    '--%s reads at 4.5:1 over a white image',
    (name) => {
      expect(contrast(token(name), behindText)).toBeGreaterThanOrEqual(4.5)
    }
  )
})
