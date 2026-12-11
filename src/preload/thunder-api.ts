import { ipcRenderer } from 'electron'
import { THUNDER_BROWSER_PARTITION } from '../shared/browser'
import type {
  Capabilities,
  ChatAction,
  ChatActionKind,
  ChatAskRequest,
  ChatAskResult,
  ChatErrorKind,
  ChatHistoryTurn,
  ChatStatus,
  ConversationRef,
  TurnUsage,
  UploadMint,
  ViewContext
} from '@swaff-y/thunder-chat-core/headless'
import type { ThunderSettings } from '../shared/settings'

export { THUNDER_BROWSER_PARTITION }
export type { ThunderSettings }
export type {
  // TD-072: the model the summary line names, and what a turn spent.
  Capabilities,
  ChatAction,
  ChatActionKind,
  ChatAskRequest,
  ChatAskResult,
  ChatErrorKind,
  ChatHistoryTurn,
  ChatStatus,
  // TD-073: the conversation a question continues, carried both ways.
  ConversationRef,
  TurnUsage,
  // TD-114: what a mint answers, as data, so it survives IPC.
  UploadMint,
  // TD-070: `ChatAskRequest.view` is typed with it, so a consumer of this
  // module can name it without reaching past the preload boundary.
  ViewContext
}

/**
 * TD-073: `ChatAskRequest` plus the conversation the question continues.
 * The package's own request type has no such field — the id is persisted by
 * the renderer's store and travels to main on every question, because main
 * holds the client but nothing that survives a reload.
 */
export interface ThunderChatAskRequest extends ChatAskRequest {
  conversation?: ConversationRef
}

/**
 * IPC channels exposed across the main / preload / renderer boundary.
 * Centralised so main-process senders and the renderer's
 * `window.thunder.*` consumers can't drift on string literals.
 */
