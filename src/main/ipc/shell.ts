/**
 * TD-021: renderer → main bridge for `shell.openExternal`. The
 * embedded `<webview>` in the Browser tab catches `new-window` events
 * for non-`http(s)` URLs (`mailto:`, `tel:`, etc.) and asks main to
 * hand them to the OS. The renderer never touches `electron.shell`
 * directly — every URL passes through {@link openExternalIfAllowed}'s
 * allowlist so a compromised page can't drive arbitrary local handlers
 * (`file:`, `javascript:`, `chrome:`).
 *
 * Lifted from halo-desktop's `window.ts`; the allowlist is broader
 * here because this path serves user-clicked links inside the embedded
 * browser (where `mailto:`/`tel:` are legitimate), not the chrome's
 * own window-open handler.
 *
 * TD-110: chat image tiles go to halo-browser through {@link openInHaloBrowser}.
 */

import { ipcMain, shell } from 'electron'
import { THUNDER_IPC_CHANNELS } from '../../preload/thunder-api'

const ALLOWED_EXTERNAL_SCHEMES = new Set(['https:', 'http:', 'mailto:', 'tel:'])
const WEB_SCHEMES = new Set(['https:', 'http:'])

function parseAllowedUrl(rawUrl: string, allowed: ReadonlySet<string>): URL | null {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    console.warn(`[shell] blocked external navigation to unparseable URL: ${rawUrl}`)
    return null
  }
  if (!allowed.has(url.protocol)) {
    console.warn(`[shell] blocked external navigation to disallowed scheme: ${url.protocol}`)
    return null
  }
  return url
}

export function openExternalIfAllowed(rawUrl: string): boolean {
  if (parseAllowedUrl(rawUrl, ALLOWED_EXTERNAL_SCHEMES) === null) return false
  void shell.openExternal(rawUrl)
  return true
}

const HALO_BROWSER_OPEN = 'halo-browser://open?url='

/**
 * The renderer supplies only the page URL. Main builds the `halo-browser:`
 * URL itself, so a compromised renderer cannot aim the scheme at anything
 * but an http(s) page. `openExternal` rejects when no app has registered
 * the scheme, which is the cue to fall back to the OS default browser.
 */
export async function openInHaloBrowser(rawUrl: string): Promise<boolean> {
  const url = parseAllowedUrl(rawUrl, WEB_SCHEMES)
  if (url === null) return false
  try {
    await shell.openExternal(HALO_BROWSER_OPEN + encodeURIComponent(url.href))
    return true
  } catch (error) {
    console.warn('[shell] halo-browser did not open, falling back to the default browser', error)
    return openExternalIfAllowed(url.href)
  }
}

export function registerShellHandlers(): void {
  ipcMain.handle(THUNDER_IPC_CHANNELS.shellOpenExternal, async (_event, url: unknown) => {
    if (typeof url !== 'string' || url.length === 0) {
      throw new Error('[shell] open-external requires a non-empty string URL')
    }
    return openExternalIfAllowed(url)
  })
  ipcMain.handle(THUNDER_IPC_CHANNELS.shellOpenInHaloBrowser, async (_event, url: unknown) => {
    if (typeof url !== 'string' || url.length === 0) {
      throw new Error('[shell] open-in-halo-browser requires a non-empty string URL')
    }
    return openInHaloBrowser(url)
  })
}
