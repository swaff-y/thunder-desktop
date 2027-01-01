import {
  createPlaybackPositionStore,
  type ChatStorage,
  type PlaybackPositionStore,
} from "@swaff-y/thunder-core/headless";

export type PlaybackPositions = Pick<PlaybackPositionStore, "save" | "resumeAt">;

/**
 * The user whose positions this device holds. Kept in storage and not only in
 * memory because every window shares it: a sign-out in one must stop a player
 * in another from saving.
 */
const OWNER_KEY = "thunder_playback_owner";

/** This window's signed-in user. */
let viewer: string | null = null;

function ownsPositions(): boolean {
  return viewer !== null && window.localStorage.getItem(OWNER_KEY) === viewer;
}

// `window.localStorage` itself throws when storage is blocked, so it is read
// inside each call, where the store swallows the error.
const storage: ChatStorage = {
  getItem: (key) => (ownsPositions() ? window.localStorage.getItem(key) : null),
  setItem: (key, value) => {
    if (ownsPositions()) window.localStorage.setItem(key, value);
  },
  removeItem: (key) => window.localStorage.removeItem(key),
};

const store = createPlaybackPositionStore(storage);

/** One store for the app: it runs its calls in order, so none is lost. */
export const playbackPositions: PlaybackPositions = store;

/**
 * The positions for one player, bound to the user signed in as it opens. A
 * refresh can sign its window in as another user while it stays mounted, and
 * what it plays is not theirs.
 */
export function openPlaybackPositions(): PlaybackPositions {
  const openedBy = viewer;
  return {
    resumeAt: (recordId) => playbackPositions.resumeAt(recordId),
    save: async (recordId, at) => {
      if (viewer === openedBy) await playbackPositions.save(recordId, at);
    },
  };
}

/** Call when a user is signed in. Positions another user left are erased. */
export function startPlaybackHistory(userId: string): void {
  viewer = userId;
  if (setOwner(userId)) void store.clear();
}

/**
 * Call wherever a session ends: the positions show what its user watched. A
 * mounted player still saves as it unmounts, and that save is refused because
 * the positions no longer have an owner.
 */
export function endPlaybackHistory(): Promise<void> {
  viewer = null;
  setOwner(null);
  return store.clear();
}

/** Whether the owner changed. Blocked storage holds no positions, so it has no owner to change. */
function setOwner(userId: string | null): boolean {
  try {
    if (window.localStorage.getItem(OWNER_KEY) === userId) return false;
    if (userId === null) window.localStorage.removeItem(OWNER_KEY);
    else window.localStorage.setItem(OWNER_KEY, userId);
    return true;
  } catch {
    return false;
  }
}
