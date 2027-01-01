import {
  initialMediaRecovery,
  nextMediaRecovery,
  type MediaRecovery,
} from "@swaff-y/thunder-core/headless";

// TD-141: a lease far shorter than Halo's 15 minutes refreshes every few
// seconds. Each refresh swap reloads the element, so swaps are spaced out and
// the latest URL waits for its turn. A recovery swap skips the wait: the
// player is already frozen or blank.
export const MIN_SWAP_INTERVAL_MS = 10_000;

/** Where a load resumes, read from the element when the swap goes in. */
export type Resume = { readonly time: number; readonly paused: boolean };

/** One leased media source, from its first URL until the player stops. */
export type LeasedSource = {
  readonly recovery: MediaRecovery;
  readonly hasSrc: boolean;
  readonly stopped: boolean;
  /**
   * Where the load in flight resumes, kept until it settles: until then the
   * element's `paused` is the load algorithm's, not the viewer's.
   */
  readonly pending: Resume | null;
  /** The player's position when its last load reached metadata. */
  readonly loadedAt: number;
  readonly lastSwapAt: number;
  /** Set by a recovery: the next swap goes in without waiting out the interval. */
  readonly skipInterval: boolean;
  /** A refresh URL waiting out the interval, so a recovery can apply it now. */
  readonly waitingUrl: string | null;
  /**
   * The saved position is still being read. No URL loads before it is known,
   * because the first load is the one that starts at it.
   */
  readonly awaitingResume: boolean;
};

export const initialLeasedSource: LeasedSource = {
  recovery: initialMediaRecovery,
  hasSrc: false,
  stopped: false,
  pending: null,
  loadedAt: 0,
  lastSwapAt: -Infinity,
  skipInterval: false,
  waitingUrl: null,
  awaitingResume: false,
};

/** For a player that starts at a saved position: it loads once `resumeRead` arrives. */
export const initialResumingSource: LeasedSource = { ...initialLeasedSource, awaitingResume: true };

export type LeasedSourceEvent =
  | { readonly type: "urlArrived"; readonly url: string; readonly now: number }
  /** `playback` is null before the element reached metadata. */
  | {
      readonly type: "swapped";
      readonly url: string;
      readonly now: number;
      readonly playback: Resume | null;
    }
  | { readonly type: "metadata"; readonly currentTime: number }
  /** The saved position, or null to start at the beginning. */
  | { readonly type: "resumeRead"; readonly time: number | null }
  | { readonly type: "settled"; readonly via: "seeked" | "canPlay" }
  | { readonly type: "fault"; readonly currentTime: number; readonly leaseEnabled: boolean }
  | { readonly type: "recoverRequested" }
  | { readonly type: "stop" };

export type LeasedSourceCommand =
  | { readonly type: "swapNow"; readonly url: string }
  | { readonly type: "swapIn"; readonly url: string; readonly ms: number }
  | { readonly type: "load"; readonly url: string; readonly autoplay: boolean }
  | { readonly type: "seek"; readonly time: number }
  | { readonly type: "holdFrame" }
  | { readonly type: "releaseFrame" }
  | { readonly type: "refetch" }
  | { readonly type: "showFault" }
  | { readonly type: "teardown" };

export type LeasedSourceStep = {
  readonly source: LeasedSource;
  /** Carried out in order. */
  readonly commands: readonly LeasedSourceCommand[];
};

/**
 * The leased video source lifecycle and swap policy. Each DOM or lease event
 * goes in; the next state and the commands the hook carries out come back.
 */
