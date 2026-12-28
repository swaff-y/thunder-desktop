import { describe, expect, it } from 'vitest'

// TD-146: the chat pill button is thunder-core's .action-button. A component
// that writes the pill out again (radius-xl, the border token and caption
// text in one rule) drifts from it and loses its focus ring.
const SOURCES = import.meta.glob<string>(['../*.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true
})

const PILL_DECLARATIONS = [
  /border-radius:\s*var\(--radius-xl\)/,
  /border:\s*1px solid var\(--color-border\)/,
  /font-size:\s*var\(--text-caption\)/
]

describe('chat pill buttons', () => {
  it('leave the pill rules to .action-button', () => {
    const offenders = Object.entries(SOURCES).flatMap(([file, text]) =>
      text
        .split('}')
        .filter((rule) => PILL_DECLARATIONS.every((declaration) => declaration.test(rule)))
        .map((rule) => `${file}: ${rule.slice(0, rule.indexOf('{')).trim().split('\n').at(-1)}`)
    )

    expect(Object.keys(SOURCES).length).toBeGreaterThan(5)
    expect(offenders).toEqual([])
  })
})
