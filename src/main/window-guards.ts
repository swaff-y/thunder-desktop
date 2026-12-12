import type { WebContents } from 'electron'
import { openExternalIfAllowed } from './ipc/shell'

function isAppPage(app: URL, target: string): boolean {
  let url: URL
  try {
    url = new URL(target)
  } catch {
    return false
  }
  // file: origins are opaque ("null"), so every file: URL would share one origin.
  if (app.protocol === 'file:') {
    return url.protocol === 'file:' && url.host === app.host && url.pathname === app.pathname
  }
  return url.origin === app.origin
}

/**
 * Keeps the main window on its own renderer page. New windows are always
 * denied, and a link the user could legitimately open goes to the OS through
 * the same allowlist as the renderer's `shell.openExternal` bridge.
 */
export function guardAppWindow(contents: WebContents, appUrl: string): void {
  const app = new URL(appUrl)

  contents.setWindowOpenHandler(({ url }) => {
    openExternalIfAllowed(url)
    return { action: 'deny' }
  })

  contents.on('will-navigate', (event, url) => {
    if (!isAppPage(app, url)) event.preventDefault()
  })
}
