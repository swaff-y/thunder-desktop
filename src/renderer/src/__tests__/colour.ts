import { THEME_BACKGROUND, type Theme } from '../../../shared/settings'

export type Rgba = [number, number, number, number]

export const WHITE: Rgba = [255, 255, 255, 1]
export const BLACK: Rgba = [0, 0, 0, 1]

export const THEMES = Object.keys(THEME_BACKGROUND) as Theme[]

// The body of thunder-core's `:root[data-theme="<theme>"]` palette block.
export function themeBlock(css: string, theme: Theme): string | undefined {
  return new RegExp(`:root\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`).exec(css)?.[1]
}

// Looks a token's raw value up in the theme's own block first, then in the
// first definition anywhere in the CSS (the theme-invariant :root block).
export function tokenValueReader(css: string): (name: string, theme?: Theme) => string {
  return (name, theme) => {
    const pattern = new RegExp(`--${name}:\\s*([^;]+);`)
    const themed = theme && pattern.exec(themeBlock(css, theme) ?? '')?.[1]
    const value = themed || pattern.exec(css)?.[1]
    if (!value) throw new Error(`--${name} is not defined${theme ? ` for ${theme}` : ''}`)
    return value.trim()
  }
}

export function tokenReader(css: string): (name: string, theme?: Theme) => Rgba {
  const value = tokenValueReader(css)
  return (name, theme) => parseColour(value(name, theme))
}

function parseColour(value: string): Rgba {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1]
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16))
    return [r, g, b, 1]
  }
  const rgba = /^rgba\(([^)]+)\)$/.exec(value)?.[1].split(',').map(Number)
  if (rgba?.length === 4) {
    const [r, g, b, a] = rgba
    return [r, g, b, a]
  }
  throw new Error(`not a hex or rgba colour: ${value}`)
}

export function over([r, g, b, a]: Rgba, [br, bg, bb]: Rgba): Rgba {
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a), 1]
}

function luminance([r, g, b]: Rgba): number {
  const [lr, lg, lb] = [r, g, b].map((c) => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
}

export function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