export const THUNDER_IPC_CHANNELS = {
  /**
   * Native menu → renderer fan-out. Payload is a {@link ThunderMenuAction}.
   * Future tickets that add custom menu items wire them here; the v1
   * scaffold has no actions yet.
   *
   * NOTE: the renderer-side subscription helper (`window.thunder.menu.onAction`,
   * mirroring halo-desktop's pattern) is intentionally deferred — it
   * has nothing to listen for while {@link ThunderMenuAction} is `never`.
   * The first ticket that adds a real action should also add the
   * `ipcRenderer.on` bridge in `preload/index.ts` and the `menu` key
   * on {@link ThunderApi}.
   */
  menuAction: 'thunder:menu:action',

  /**
   * TD-030: encrypted credential store. The renderer NEVER touches the
   * credential file or `safeStorage` directly — these channels are the
   * only path. Main-process handlers are registered in `main/ipc/auth.ts`.
   */
  authGet: 'thunder:auth:get',
  authSet: 'thunder:auth:set',
  authClear: 'thunder:auth:clear',

  /**
   * TD-094: Touch ID. `remember` is the only channel carrying a secret,
   * and it carries it inward only — the replay `POST v1/login` happens in
   * main, so nothing on this surface ever returns a password. Handlers
   * are registered in `main/ipc/biometric.ts`.
   */
  biometricStatus: 'thunder:auth:biometric:status',
  biometricRemember: 'thunder:auth:biometric:remember',
  biometricUnlock: 'thunder:auth:biometric:unlock',
  biometricPrompt: 'thunder:auth:biometric:prompt',
  biometricForget: 'thunder:auth:biometric:forget',

  /**
   * TD-018: JSON-backed settings store at `<userData>/thunder-desktop-settings.json`.
   * Main-process handlers are registered in `main/ipc/settings.ts`.
   */
  settingsGet: 'thunder:settings:get',
  settingsSet: 'thunder:settings:set',
  settingsGetAll: 'thunder:settings:get-all',

  /**
   * TD-021: routes a URL to the OS default handler via `shell.openExternal`,
   * gated by an allowlist in `main/ipc/shell.ts`. Used by the embedded
   * `<webview>` for `mailto:`/`tel:` links the user clicks inside a page.
   */
  shellOpenExternal: 'thunder:shell:open-external',

  shellOpenInHaloBrowser: 'thunder:shell:open-in-halo-browser',

  /**
   * TD-022: video-asset detection on the embedded browser session.
   * `browserAssetDetected` is a one-way main → renderer push fired
   * from the partition's `webRequest.onResponseStarted` listener;
   * `browserAssetsGetCurrent` lets the renderer reconcile its list on
   * mount / tab re-entry without waiting for the next detection.
   * Handlers in `main/ipc/browser-detect.ts`.
   */
  browserAssetDetected: 'thunder:browser:asset-detected',
  browserAssetsGetCurrent: 'thunder:browser:assets:get-current',

  /**
   * TD-024: browser-tab download manager. `start` / `cancel` /
   * `showInFolder` are renderer → main invokes; `progress` /
   * `complete` are one-way main → renderer pushes (mirroring the
   * halo-desktop updater fan-out). Handlers in
   * `main/ipc/browser-download.ts`.
   */
  browserDownloadStart: 'thunder:browser:download:start',
  browserDownloadCancel: 'thunder:browser:download:cancel',
  browserDownloadShowInFolder: 'thunder:browser:download:show-in-folder',
  browserDownloadProgress: 'thunder:browser:download:progress',
  browserDownloadComplete: 'thunder:browser:download:complete',

  /**
   * TD-035: wipe the embedded browser's partition (cookies,
   * localStorage, session storage, cache) and the in-memory detection
   * state on logout so a different user's login session can't see the
   * previous one's pages, sessions, or detections. Handler in
   * `main/ipc/browser-detect.ts`.
   */
  browserSessionClear: 'thunder:browser:session:clear',

  /**
   * TD-047: native context menu for the embedded Browser tab. Renderer
   * forwards the webview's `context-menu` params; main gates on
   * partition, builds an Electron `Menu` and pops it. "Save image"
   * reuses the TD-024 download pipeline so the image lands in the same
   * downloads drawer as a detected asset. TD-091: the invoke resolves
   * with the item the user chose, because "Open link in new tab" is
   * the renderer's to carry out — the tab strip lives there. Handler in
   * `main/ipc/browser-context-menu.ts`.
   */
  browserContextMenuShow: 'thunder:browser:context-menu:show',

  /**
   * TD-026: native dialog bridge. `openDirectory` drives the folder
   * picker behind Settings' "Choose…" button and probes the chosen
   * folder for writability before returning. `showItemInFolder`
   * reveals a path in the OS file manager — used by the downloads
   * surface to "Show in Finder" a completed file. Handlers in
   * `main/ipc/dialog.ts`.
   */
  dialogOpenDirectory: 'thunder:dialog:open-directory',
  dialogShowItemInFolder: 'thunder:dialog:show-item-in-folder',

  /**
   * TD-054: the AI chat. `ask`, `cancel` and `clear` are renderer → main
   * invokes; `status` is a one-way main → renderer push driving the
   * "Running catalogue query…" spinner. Handlers are registered in
   * `main/ipc/chat.ts`.
   *
   * `ask` and `cancel` no-op while `chatEnabled` is false — no model
   * call is made and no status is ever pushed. TD-065's `clear` is the
   * exception: logout has to drop the server-side transcript whatever
   * the toggle says.
   */
  chatAsk: 'thunder:chat:ask',
  chatCancel: 'thunder:chat:cancel',
  chatClear: 'thunder:chat:clear',
  chatStatus: 'thunder:chat:status',

  /**
   * TD-072: what the open conversation has cost, and which model would run
   * its next turn. `usage` is pushed the same way `status` is — the poll
   * that learns it lives in main — while `capabilities` is a plain invoke,
   * because the summary line has to name a model on an empty chat, before
   * any turn exists to carry one.
   */
  chatUsage: 'thunder:chat:usage',
  chatCapabilities: 'thunder:chat:capabilities',

  /**
   * TD-073: a conversation the context client has just minted, pushed the
   * same way `usage` is. Only the renderer's store outlives a reload, so
   * only it can persist the id beside the transcript it identifies. A
   * conversation the renderer supplied and the client adopted is never
   * pushed back — it already has that one.
   */
  chatConversation: 'thunder:chat:conversation',

  /**
   * TD-114: the id of the turn main has just started, pushed the way
   * `chatConversation` is. The upload card mints by turn, and only main
   * hears the id from thunder-context.
   */
  chatTurnId: 'thunder:chat:turn-id',
  chatMintUpload: 'thunder:chat:mint-upload'
} as const

