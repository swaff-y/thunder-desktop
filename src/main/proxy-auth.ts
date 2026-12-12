import { session } from 'electron'
import { resolveProxyCredentials } from './ipc/auth'
import type { RequestCredentials } from './ipc/auth-io'
import { resolveApiUrl } from './ipc/settings'

function parseUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

/**
 * TD-117: whether `url` is a `v1/proxy/` request on the API. Compares
 * parsed URLs, so host case, a default port and a missing trailing slash on
 * `apiUrl` cannot make the check miss or match another host. `apiUrl` may
 * carry a path prefix, such as a stage, which the request path must keep.
 * Unparseable input is not a proxy request.
 */
export function isProxyRequest(url: string, apiUrl: string): boolean {
  const request = parseUrl(url)
  const api = parseUrl(apiUrl)
  if (request === null || api === null) return false
  if (request.origin !== api.origin) return false
  const prefix = api.pathname.endsWith('/') ? api.pathname : `${api.pathname}/`
  return request.pathname.startsWith(`${prefix}v1/proxy/`)
}

/**
 * TD-117: the headers Halo's Cognito authorizer reads on `/v1/proxy/*`.
 * A `<video src>` cannot set headers, so main adds them.
 */
export function proxyAuthHeaders(creds: RequestCredentials): Record<string, string> {
  return { Authorization: `Bearer ${creds.token}`, 'x-api-key': creds.apiKey }
}

/**
 * TD-117: signs the default session's proxy requests. Electron keeps a
 * single `onBeforeSendHeaders` listener per session, so this hook owns
 * `defaultSession`'s and new request-header logic extends it. The match
 * pattern is broad because it cannot express a configurable `apiUrl`; the
 * callback makes the real decision, reading settings and credentials per
 * request so a changed `apiUrl` or a refreshed token applies to the next
 * one, and decrypting nothing for a request that is not a proxy request.
 * The 302 target on S3 is on another origin, and S3 rejects a request that
 * carries both an `Authorization` header and a query signature.
 */
export function registerProxyAuth(): void {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['*://*/*v1/proxy/*'] },
    (details, callback) => {
      const creds = isProxyRequest(details.url, resolveApiUrl()) ? resolveProxyCredentials() : null
      callback({
        requestHeaders: creds
          ? { ...details.requestHeaders, ...proxyAuthHeaders(creds) }
          : details.requestHeaders
      })
    }
  )
}
