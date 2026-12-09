/**
 * TD-018: registers IPC handlers for the JSON settings store and
 * resolves the on-disk file path / defaults from Electron paths. The
 * pure I/O surface lives in `./settings-io` so this module — and its
 * `app.getPath` calls — stay out of vitest's node environment.
 */

import { app, ipcMain } from 'electron'
import { join } from 'node:path'
import { THUNDER_IPC_CHANNELS } from '../../preload/thunder-api'
import {
  DEFAULT_API_URL,
  DEFAULT_CONTEXT_URL,
  DEFAULT_DEV_API_URL,
  DEFAULT_DEV_CONTEXT_URL,
  DEFAULT_THEME_PREFERENCE,
  isThemePreference,
  LEGACY_DEV_API_URL,
  LEGACY_PROD_API_URL,
  resolveDefaultApiUrl,
  resolveDefaultContextUrl,
  type ThemePreference,
  type ThunderSettings
} from '../../shared/settings'
import {
  dropRetiredSettings,
  ensureSettingsFile,
  getSetting,
  migrateSetting,
  readSettings,
  setSetting
} from './settings-io'
// TD-063: filename lives in `userdata-seed` so the dev-profile seed
// list can't drift from the real path.
import { SETTINGS_FILENAME } from '../userdata-seed'

// Memoised after first access. `app.getPath()` is cheap, but we hit
// these on every IPC invocation and the values can't change after
// `app.whenReady()` — so cache them at first read. The lazy form
// (rather than top-level constants) is required because `app.getPath`
// throws if called before `app.whenReady()`.
let cachedPath: string | null = null
let cachedDefaults: ThunderSettings | null = null

function settingsPath(): string {
  if (cachedPath === null) {
    cachedPath = join(app.getPath('userData'), SETTINGS_FILENAME)
  }
  return cachedPath
}

/**
 * Single source of truth for the shipped defaults. Exported because
 * `browser-download.ts` reads settings through the same file and would
 * otherwise keep its own copy — a drift trap now that TD-052 has taken
 * the record past two fields.
 */
export function defaults(): ThunderSettings {
  if (cachedDefaults === null) {
    cachedDefaults = {
      // TD-060: dev backend for unpackaged runs unless `-prod` was
      // passed; packaged builds are always prod.
      apiUrl: resolveDefaultApiUrl({ isPackaged: app.isPackaged, argv: process.argv }),
      downloadFolder: join(app.getPath('downloads'), 'Thunder'),
      // TD-065: paired with `apiUrl` — thunder-context forwards the
      // caller's Halo token, so a dev API URL with a prod context URL is
      // a 401 on every question.
      contextUrl: resolveDefaultContextUrl({ isPackaged: app.isPackaged, argv: process.argv }),
      chatEnabled: false,
      // TD-094: off, so upgrading never locks a user out of their own app.
      requireTouchIdOnLaunch: false,
      // TD-112: Original, so upgrading changes nothing.
      theme: DEFAULT_THEME_PREFERENCE
    }
  }
  return cachedDefaults
}

/**
 * TD-065: main-process only. Read per request rather than cached so a
 * Settings change takes effect on the next call instead of the next app
 * launch.
 */
export function resolveContextUrl(): string {
  return getSetting(settingsPath(), defaults(), 'contextUrl')
}

/**
 * TD-094: the Halo backend a Touch ID replay posts to, read the same way
 * and for the same reason — the session it mints has to come from the
 * backend the dead one was minted on.
 */
export function resolveApiUrl(): string {
  return getSetting(settingsPath(), defaults(), 'apiUrl')
}

/**
 * TD-054: main-process only. Read per turn for the same reason as
 * {@link resolveContextUrl} — flipping the chat off should take effect
 * on the next question rather than the next launch.
 */
export function resolveChatSettings(): Pick<ThunderSettings, 'chatEnabled'> {
  return { chatEnabled: readSettings(settingsPath(), defaults()).chatEnabled }
}

/**
 * TD-112: main-process only. The window's `backgroundColor` reads it before
 * the renderer's first paint.
 */
export function resolveThemePreference(): ThemePreference {
  return readSettings(settingsPath(), defaults()).theme
}

// The persistable keys and the type each one accepts. A table rather
// than a list plus a special case, so adding a non-string field is a
// one-line entry here instead of another branch in `isValidValue` —
// and so a field added to `ThunderSettings` without a matching entry
// fails to compile rather than silently becoming unsettable.
const FIELD_TYPES: Record<keyof ThunderSettings, 'string' | 'boolean' | 'theme'> = {
  apiUrl: 'string',
  downloadFolder: 'string',
  userAgent: 'string',
  contextUrl: 'string',
  chatEnabled: 'boolean',
  requireTouchIdOnLaunch: 'boolean',
  theme: 'theme'
}

