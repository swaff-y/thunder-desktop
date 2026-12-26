import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

// Read from disk because vitest's CSS pipeline returns an empty string for
// `?raw` imports.
export const themeCss = readFileSync(
  createRequire(import.meta.url).resolve('@swaff-y/thunder-core/theme.css'),
  'utf8'
)
