import {
  createPlaybackPositionStore,
  type ChatStorage,
  type PlaybackPositionStore,
} from "@swaff-y/thunder-core/headless";

// `window.localStorage` itself throws when storage is blocked, so it is read
// inside each call, where the store swallows the error.
const storage: ChatStorage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key),
};

const store = createPlaybackPositionStore(storage);

// A mounted player saves as it unmounts, which is after the session ended and
// the positions were cleared. Saves are refused until the next sign-in, so
// that last one cannot put a position back.
let sessionEnded = false;

/** One store for the app: it runs its calls in order, so none is lost. */
export const playbackPositions: Pick<PlaybackPositionStore, "save" | "resumeAt"> = {
  resumeAt: store.resumeAt,
  save: (recordId, at) => (sessionEnded ? Promise.resolve() : store.save(recordId, at)),
};

/** Call wherever a session ends: the positions show what its user watched. */
export function endPlaybackHistory(): Promise<void> {
  sessionEnded = true;
  return store.clear();
}

/** Call at sign-in. */
export function startPlaybackHistory(): void {
  sessionEnded = false;
}
