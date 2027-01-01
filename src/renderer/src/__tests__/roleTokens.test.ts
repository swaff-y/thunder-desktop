import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// TD-148: thunder-core 3.0.0 removes its white text token, and a removed CSS
// variable fails silently. The pattern is built in pieces so this file passes
// the ticket's own grep over src. Text on the accent uses --color-text-on-accent,
// text over an image or video uses --color-on-media.
const SCRIPTS = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true
})
// vitest's CSS pipeline returns an empty string for `?raw`, so read CSS from disk.
const STYLESHEETS = Object.fromEntries(
  Object.keys(
    import.meta.glob(['../**/*.css', '!../**/__tests__/**'], { query: '?url', eager: true })
  ).map((file) => [file, readFileSync(resolve(__dirname, file), 'utf8')])
)
const SOURCES: Record<string, string> = { ...SCRIPTS, ...STYLESHEETS }

function offendingLines(pattern: RegExp): string[] {
  return Object.entries(SOURCES).flatMap(([file, text]) =>
    text
      .split('\n')
      .flatMap((line, i) => (pattern.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : []))
  )
}

const REMOVED_TOKEN = new RegExp(['white' + 'Text', 'white' + '-text'].join('|'))

// TD-142: thunder-core owns the button roles, so a local rule would undo its
// contrast-checked colours. Selectors only; layout rules on these classes
// elsewhere are not role colours.
const SHARED_ROLE_RULE =
  /^\s*\.btn-(primary|cta|danger|success|surface|outline(-primary)?)\b[^;{]*[,{]\s*$/
const OBSOLETE_VARIANT = /variant="outline-primary"|className="[^"]*\bbtn-cta\b/

// TD-154: a local definition would hide thunder-core's, which is the one
// mediaContrast.test.ts measures. The optional quote covers inline styles.
const SHARED_MEDIA_TOKEN = /--color-(on-media-muted|scrim-strong)['"]?\s*:/

describe('role tokens', () => {
  it('leaves no use of the token 3.0.0 removes', () => {
    expect(Object.keys(SCRIPTS).length).toBeGreaterThan(50)
    expect(Object.keys(STYLESHEETS)).toContain('../theme/bootstrap-overrides.css')
    expect(offendingLines(REMOVED_TOKEN)).toEqual([])
  })

  it('leaves the shared button roles to thunder-core', () => {
    expect(offendingLines(SHARED_ROLE_RULE)).toEqual([])
  })

  it('leaves the shared media tokens to thunder-core', () => {
    expect(offendingLines(SHARED_MEDIA_TOKEN)).toEqual([])
  })

  it('names the shared roles by variant rather than className', () => {
    expect(offendingLines(OBSOLETE_VARIANT)).toEqual([])
  })
})
