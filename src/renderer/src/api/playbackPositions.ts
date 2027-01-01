import { createPlaybackPositionStore, type ChatStorage } from "@swaff-y/thunder-core/headless";

// `window.localStorage` itself throws when storage is blocked, so it is read
// inside each call, where the store swallows the error.
const storage: ChatStorage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key),
};

/** One store for the app: it runs its calls in order, so a clear lands after every earlier save. */
export const playbackPositions = createPlaybackPositionStore(storage);
