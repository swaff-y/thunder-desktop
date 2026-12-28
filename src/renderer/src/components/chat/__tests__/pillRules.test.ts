import { describe, expect, it } from 'vitest'

// TD-146: the chat pill button is thunder-core's .action-button, applied
// through PILL_BUTTON. A component that writes the pill rules out again
// (radius-xl, the border token and caption text in one rule) drifts from it
// and loses its focus ring; one that names .action-button itself skips the
// muted text that keeps the caption readable in Light.
const SOURCES = import.meta.glob<string>(['../**/*.tsx', '!../**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true
})

const PILL_DECLARATIONS = [
  /border-radius:\s*var\(--radius-xl\)/,
  /border:\s*1px solid var\(--color-border\)/,
  /font-size:\s*var\(--text-caption\)/
]

function selectorOf(rule: string): string {
  return rule.slice(0, rule.indexOf('{')).trim().split('\n').at(-1) ?? ''
}

describe('chat pill buttons', () => {
  it('reads the chat components', () => {
    expect(Object.keys(SOURCES)).toContain('../ChatPanel.tsx')
  })

  it('leave the pill rules to .action-button', () => {
    const offenders = Object.entries(SOURCES).flatMap(([file, text]) =>
      text
        .split('}')
        .filter((rule) => PILL_DECLARATIONS.every((declaration) => declaration.test(rule)))
        .map((rule) => `${file}: ${selectorOf(rule)}`)
    )

    expect(offenders).toEqual([])
  })

  it('take the class from PILL_BUTTON', () => {
    const offenders = Object.entries(SOURCES)
      .filter(([, text]) => text.includes('action-button'))
      .map(([file]) => file)

    expect(offenders).toEqual([])
  })
})
