import { shell, type WebContents } from 'electron'

type OwnPageCheck = (target: string) => boolean

function parseUrl(raw: string): URL | null {
  try {
    return new URL(raw)
  } catch {
    return null
  }
}

function ownPageCheck(appUrl: string): OwnPageCheck {
  const app = new URL(appUrl)
  return (target) => {
    const url = parseUrl(target)
    if (!url) return false
    // file: origins are opaque ("null"), so every file: URL would share one origin.
    if (app.protocol === 'file:') {
      return url.protocol === 'file:' && url.pathname === app.pathname
    }
    return url.origin === app.origin
  }
}

/**
 * Keeps the main window on its own renderer page. New windows are always
 * denied, and http(s) targets are handed to the system browser instead.
 */
export function guardAppWindow(contents: WebContents, appUrl: string): void {
  const isOwnPage = ownPageCheck(appUrl)

  contents.setWindowOpenHandler(({ url }) => {
    const parsed = parseUrl(url)
    if (parsed && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  contents.on('will-navigate', (event, url) => {
    if (!isOwnPage(url)) event.preventDefault()
  })
}
