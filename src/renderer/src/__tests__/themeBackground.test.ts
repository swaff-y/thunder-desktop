import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { THEME_BACKGROUND, type Theme } from '../../../shared/settings'

// TD-112: the window paints THEME_BACKGROUND before the renderer's CSS loads,
// so each value has to equal that palette's --color-bg. Read from disk because
// vitest's CSS pipeline returns an empty string for `variables.css?raw`.
const variablesCss = readFileSync(resolve(__dirname, '../theme/variables.css'), 'utf8')

function paletteBackground(theme: Theme): string | undefined {
  const block = new RegExp(`:root\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`).exec(variablesCss)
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
