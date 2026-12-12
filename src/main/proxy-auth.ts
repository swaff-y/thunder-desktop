import { session } from 'electron'
import { resolveProxyCredentials } from './ipc/auth'
import { resolveApiUrl } from './ipc/settings'

type ProxyCredentials = { token: string; apiKey: string }

/**
 * TD-117: the headers Halo's Cognito authorizer reads on `/v1/proxy/*`,
 * or null when the request is not one of those. A `<video src>` cannot
 * set headers, so main adds them. `apiUrl` ends in `/` and may carry a
 * path prefix, so a prefix match pins scheme, host, port and stage at once.
 */
export function proxyAuthHeaders(
  url: string,
  apiUrl: string,
  creds: ProxyCredentials | null
): Record<string, string> | null {
  if (creds === null || !url.startsWith(`${apiUrl}v1/proxy/`)) return null
  return { Authorization: `Bearer ${creds.token}`, 'x-api-key': creds.apiKey }
}

/**
 * TD-117: signs the default session's proxy requests. The match pattern
 * is broad because it cannot express a configurable `apiUrl`; the callback
 * makes the real decision, reading settings and credentials per request so
 * a changed `apiUrl` or a refreshed token applies to the next one. The 302
 * target on S3 never starts with `apiUrl`, and S3 rejects a request that
 * carries both an `Authorization` header and a query signature.
 */
export function registerProxyAuth(): void {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['*://*/*v1/proxy/*'] },
    (details, callback) => {
      const headers = proxyAuthHeaders(details.url, resolveApiUrl(), resolveProxyCredentials())
      callback({ requestHeaders: { ...details.requestHeaders, ...headers } })
    }
  )
}
