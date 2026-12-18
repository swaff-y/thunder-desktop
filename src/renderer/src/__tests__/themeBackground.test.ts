import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { THEME_BACKGROUND, type Theme, type ThemePreference } from '../../../shared/settings'

// TD-112: the window paints THEME_BACKGROUND before the renderer's CSS loads,
// so this proves the token it reads is the one thunder-core renders as each
// palette's --color-bg. Read from disk because vitest's CSS pipeline returns
// an empty string for `?raw` imports.
const themeCss = readFileSync(
  createRequire(import.meta.url).resolve('@swaff-y/thunder-core/theme.css'),
  'utf8'
)

function paletteBackground(theme: Theme): string | undefined {
  const block = new RegExp(`:root\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`).exec(themeCss)
  return block?.[1].match(/--color-bg:\s*(#[0-9a-f]{3,8})\s*;/i)?.[1]
}

describe('THEME_BACKGROUND', () => {
  it.each(Object.entries(THEME_BACKGROUND) as [Theme, string][])(
    'matches the %s palette --color-bg',
    (theme, background) => {
      expect(paletteBackground(theme)?.toLowerCase()).toBe(background.toLowerCase())
    }
  )
})

// TD-133: enforced by `npm run typecheck`, so a palette thunder-core adds or
// renames fails the build until THEME_PREFERENCES lists it.
describe('THEME_PREFERENCES', () => {
  it("offers exactly thunder-core's palettes besides system", () => {
    expectTypeOf<Exclude<ThemePreference, 'system'>>().toEqualTypeOf<Theme>()
  })
})
