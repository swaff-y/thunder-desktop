/**
 * Pure credential storage logic — reads/writes a single credential record
 * to a JSON file. Encrypt/decrypt is injected so the module is testable
 * under vitest without Electron's safeStorage.
 *
 * In production, `auth.ts` passes `safeStorage.encryptString` /
 * `safeStorage.decryptString` as the crypto adapter. The encrypted blobs
 * are base64-encoded for safe JSON serialization.
 *
 * On-disk schema (stored at `<userData>/thunder-desktop-credentials.enc`):
 * ```json
 * {
 *   "encrypted": true,
 *   "token": "<base64 ciphertext or plaintext>",
 *   "apiKey": "...",
 *   "email": "...",
 *   "refreshToken": "..."
 * }
 * ```
 *
 * The `encrypted` flag pins each record to the encryption mode it was
 * written under. Without it, a record written under safeStorage would be
 * returned verbatim (as base64 ciphertext) on a system where safeStorage
 * has since become unavailable — silently handing the renderer garbage
 * "credentials" that fail every API call. With the flag, the read path
 * refuses mismatched records and forces the user to re-login.
 *
 * Single-env: Thunder Desktop only talks to one Halo backend, so we store
 * a single record (unlike halo-desktop which keys creds by env).
 */

import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { errorMessage } from '../../shared/errors'

export interface StoredCredentials {
  token: string
  apiKey: string
  /** Optional — pre-TD-030 migrations only carry token + apiKey. */
  email?: string
  /**
   * TD-093: the refresh token `POST /v1/refresh` mints new access tokens
   * from. Present iff the user opted into "Stay signed in" at login time.
   * Replaces the password TD-030 kept here — good for one 30-day Halo
   * session rather than for signing in anywhere, forever.
   */
  refreshToken?: string
}

/**
 * TD-093: what a read can hand back, which is a superset of what
 * {@link setCredentials} will write. A record written before TD-093 carries
 * the user's `password` and no refresh token; the renderer's boot check
 * trades it for one, once, and the field never appears on disk again.
 * Nothing but that migration may read it.
 */
export interface MigratableCredentials extends StoredCredentials {
  password?: string
}

/** The two values a signed request needs. */
export type RequestCredentials = Pick<StoredCredentials, 'token' | 'apiKey'>

export interface CryptoAdapter {
  encrypt: (plaintext: string) => Buffer
  decrypt: (ciphertext: Buffer) => string
  isAvailable: () => boolean
}

interface OnDiskCredentials {
  encrypted: boolean
  token: string
  apiKey: string
  email?: string
  refreshToken?: string
  /** Pre-TD-093 records only. Read for the migration, never written. */
  password?: string
}

function readFile(path: string): OnDiskCredentials | null {
  try {
    if (!existsSync(path)) return null
    return JSON.parse(readFileSync(path, 'utf-8')) as OnDiskCredentials
  } catch {
    return null
  }
}

function writeFile(filePath: string, data: OnDiskCredentials): void {
  const content = JSON.stringify(data, null, 2)
  const tmpPath = join(dirname(filePath), `.creds-${Date.now()}.tmp`)
  writeFileSync(tmpPath, content, { encoding: 'utf-8', mode: 0o600 })
  renameSync(tmpPath, filePath)
}

/**
 * The stored record, or `null` if there isn't a usable one.
 *
 * Encryption-mode mismatch: the record was written encrypted but
 * safeStorage is no longer available (e.g. user moved their profile
 * between machines), or it was written plaintext but we now have
 * safeStorage and would garble it. Either way, refuse — the renderer
 * will treat us as logged-out and the user re-logs in.
 *
 * A legacy plaintext record on a system that now has safeStorage is
 * honoured once; future writes will encrypt it.
 */
function readUsableFile(path: string, crypto: CryptoAdapter): OnDiskCredentials | null {
  const entry = readFile(path)
  if (!entry?.token || !entry?.apiKey) return null
  if (entry.encrypted && !crypto.isAvailable()) {
    console.warn('[auth-io] stored credentials are encrypted but safeStorage is unavailable')
    return null
  }
  return entry
}

