import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast, over, THEMES, tokenReader } from './colour'
import { themeCss } from './themeCss'

// TD-152: the chat pills take their caption colour from thunder-core's
// .action-button. Some of them are links, and the app's a:hover outranks
// .action-button, so a hovered link pill takes its colour from the app's own
// rule instead. Every pill sits on --color-surface: the drawer, the cards and
// the overlay all paint it.
const overrides = readFileSync(resolve(__dirname, '../theme/bootstrap-overrides.css'), 'utf8')
const token = tokenReader(themeCss)

function captionToken(css: string, selector: string): string {
  const start = css.indexOf(`\n${selector} {`)
  const rule = start === -1 ? '' : css.slice(start, css.indexOf('}', start))
  const name = /[\s;{]color:\s*var\(--([\w-]+)\)/.exec(rule)?.[1]
  if (!name) throw new Error(`${selector} sets no colour token`)
  return name
}

const CAPTIONS = [
  { pill: 'pill', css: themeCss, selector: '.action-button' },
  { pill: 'hovered link pill', css: overrides, selector: 'a.action-button:hover' }
]

describe.each(THEMES)('chat pill captions in %s', (theme) => {
  it.each(CAPTIONS)('$pill reads at 4.5:1 on the drawer surface', ({ css, selector }) => {
    const surface = over(token('color-surface', theme), token('color-bg', theme))
    const text = over(token(captionToken(css, selector), theme), surface)

    expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5)
  })
})