/**
 * The set of channels the renderer is permitted to invoke through the
 * generic `window.thunder.invoke` escape hatch. Anything outside this
 * list is rejected in the preload before reaching `ipcRenderer.invoke`,
 * so an attacker who somehow obtained a renderer handle still can't
 * drive arbitrary main-process IPC.
 *
 * `menuAction`, `chatStatus`, `chatUsage`, `chatConversation` and `chatTurnId` are
 * intentionally excluded — they're one-way main → renderer channels, not
 * invoke-able. Add new channels here as their handlers ship.
 */
export const THUNDER_ALLOWLIST: ReadonlyArray<string> = [
  THUNDER_IPC_CHANNELS.authGet,
  THUNDER_IPC_CHANNELS.authSet,
  THUNDER_IPC_CHANNELS.authClear,
  THUNDER_IPC_CHANNELS.biometricStatus,
  THUNDER_IPC_CHANNELS.biometricRemember,
  THUNDER_IPC_CHANNELS.biometricUnlock,
  THUNDER_IPC_CHANNELS.biometricPrompt,
  THUNDER_IPC_CHANNELS.biometricForget,
  THUNDER_IPC_CHANNELS.settingsGet,
  THUNDER_IPC_CHANNELS.settingsSet,
  THUNDER_IPC_CHANNELS.settingsGetAll,
  THUNDER_IPC_CHANNELS.shellOpenExternal,
  THUNDER_IPC_CHANNELS.shellOpenInHaloBrowser,
  THUNDER_IPC_CHANNELS.browserAssetsGetCurrent,
  THUNDER_IPC_CHANNELS.browserDownloadStart,
  THUNDER_IPC_CHANNELS.browserDownloadCancel,
  THUNDER_IPC_CHANNELS.browserDownloadShowInFolder,
  THUNDER_IPC_CHANNELS.browserSessionClear,
  THUNDER_IPC_CHANNELS.browserContextMenuShow,
  THUNDER_IPC_CHANNELS.dialogOpenDirectory,
  THUNDER_IPC_CHANNELS.dialogShowItemInFolder,
  THUNDER_IPC_CHANNELS.chatAsk,
  THUNDER_IPC_CHANNELS.chatCancel,
  THUNDER_IPC_CHANNELS.chatClear,
  THUNDER_IPC_CHANNELS.chatCapabilities,
  THUNDER_IPC_CHANNELS.chatMintUpload
]

/**
 * Union of every renderer-facing action the native menu can fire.
 * Empty in TD-002 — the channel exists but the menu's only non-role
 * items (New Window, Help → GitHub) are handled entirely in main.
 */
export type ThunderMenuAction = never

/**
 * TD-030: shape of credentials persisted via the keychain. TD-093 replaced
 * the password here with a refresh token: present iff the user opted into
 * "Stay signed in", and its presence is what enables silent reauth on
 * token expiry.
 */
export interface ThunderAuthCredentials {
  token: string
  apiKey: string
  /** Optional — pre-TD-030 migrations only carry token + apiKey. */
  email?: string
  /** Present iff "Stay signed in" was checked at login time. */
  refreshToken?: string
}

/**
 * TD-093: what a read can hand back, which is a superset of what `set`
 * accepts. A record written before TD-093 carries the user's `password`
 * and no refresh token; the renderer's boot check trades it for one, once.
 * `set` cannot persist a password and nothing but that migration may read
 * this field.
 */
export interface ThunderStoredAuthCredentials extends ThunderAuthCredentials {
  password?: string
}

/**
 * TD-094: why Touch ID is unavailable on this machine. A code rather than
 * a sentence so the renderer owns its own copy — and so adding a reason
 * can't change a string the UI is matching on.
 */
export type ThunderBiometricUnavailableReason = 'platform' | 'sensor' | 'encryption'

/**
 * TD-094: what the login screen and Settings branch on. `supported` gates
 * every control; `remembered` gates the unlock button and the "forget"
 * action. `reason` is present iff `supported` is false.
 */
export interface ThunderBiometricStatus {
  supported: boolean
  remembered: boolean
  reason?: ThunderBiometricUnavailableReason
}