/**
 * TD-053: the access token on its own, for the halo-mcp client's
 * per-request read. {@link getCredentials} would also decrypt the api
 * key, the email and — when "Stay signed in" is on — the refresh token,
 * materialising all three in main-process memory on every outbound HTTP
 * request for no reason. TD-093 swapped the credential at rest and left
 * this a one-field read.
 */
export function getToken(path: string, crypto: CryptoAdapter): string | null {
  const entry = readUsableFile(path, crypto)
  if (entry === null) return null
  if (!entry.encrypted) return entry.token
  try {
    return crypto.decrypt(Buffer.from(entry.token, 'base64'))
  } catch (error) {
    console.error('[auth-io] failed to decrypt credentials:', errorMessage(error))
    return null
  }
}

/**
 * TD-117: the access token and api key, for the proxy header hook's
 * per-request read. Like {@link getToken}, it leaves the email and refresh
 * token sealed; {@link getCredentials} would decrypt both for nothing.
 */
export function getRequestCredentials(
  path: string,
  crypto: CryptoAdapter
): RequestCredentials | null {
  const entry = readUsableFile(path, crypto)
  if (entry === null) return null
  if (!entry.encrypted) return { token: entry.token, apiKey: entry.apiKey }
  try {
    return {
      token: crypto.decrypt(Buffer.from(entry.token, 'base64')),
      apiKey: crypto.decrypt(Buffer.from(entry.apiKey, 'base64'))
    }
  } catch (error) {
    console.error('[auth-io] failed to decrypt credentials:', errorMessage(error))
    return null
  }
}

export function getCredentials(path: string, crypto: CryptoAdapter): MigratableCredentials | null {
  const entry = readUsableFile(path, crypto)
  if (entry === null) return null

  try {
    if (!entry.encrypted) {
      return {
        token: entry.token,
        apiKey: entry.apiKey,
        email: entry.email,
        refreshToken: entry.refreshToken,
        password: entry.password
      }
    }
    return {
      token: crypto.decrypt(Buffer.from(entry.token, 'base64')),
      apiKey: crypto.decrypt(Buffer.from(entry.apiKey, 'base64')),
      email: entry.email ? crypto.decrypt(Buffer.from(entry.email, 'base64')) : undefined,
      refreshToken: entry.refreshToken
        ? crypto.decrypt(Buffer.from(entry.refreshToken, 'base64'))
        : undefined,
      password: entry.password ? crypto.decrypt(Buffer.from(entry.password, 'base64')) : undefined
    }
  } catch (error) {
    console.error('[auth-io] failed to decrypt credentials:', errorMessage(error))
    return null
  }
}

export function setCredentials(
  path: string,
  crypto: CryptoAdapter,
  creds: StoredCredentials
): void {
  let payload: OnDiskCredentials
  if (crypto.isAvailable()) {
    payload = {
      encrypted: true,
      token: crypto.encrypt(creds.token).toString('base64'),
      apiKey: crypto.encrypt(creds.apiKey).toString('base64'),
      ...(creds.email !== undefined && {
        email: crypto.encrypt(creds.email).toString('base64')
      }),
      ...(creds.refreshToken !== undefined && {
        refreshToken: crypto.encrypt(creds.refreshToken).toString('base64')
      })
    }
  } else {
    console.warn('[auth-io] safeStorage unavailable — refusing to persist refresh token')
    payload = {
      encrypted: false,
      token: creds.token,
      apiKey: creds.apiKey,
      ...(creds.email !== undefined && { email: creds.email })
    }
  }
  writeFile(path, payload)
}

export function clearCredentials(path: string): void {
  if (!existsSync(path)) return
  try {
    unlinkSync(path)
  } catch (error) {
    console.error('[auth-io] failed to clear credentials:', errorMessage(error))
  }
}
