import { describe, expect, it } from 'vitest'

// TD-112: a colour from Original's palette written straight into a component
// stays dark under Light. The palettes live in variables.css; everything else
// reads them through var(--color-*). `THEME_BACKGROUND` (shared/settings.ts)
// repeats the three `--color-bg` values for the window, but that file sits
// outside this glob.
const ORIGINAL_LITERAL =
  /#(0f172a|1a1a2e|161b22|1e293b|334155|94a3b8|64748b|0ea5e9|38bdf8|0369a1)\b|rgba\((14, 165, 233|15, 23, 42|148, 163, 184),/i

const SOURCES = import.meta.glob<string>(
  ['../**/*.{ts,tsx,css}', '!../**/__tests__/**', '!../theme/variables.css'],
  { query: '?raw', import: 'default', eager: true }
)

describe('theme literals', () => {
  it('leaves no Original palette colour outside the palette', () => {
    const offenders = Object.entries(SOURCES).flatMap(([file, text]) =>
      text
        .split('\n')
        .map((line, i) => (ORIGINAL_LITERAL.test(line) ? `${file}:${i + 1}: ${line.trim()}` : null))
        .filter(Boolean)
    )

    expect(Object.keys(SOURCES).length).toBeGreaterThan(50)
    expect(offenders).toEqual([])
  })
})