/**
 * TD-094: the credentials a passed replay minted, or why it didn't.
 *
 * - `cancelled` — the user dismissed the prompt. Nothing was cleared.
 * - `rejected` — Halo refused the password (401). It has been forgotten,
 *   because prompting for a biometric that cannot work is worse than
 *   asking for a password.
 * - `refused` — Halo refused the account for Thunder (403, TD-113), with its
 *   own sentence in `message`. The password has been forgotten, as for
 *   `rejected`.
 * - `transient` — a 5xx, or no response at all. Says nothing about the
 *   password, so the password is kept.
 * - `unavailable` — no sensor, no `safeStorage`, or nothing remembered.
 */
export type ThunderBiometricUnlockResult =
  | { ok: true; token: string; apiKey: string }
  | { ok: false; failure: 'cancelled' | 'rejected' | 'transient' | 'unavailable' }
  | { ok: false; failure: 'refused'; message: string }

/**
 * TD-022: shape of the event the main process pushes whenever the
 * embedded browser receives a response that matches the video-asset
 * detection rules. `sizeBytes` is forwarded from `Content-Length`
 * when the server sends it; chunked responses (HLS manifests over
 * h2, signed-url APIs) often omit it, so consumers must treat it as
 * optional rather than implementing a "size unknown" sentinel.
 */
export interface ThunderAssetDetectedPayload {
  id: string
  /**
   * TD-089: which webview saw it. The subscription is partition-wide, so
   * with several browser tabs open every one of them receives every
   * other one's detections; this is what lets a tab keep only its own.
   */
  webContentsId: number
  pageUrl: string
  assetUrl: string
  mimeType: string
  sizeBytes?: number
  detectedAt: number
}

/**
 * TD-024: payloads emitted by the main-process download manager.
 * `progress` is throttled to ≤4 events/sec per item; `complete` fires
 * exactly once per started download (regardless of outcome).
 */
export interface ThunderDownloadProgressPayload {
  id: string
  receivedBytes: number
  totalBytes: number
  state: 'progressing' | 'interrupted'
}

export interface ThunderDownloadCompletePayload {
  id: string
  state: 'completed' | 'cancelled' | 'interrupted'
  savePath: string
}

/**
 * TD-047: shape the renderer forwards from the webview's `context-menu`
 * event. Only the fields the main-process handler needs are carried —
 * notably NOT `params.frame`, which is a live `WebFrameMain` and can't
 * survive IPC serialisation. `webContentsId` is the webview guest's id
 * (renderer obtains it via `webview.getWebContentsId()`); main uses it
 * to gate the menu to the Browser-tab partition.
 *
 * `mediaType` mirrors Electron's `ContextMenuParams.mediaType` union so
 * the type is self-documenting at every consumer — main's handler
 * narrows it with `=== 'image'` rather than treating it as an opaque
 * string.
 */
export type ThunderContextMenuMediaType =
  | 'none'
  | 'image'
  | 'audio'
  | 'video'
  | 'canvas'
  | 'file'
  | 'plugin'

export interface ThunderBrowserContextMenuRequest {
  webContentsId: number
  mediaType: ThunderContextMenuMediaType
  srcURL: string
  pageURL: string
  /**
   * TD-091: `params.linkURL` — the link enclosing the node that was
   * right-clicked, empty when there isn't one. Untrusted like every
   * field here; main parses it and offers an item only for `http(s)`.
   */
  linkURL: string
}

/**
 * TD-091: what the user picked. `none` covers everything main finished
 * by itself ("Save image"), a dismissed menu, and a request that failed
 * a gate — the renderer has nothing different to do for any of them.
 * The `url` is main's re-serialised parse of `linkURL`, not the raw
 * string the renderer sent.
 */
export type ThunderContextMenuResult =
  | { action: 'open-in-new-tab'; url: string }
  | { action: 'none' }

/**
 * TD-026: result of `window.thunder.dialog.openDirectory()`.
 * Discriminated union so callers don't need a cast to use `path`:
 * the only variant carrying `path` is the success case.
 *
 * - `{ canceled: true }` — user dismissed the picker; settings unchanged.
 * - `{ canceled: false, error: 'not-writable' }` — the chosen folder
 *   failed the writability probe (e.g., `/System`); renderer should
 *   surface this and refuse to persist the value.
 * - `{ canceled: false, path }` — verified-writable absolute path.
 */