export function nextLeasedSource(source: LeasedSource, event: LeasedSourceEvent): LeasedSourceStep {
  switch (event.type) {
    case "urlArrived": {
      // A newer URL replaces any that was waiting its turn.
      const next = { ...source, waitingUrl: null };
      if (source.stopped) return { source: next, commands: [] };
      if (source.awaitingResume) return { source: { ...next, waitingUrl: event.url }, commands: [] };
      const wait = source.lastSwapAt + MIN_SWAP_INTERVAL_MS - event.now;
      if (source.skipInterval || wait <= 0) {
        return { source: next, commands: [{ type: "swapNow", url: event.url }] };
      }
      return {
        source: { ...next, waitingUrl: event.url },
        commands: [{ type: "swapIn", url: event.url, ms: wait }],
      };
    }
    case "resumeRead": {
      if (!source.awaitingResume) return { source, commands: [] };
      const cleared = { ...source, awaitingResume: false };
      if (source.stopped) return { source: { ...cleared, waitingUrl: null }, commands: [] };
      const resumed = {
        ...cleared,
        pending: event.time === null ? source.pending : { time: event.time, paused: false },
      };
      if (source.waitingUrl === null) return { source: resumed, commands: [] };
      return { source: resumed, commands: [{ type: "swapNow", url: source.waitingUrl }] };
    }
    case "swapped": {
      if (source.stopped) return { source: { ...source, waitingUrl: null }, commands: [] };
      const newRecord = !source.hasSrc;
      // Before metadata, `paused` is still true while autoplay waits to
      // start, so there is no position or paused state worth keeping yet.
      const pending = newRecord ? source.pending : (source.pending ?? event.playback);
      const { recovery } = nextMediaRecovery(source.recovery, { type: "load", newRecord });
      const load: LeasedSourceCommand = {
        type: "load",
        url: event.url,
        autoplay: !pending?.paused,
      };
      return {
        source: {
          ...source,
          recovery,
          hasSrc: true,
          pending,
          skipInterval: false,
          waitingUrl: null,
          lastSwapAt: newRecord ? source.lastSwapAt : event.now,
        },
        commands: newRecord ? [load] : [{ type: "holdFrame" }, load],
      };
    }
    case "metadata": {
      const resume = source.pending;
      if (!resume) return { source: { ...source, loadedAt: event.currentTime }, commands: [] };
      return {
        source: { ...source, loadedAt: resume.time },
        commands: [{ type: "seek", time: resume.time }],
      };
    }
    case "settled": {
      // A paused resume may never reach `canplay` in Chromium, so it settles
      // once the seek to its position lands. A playing resume waits for
      // `canplay`, because autoplay has not started before then.
      if (event.via === "seeked") {
        if (!source.pending?.paused) return { source, commands: [] };
        return { source: { ...source, pending: null }, commands: [{ type: "releaseFrame" }] };
      }
      const { recovery } = nextMediaRecovery(source.recovery, { type: "readyToPlay" });
      return {
        source: { ...source, pending: null, recovery },
        commands: [{ type: "releaseFrame" }],
      };
    }
    case "fault": {
      const release: LeasedSourceCommand = { type: "releaseFrame" };
      if (source.stopped || source.awaitingResume) return { source, commands: [release] };
      // The fault is on the old URL, and a fresh one is already waiting.
      if (source.waitingUrl !== null) return withFirst(release, recover(source));
      if (!event.leaseEnabled) return { source, commands: [release, { type: "showFault" }] };
      const { recovery, reResolve } = nextMediaRecovery(source.recovery, {
        type: "fault",
        currentTime: event.currentTime,
        resumeAt: source.pending?.time ?? source.loadedAt,
      });
      const next = { ...source, recovery };
      if (reResolve) return withFirst(release, recover(next));
      return { source: next, commands: [release, { type: "showFault" }] };
    }
    case "recoverRequested":
      return recover(source);
    case "stop":
      return {
        source: { ...source, stopped: true },
        commands: [{ type: "releaseFrame" }, { type: "teardown" }],
      };
  }
}

/** A waiting URL goes in at once; otherwise the lease is refetched and its swap skips the interval. */
function recover(source: LeasedSource): LeasedSourceStep {
  if (source.awaitingResume) return { source, commands: [] };
  if (source.waitingUrl !== null) {
    return { source, commands: [{ type: "swapNow", url: source.waitingUrl }] };
  }
  return { source: { ...source, skipInterval: true }, commands: [{ type: "refetch" }] };
}

function withFirst(command: LeasedSourceCommand, step: LeasedSourceStep): LeasedSourceStep {
  return { source: step.source, commands: [command, ...step.commands] };
}
