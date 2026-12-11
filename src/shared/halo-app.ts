/**
 * TD-113: the app id Halo's HALO-310 gate reads from a login or refresh
 * body. Halo refuses maintenance and group-less accounts with a 403 when it
 * says `thunder`, and omitting it skips the gate. Shared because the login
 * is sent from the renderer and replayed from main.
 */
export const HALO_APP = "thunder";

/** What a 403 on login or refresh says when Halo's body carries no message. */
export const SIGN_IN_REFUSED = "This account can't sign in to Thunder.";