export type ThunderOpenDirectoryResult =
  | { canceled: true }
  | { canceled: false; error: 'not-writable' }
  | { canceled: false; path: string }

/**
 * Typed IPC surface for `window.thunder`.
 */
export interface ThunderApi {
  /**
   * TD-050: the host OS, forwarded from the main process's `process.platform`
   * so the renderer can branch on `darwin` without importing Electron/Node
   * (e.g. reserving space for macOS `hiddenInset` traffic lights).
   */
  platform: NodeJS.Platform
  auth: {
    get: () => Promise<ThunderStoredAuthCredentials | null>
    set: (creds: ThunderAuthCredentials) => Promise<void>
    clear: () => Promise<void>
    /**
     * TD-094: Touch ID, in place of the login form once the refresh token
     * is over, and optionally as a gate in front of the whole app.
     *
     * The guarantee is an application-level one: `safeStorage` cannot set
     * `kSecAccessControlUserPresence`, so code already running as the user
     * could read the ciphertext without passing the prompt. The UI says so.
     */
    biometric: {
      status: () => Promise<ThunderBiometricStatus>
      /**
       * Prompts, then stores. Resolves `false` on a dismissal and on a
       * storage failure alike — it rides on a sign-in that has already
       * succeeded and must never turn into a failed login.
       */
      remember: (login: { email: string; password: string }) => Promise<boolean>
      /** Prompt → replay → the fresh session, or why there isn't one. */
      unlock: () => Promise<ThunderBiometricUnlockResult>
      /** The launch gate's bare prompt. Touches no credential. */
      prompt: () => Promise<boolean>
      forget: () => Promise<void>
    }
  }
  settings: {
    get: <K extends keyof ThunderSettings>(key: K) => Promise<ThunderSettings[K]>
    set: <K extends keyof ThunderSettings>(key: K, value: ThunderSettings[K]) => Promise<void>
    getAll: () => Promise<ThunderSettings>
  }
  shell: {
    openExternal: (url: string) => Promise<boolean>
    openInHaloBrowser: (url: string) => Promise<boolean>
  }
  dialog: {
    openDirectory: () => Promise<ThunderOpenDirectoryResult>
    showItemInFolder: (path: string) => Promise<void>
  }
  browser: {
    /**
     * Subscribe to detection events from the embedded browser session.
     * Returns an unsubscribe function — call it on unmount to avoid
     * a leaked listener (and a duplicate-event storm if the renderer
     * remounts the Browser tab).
     */
    onAssetDetected: (callback: (payload: ThunderAssetDetectedPayload) => void) => () => void
    /**
     * Fetch the current page's accumulated detections for a webview,
     * keyed by the webview's `webContents.id` (renderer obtains it via
     * `webview.getWebContentsId()`). Used on mount and tab re-entry to
     * avoid showing an empty list while waiting for the next event.
     */
    getCurrentAssets: (webContentsId: number) => Promise<ThunderAssetDetectedPayload[]>
    /**
     * TD-024: download manager for detected assets. `start` returns
     * the id immediately (the download is in flight); progress and
     * completion arrive via the `onProgress` / `onComplete`
     * subscriptions, both of which return an unsubscribe function.
     */
    download: {
      /**
       * TD-046: `queued: true` means the main-process concurrency cap
       * deferred the dispatch. Renderer should label the row "Queued"
       * until the first progress event arrives (at which point the
       * existing progress handler transitions to "Downloading").
       */
      start: (args: {
        assetUrl: string
        suggestedFilename: string
      }) => Promise<{ id: string; queued: boolean }>
      cancel: (args: { id: string }) => Promise<void>
      showInFolder: (args: { id: string }) => Promise<void>
      onProgress: (callback: (payload: ThunderDownloadProgressPayload) => void) => () => void
      onComplete: (callback: (payload: ThunderDownloadCompletePayload) => void) => () => void
    }
    /**
     * TD-035: wipe the persistent webview partition (cookies,
     * localStorage, session storage, cache) and reset in-memory
     * detection state. Called from `useAuth.logout` so the next user
     * session can't see the previous session's data.
     */
    clearSession: () => Promise<void>
    /**
     * TD-047: ask main to pop the native context menu for the embedded
     * Browser tab. Main validates the request (partition, mediaType,
     * srcURL and linkURL schemes) and silently no-ops anything it
     * doesn't recognise — there is no error surface back to the
     * renderer. TD-091: resolves once the menu closes, with the item
     * the renderer has to act on or `{ action: 'none' }`.
     */
    contextMenu: {
      show: (request: ThunderBrowserContextMenuRequest) => Promise<ThunderContextMenuResult>
    }
  }
  /**
   * TD-054: the AI chat. Main owns the turn — the renderer sends a
   * question and receives the finished answer, so a navigation away from
   * Home mid-answer doesn't kill it.
   *
   * `ask` and `cancel` no-op while `chatEnabled` is false: `ask`
   * resolves to a failure without reaching the server, `cancel` does
   * nothing, and no status is pushed.
   */
  chat: {
    /**
     * Never rejects — failures come back as `{ ok: false, error }` so
     * the renderer branches on a field rather than a message.
     */
    ask: (request: ThunderChatAskRequest) => Promise<ChatAskResult>
    /** Aborts the in-flight turn, which then resolves `cancelled`. */
    cancel: () => Promise<void>
    /**
     * TD-065: drops the server-side transcript as well as the local one.
     * Called from `useChat.clear()`, which logout goes through.
     */
    clear: () => Promise<void>
    /**
     * Subscribe to spinner state. Returns an unsubscribe function —
     * call it on unmount to avoid a leaked listener.
     */
    onStatus: (callback: (status: ChatStatus) => void) => () => void
    /**
     * TD-072: subscribe to what a settled turn spent, and to the running
     * conversation total it carries. Fires once per turn, and not at all
     * against a context server predating TC-027 — silence there is the
     * correct answer rather than a zero. Returns an unsubscribe function.
     */
    onUsage: (callback: (usage: TurnUsage) => void) => () => void
    /**
     * TD-073: subscribe to a conversation main has just minted, so the store
     * can persist it beside the turns it identifies. Fires only for a new
     * conversation, never for one the renderer supplied. Returns an
     * unsubscribe function.
     */
    onConversation: (callback: (conversation: ConversationRef) => void) => () => void
    /**
     * TD-072: what the service can do, and which model would run the next
     * turn. `null` when the service could not be read — a failed fetch is
     * not a report that the feature is off. Resolves to the disabled shape
     * while `chatEnabled` is false, the same as `ask` does.
     */
    capabilities: () => Promise<Capabilities | null>
    /**
     * TD-114: subscribe to the id of the turn main has started, so the card
     * an action draws can mint against it. Opaque. Returns an unsubscribe
     * function.
     */
    onTurnId: (callback: (turnId: string) => void) => () => void
    /**
     * TD-114: a presigned upload URL for the turn's offered upload, minted
     * through thunder-context. Never rejects: a refusal is an `UploadMint`
     * with `ok: false`. The URL is a credential; use it now.
     */
    mintUpload: (turnId: string) => Promise<UploadMint>
  }
  /**
   * Generic IPC escape hatch, gated by {@link THUNDER_ALLOWLIST}.
   * Prefer the typed `auth` / `settings` surfaces — `invoke` exists so
   * tests can prove the allowlist rejects arbitrary channels and so
   * future spike code has a forward path before its typed surface lands.
   */
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>
}

