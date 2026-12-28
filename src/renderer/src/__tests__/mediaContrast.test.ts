import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Theme } from '../../../shared/settings'
import { contrast, over, type Rgba, THEMES, tokenReader, WHITE } from './colour'
import { themeCss } from './themeCss'

// TD-132, TD-147: tile names and descriptions sit on the overlay's gradient
// scrim, over an image or the placeholder. In every theme the scrim must be at
// full strength where the text starts, and the media tokens must read at WCAG
// AA (4.5:1) on it, even over a pure white image.
const css = [
  themeCss,
  readFileSync(resolve(__dirname, '../theme/bootstrap-overrides.css'), 'utf8')
].join('\n')
const token = tokenReader(css)

const categoryListSource = readFileSync(resolve(__dirname, '../pages/CategoryList.tsx'), 'utf8')
const pageCss = (/<style>\{`([\s\S]*?)`\}<\/style>/.exec(categoryListSource)?.[1] ?? '').replace(
  /\/\*[\s\S]*?\*\//g,
  ''
)

type Declarations = Record<string, string>

// The `.dlc-overlay` declarations that apply in a theme: the base rule, then
// any `:root[data-theme="<theme>"] .dlc-overlay` rule on top.
function overlayDeclarations(theme: Theme): Declarations {
  const selectors = ['.dlc-overlay', `:root[data-theme="${theme}"] .dlc-overlay`]
  const declarations: Declarations = {}
  for (const [, selector, body] of pageCss.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (!selectors.includes(selector.trim())) continue
    for (const [, property, value] of body.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) {
      declarations[property] = value.trim()
    }
  }
  return declarations
}

// A length in px, following var() through the overlay's own custom properties
// and then thunder-core's tokens.
function lengthPx(value: string, declarations: Declarations): number {
  const reference = /^var\((--[\w-]+)\)$/.exec(value)?.[1]
  if (reference) {
    const next =
      declarations[reference] ?? new RegExp(`${reference}:\\s*([^;]+);`).exec(css)?.[1].trim()
    if (!next) throw new Error(`${reference} is not defined`)
    return lengthPx(next, declarations)
  }
  const [, amount, unit] = /^([\d.]+)(px|rem)$/.exec(value) ?? []
  if (!amount) throw new Error(`not a px or rem length: ${value}`)
  return Number(amount) * (unit === 'rem' ? 16 : 1)
}

// Where the gradient reaches --color-scrim-strong, in px from the overlay's
// top, or Infinity when it only gets there at the overlay's bottom edge.
function fullStrengthAtPx(declarations: Declarations): number {
  const stop = /var\(--color-scrim-strong\)(.*)\)$/.exec(declarations.background)?.[1]
  if (stop === undefined) throw new Error(`unexpected background: ${declarations.background}`)
  return stop.trim() ? lengthPx(stop.trim(), declarations) : Infinity
}

describe.each(THEMES)('tile text over the image in %s', (theme) => {
  const declarations = overlayDeclarations(theme)
  const textTop = lengthPx(declarations.padding.split(/\s+/)[0], declarations)

  it('sits where the scrim is at full strength', () => {
    expect(fullStrengthAtPx(declarations)).toBeLessThanOrEqual(textTop)
  })

  const backdrops: [string, Rgba][] = [
    ['a white image', WHITE],
    ['a black image', [0, 0, 0, 1]],
    ['the placeholder', token('color-bg-alt', theme)]
  ]

  describe.each(backdrops)('over %s', (_, backdrop) => {
    const behindText = over(token('color-scrim-strong'), backdrop)

    it.each(['color-on-media', 'color-on-media-muted'])('--%s reads at 4.5:1', (name) => {
      expect(contrast(token(name), behindText)).toBeGreaterThanOrEqual(4.5)
    })
  })
})
