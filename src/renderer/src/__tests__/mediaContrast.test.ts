import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Theme } from '../../../shared/settings'
import {
  BLACK,
  contrast,
  over,
  type Rgba,
  THEMES,
  tokenReader,
  tokenValueReader,
  WHITE
} from './colour'
import { themeCss } from './themeCss'

// TD-132, TD-147: tile names and descriptions sit on the overlay's gradient
// scrim, over an image or the placeholder. In every theme the scrim must be at
// full strength where the text starts, and the media tokens must read at WCAG
// AA (4.5:1) on it, even over a pure white image.
const token = tokenReader(themeCss)
const tokenValue = tokenValueReader(themeCss)
const overrides = readFileSync(resolve(__dirname, '../theme/bootstrap-overrides.css'), 'utf8')

// Electron keeps Chromium's default root font size; nothing in the app sets it.
const ROOT_FONT_PX = 16

const categoryListSource = readFileSync(resolve(__dirname, '../pages/CategoryList.tsx'), 'utf8')
const pageCss = (/<style>\{`([\s\S]*?)`\}<\/style>/.exec(categoryListSource)?.[1] ?? '').replace(
  /\/\*[\s\S]*?\*\//g,
  ''
)

type Declarations = Record<string, string>

// Whether a selector styles the overlay in this theme: it ends in
// `.dlc-overlay` and names no theme, or names this one.
function appliesToOverlay(selector: string, theme: Theme): boolean {
  if (!/\.dlc-overlay$/.test(selector)) return false
  const named = /data-theme\s*=\s*["']?(\w+)/.exec(selector)?.[1]
  return named === undefined || named === theme
}

// The `.dlc-overlay` declarations that apply in a theme, later rules on top.
function overlayDeclarations(theme: Theme): Declarations {
  if (pageCss.includes('@media')) throw new Error('the page CSS has an @media rule to account for')
  const declarations: Declarations = {}
  for (const [, selectorList, body] of pageCss.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (!selectorList.split(',').some((selector) => appliesToOverlay(selector.trim(), theme))) {
      continue
    }
    for (const [, property, value] of body.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) {
      declarations[property] = value.trim()
    }
  }
  return declarations
}

function declaration(declarations: Declarations, property: string): string {
  const value = declarations[property]
  if (!value) throw new Error(`.dlc-overlay has no ${property}`)
  return value
}

// A length in px, following var() through the overlay's own custom properties
// and then the theme's tokens.
function lengthPx(value: string, declarations: Declarations, theme: Theme): number {
  const reference = /^var\(--([\w-]+)\)$/.exec(value)?.[1]
  if (reference) {
    const next = declarations[`--${reference}`] ?? tokenValue(reference, theme)
    return lengthPx(next, declarations, theme)
  }
  const [, amount, unit] = /^([\d.]+)(px|rem)$/.exec(value) ?? []
  if (!amount) throw new Error(`not a px or rem length: ${value}`)
  return Number(amount) * (unit === 'rem' ? ROOT_FONT_PX : 1)
}

// Where the text starts, in px from the overlay's top.
function textTopPx(declarations: Declarations, theme: Theme): number {
  const top = declarations['padding-top'] ?? declaration(declarations, 'padding').split(/\s+/)[0]
  return lengthPx(top, declarations, theme)
}

// Where the top-to-bottom gradient reaches --color-scrim-strong, in px from
// the overlay's top, or Infinity when it only gets there at the bottom edge.
function fullStrengthAtPx(declarations: Declarations, theme: Theme): number {
  const background = declaration(declarations, 'background')
  const stop = /^linear-gradient\(transparent, var\(--color-scrim-strong\)(.*)\)$/.exec(
    background
  )?.[1]
  if (stop === undefined) throw new Error(`unexpected background: ${background}`)
  return stop.trim() ? lengthPx(stop.trim(), declarations, theme) : Infinity
}

// TD-154: a definition here would win over thunder-core's, which is the one
// measured below.
it.each(['color-on-media', 'color-on-media-muted', 'color-scrim-strong'])(
  "leaves --%s to thunder-core's stylesheet",
  (name) => {
    expect(overrides).not.toMatch(new RegExp(`--${name}\\s*:`))
  }
)

describe.each(THEMES)('tile text over the image in %s', (theme) => {
  const declarations = overlayDeclarations(theme)

  it('sits where the scrim is at full strength', () => {
    expect(fullStrengthAtPx(declarations, theme)).toBeLessThanOrEqual(
      textTopPx(declarations, theme)
    )
  })

  const backdrops: [string, Rgba][] = [
    ['a white image', WHITE],
    ['a black image', BLACK],
    ['the placeholder', token('color-bg-alt', theme)]
  ]

  describe.each(backdrops)('over %s', (_, backdrop) => {
    const behindText = over(token('color-scrim-strong', theme), backdrop)

    it.each(['color-on-media', 'color-on-media-muted'])('--%s reads at 4.5:1', (name) => {
      expect(contrast(token(name, theme), behindText)).toBeGreaterThanOrEqual(4.5)
    })
  })
})