export const thunderApi: ThunderApi = {
  platform: process.platform,
  auth: {
    get: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.authGet),
    set: (creds) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.authSet, creds),
    clear: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.authClear),
    biometric: {
      status: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.biometricStatus),
      remember: (login) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.biometricRemember, login),
      unlock: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.biometricUnlock),
      prompt: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.biometricPrompt),
      forget: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.biometricForget)
    }
  },
  settings: {
    get: (key) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.settingsGet, key),
    set: (key, value) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.settingsSet, key, value),
    getAll: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.settingsGetAll)
  },
  shell: {
    openExternal: (url) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.shellOpenExternal, url),
    openInHaloBrowser: (url) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.shellOpenInHaloBrowser, url)
  },
  dialog: {
    openDirectory: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.dialogOpenDirectory),
    showItemInFolder: (path) =>
      ipcRenderer.invoke(THUNDER_IPC_CHANNELS.dialogShowItemInFolder, { path })
  },
  browser: {
    onAssetDetected: (callback) => {
      // Wrap rather than passing `callback` directly to `ipcRenderer.on`
      // so the unsubscribe closure references the same function instance
      // we registered — `ipcRenderer.removeListener` is identity-based.
      const handler = (_event: unknown, payload: ThunderAssetDetectedPayload): void =>
        callback(payload)
      ipcRenderer.on(THUNDER_IPC_CHANNELS.browserAssetDetected, handler)
      return (): void => {
        ipcRenderer.removeListener(THUNDER_IPC_CHANNELS.browserAssetDetected, handler)
      }
    },
    getCurrentAssets: (webContentsId) =>
      ipcRenderer.invoke(THUNDER_IPC_CHANNELS.browserAssetsGetCurrent, webContentsId),
    download: {
      start: (args) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.browserDownloadStart, args),
      cancel: (args) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.browserDownloadCancel, args),
      showInFolder: (args) =>
        ipcRenderer.invoke(THUNDER_IPC_CHANNELS.browserDownloadShowInFolder, args),
      onProgress: (callback) => {
        const handler = (_event: unknown, payload: ThunderDownloadProgressPayload): void =>
          callback(payload)
        ipcRenderer.on(THUNDER_IPC_CHANNELS.browserDownloadProgress, handler)
        return (): void => {
          ipcRenderer.removeListener(THUNDER_IPC_CHANNELS.browserDownloadProgress, handler)
        }
      },
      onComplete: (callback) => {
        const handler = (_event: unknown, payload: ThunderDownloadCompletePayload): void =>
          callback(payload)
        ipcRenderer.on(THUNDER_IPC_CHANNELS.browserDownloadComplete, handler)
        return (): void => {
          ipcRenderer.removeListener(THUNDER_IPC_CHANNELS.browserDownloadComplete, handler)
        }
      }
    },
    clearSession: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.browserSessionClear),
    contextMenu: {
      show: (request) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.browserContextMenuShow, request)
    }
  },
  chat: {
    ask: (request) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.chatAsk, request),
    cancel: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.chatCancel),
    clear: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.chatClear),
    onStatus: (callback) => {
      const handler = (_event: unknown, status: ChatStatus): void => callback(status)
      ipcRenderer.on(THUNDER_IPC_CHANNELS.chatStatus, handler)
      return (): void => {
        ipcRenderer.removeListener(THUNDER_IPC_CHANNELS.chatStatus, handler)
      }
    },
    onUsage: (callback) => {
      const handler = (_event: unknown, usage: TurnUsage): void => callback(usage)
      ipcRenderer.on(THUNDER_IPC_CHANNELS.chatUsage, handler)
      return (): void => {
        ipcRenderer.removeListener(THUNDER_IPC_CHANNELS.chatUsage, handler)
      }
    },
    onConversation: (callback) => {
      const handler = (_event: unknown, conversation: ConversationRef): void =>
        callback(conversation)
      ipcRenderer.on(THUNDER_IPC_CHANNELS.chatConversation, handler)
      return (): void => {
        ipcRenderer.removeListener(THUNDER_IPC_CHANNELS.chatConversation, handler)
      }
    },
    capabilities: () => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.chatCapabilities),
    onTurnId: (callback) => {
      const handler = (_event: unknown, turnId: string): void => callback(turnId)
      ipcRenderer.on(THUNDER_IPC_CHANNELS.chatTurnId, handler)
      return (): void => {
        ipcRenderer.removeListener(THUNDER_IPC_CHANNELS.chatTurnId, handler)
      }
    },
    mintUpload: (turnId) => ipcRenderer.invoke(THUNDER_IPC_CHANNELS.chatMintUpload, turnId)
  },
  invoke: (channel, ...args) => {
    if (!THUNDER_ALLOWLIST.includes(channel)) {
      return Promise.reject(
        new Error(`[thunder] channel "${channel}" is not in the Thunder IPC allowlist`)
      )
    }
    return ipcRenderer.invoke(channel, ...args)
  }
}
