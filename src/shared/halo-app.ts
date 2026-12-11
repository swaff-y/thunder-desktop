/**
 * TD-113: the app id Halo's HALO-310 gate reads from a login or refresh
 * body. Halo refuses maintenance and group-less accounts with a 403 when it
 * says `thunder`, and omitting it skips the gate. Shared because the login
 * is sent from the renderer and replayed from main.
 */
export const HALO_APP = "thunder";

/** What a 403 on login or refresh says when Halo's body carries no message. */
export const SIGN_IN_REFUSED = "This account can't sign in to Thunder.";

/**
 * Halo's sentence for a refused sign-in, or null when the body is not Halo's.
 * Halo wraps every 4xx in `{ status: 'fail', message, ... }`. A 403 from API
 * Gateway, WAF or CloudFront is a bare `{ message }`, and says nothing about
 * the account.
 */
export function refusalMessage(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const { status, message } = body as { status?: unknown; message?: unknown };
  if (status !== "fail") return null;
  return typeof message === "string" && message.length > 0 ? message : SIGN_IN_REFUSED;
}
