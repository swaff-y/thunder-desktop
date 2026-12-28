import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast, over, THEMES, tokenReader } from './colour'
import { themeCss } from './themeCss'

// TD-146: the chat pills are thunder-core's .action-button with the
// .action-button--muted text modifier, because .action-button's own
// --color-accent-light caption reads at about 2.3:1 on Light's surface.
// Checked on the drawer surface only: the overlay header's pills sit on
// --color-bg-alt, where muted text reads 4.42:1 in Light, as it did before.
const overrides = readFileSync(resolve(__dirname, '../theme/bootstrap-overrides.css'), 'utf8')
const token = tokenReader(themeCss)

function restingColourToken(): string {
  const rule = /\.action-button--muted\s*\{([^}]*)\}/.exec(overrides)?.[1] ?? ''
  const name = /color:\s*var\(--([\w-]+)\)/.exec(rule)?.[1]
  if (!name) throw new Error('.action-button--muted sets no colour token')
  return name
}

describe.each(THEMES)('muted pill text in %s', (theme) => {
  it('reads at 4.5:1 on the drawer surface', () => {
    const surface = over(token('color-surface', theme), token('color-bg', theme))
    const text = over(token(restingColourToken(), theme), surface)

    expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5)
  })
})