function isValidKey(key: unknown): key is keyof ThunderSettings {
  return typeof key === 'string' && Object.hasOwn(FIELD_TYPES, key)
}

/**
 * `contextUrl` is an outbound request target, so it is validated here
 * and not only in the Settings modal — the renderer's check is a UX
 * affordance, and main must not trust it. Restricting the scheme keeps
 * `file:`/`data:` and similar out of the field.
 */
function isValidHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value)
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

// Booleans must accept `false` — a truthiness or length check would
// reject the chat toggle's off state outright. Strings must be
// non-empty.
//
// `userAgent` is optional in the schema, but "absent" means the key
// isn't present at all — IPC drops `undefined` arguments anyway, so we
// don't try to support `set('userAgent', undefined)` as a clear path. A
// dedicated `settings:clear` channel would be the right shape if that's
// ever needed.
function isValidValue(key: keyof ThunderSettings, value: unknown): boolean {
  if (FIELD_TYPES[key] === 'boolean') return typeof value === 'boolean'
  if (FIELD_TYPES[key] === 'theme') return isThemePreference(value)
  if (typeof value !== 'string' || value.length === 0) return false
  if (key === 'contextUrl') return isValidHttpUrl(value)
  return true
}

export function registerSettingsHandlers(): void {
  // Seeds the file with defaults on first launch (and rewrites it if
  // the existing file is unparseable) so the renderer's first read
  // always returns a coherent record.
  ensureSettingsFile(settingsPath(), defaults())
  // TD-029/TD-051: rewrite either previously shipped `execute-api`
  // default to the current managed-domain default for users upgrading
  // from an older build. Idempotent — a no-op once the value has been
  // rewritten or if the user set a custom override.
  //
  // TD-060: unpackaged runs additionally flip an untouched *current*
  // default to the other one, so toggling `-prod` retargets a settings
  // file that already exists — without it, the new dev default would
  // only ever apply on a machine that has never launched the app. A
  // URL the developer typed into Settings is still left alone, and
  // packaged builds keep the legacy-only list so a deliberate
  // halo-dev override there survives a restart.
  const shippedDefaults = app.isPackaged
    ? []
    : [DEFAULT_API_URL, DEFAULT_DEV_API_URL].filter((url) => url !== defaults().apiUrl)
  migrateSetting(settingsPath(), defaults(), 'apiUrl', [
    LEGACY_DEV_API_URL,
    LEGACY_PROD_API_URL,
    ...shippedDefaults
  ])

  // TD-065: the three keys the cutover retired. Rewriting the file
  // drops them and fills in `contextUrl` from the shipped defaults —
  // deliberately *not* carrying a hand-typed `mcpUrl` across, because a
  // halo-mcp endpoint is not a thunder-context one and pointing the
  // chat at it would fail every question with a stale URL the user
  // never chose.
  dropRetiredSettings(settingsPath(), defaults())

  // TD-066's retarget, for `contextUrl`. No legacy list of its own — it
  // has only ever shipped the two current defaults, so those are the
  // untouched values to flip. Packaged builds migrate nothing, so a
  // deliberate override there survives a restart.
  const shippedContextDefaults = app.isPackaged
    ? []
    : [DEFAULT_CONTEXT_URL, DEFAULT_DEV_CONTEXT_URL].filter((url) => url !== defaults().contextUrl)
  migrateSetting(settingsPath(), defaults(), 'contextUrl', shippedContextDefaults)

  ipcMain.handle(THUNDER_IPC_CHANNELS.settingsGetAll, async () => {
    return readSettings(settingsPath(), defaults())
  })

  ipcMain.handle(THUNDER_IPC_CHANNELS.settingsGet, async (_event, key: unknown) => {
    if (!isValidKey(key)) {
      throw new Error(`[settings] unknown key: ${String(key)}`)
    }
    return getSetting(settingsPath(), defaults(), key)
  })

  ipcMain.handle(THUNDER_IPC_CHANNELS.settingsSet, async (_event, key: unknown, value: unknown) => {
    if (!isValidKey(key)) {
      throw new Error(`[settings] unknown key: ${String(key)}`)
    }
    if (!isValidValue(key, value)) {
      throw new Error(`[settings] invalid value for ${key}`)
    }
    setSetting(settingsPath(), defaults(), key, value as ThunderSettings[typeof key])
  })
}
