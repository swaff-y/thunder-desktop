import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  initialMediaRecovery,
  nextMediaRecovery,
  type MediaRecovery,
} from "@swaff-y/thunder-core/headless";
import { useMediaLease } from "./useMediaLease";

// TD-046: a `<video>` whose fetch stalls never retries on its own. Once a
// stall outlasts this debounce the lease is refetched, so the stalled fetch
// restarts on a fresh URL through the same swap that keeps the position. Five
// seconds ignores normal buffering pauses on a healthy connection.
const STALL_TIMEOUT_MS = 5000;
// Each retry is a Halo call, so a source that keeps stalling stops after this
// many; the Retry button still works past it.
const STALL_MAX_RETRIES = 5;
// TD-141: a lease far shorter than Halo's 15 minutes refreshes every few
// seconds. Each refresh swap reloads the element, so swaps are spaced out and
// the latest URL waits for its turn. A recovery swap skips the wait: the
// player is already frozen or blank.
export const MIN_SWAP_INTERVAL_MS = 10_000;
// A load that never settles must not leave the held frame over the controls.
export const FRAME_HOLD_MAX_MS = 3000;

type Resume = { time: number; paused: boolean };
type Timer = ReturnType<typeof setTimeout>;

export type LeasedVideoSource = {
  /** The lease was refused, or the URL faulted and the policy will not re-resolve it. */
  failed: boolean;
  retry: () => void;
  /** Tears the element down and keeps later lease refreshes from reloading it. */
  stop: () => void;
  /** The canvas that holds the last frame over a reload; the hook toggles its `hidden`. */
  frameRef: RefObject<HTMLCanvasElement | null>;
};

/**
 * Plays `recordId`'s leased media URL in `videoRef`'s element. A refreshed URL
 * is swapped in place, resuming at the same position and paused state, while
 * the returned `frameRef`'s canvas holds the last frame over the reload. One instance plays
 * one record: callers key the player by id.
 */
export function useLeasedVideoSource(
  videoRef: RefObject<HTMLVideoElement | null>,
  recordId: string
): LeasedVideoSource {
  const { data: lease, isError, isEnabled, refetch } = useMediaLease(recordId);
  const url = lease?.url;
  const [faultedSrc, setFaultedSrc] = useState<string | null>(null);

  const frameRef = useRef<HTMLCanvasElement | null>(null);
  const frameTimerRef = useRef<Timer | null>(null);
  const recoveryRef = useRef<MediaRecovery>(initialMediaRecovery);
  const hasSetSrcRef = useRef(false);
  const stoppedRef = useRef(false);
  // Where the load in flight resumes, kept until it settles: until then the
  // element's `paused` is the load algorithm's, not the viewer's.
  const pendingRef = useRef<Resume | null>(null);
  // The player's position when its last load reached metadata.
  const loadedAtRef = useRef(0);
  const lastSwapAtRef = useRef(-Infinity);
  // Set by recover(): the player is already frozen or blank, so its next
  // swap goes in without waiting out the interval.
  const nextSwapSkipsIntervalRef = useRef(false);
  // A refresh swap waiting out the interval, so recover() can apply it now.
  const waitingSwapRef = useRef<(() => void) | null>(null);

  const recover = useCallback((): void => {
    const waitingSwap = waitingSwapRef.current;
    if (waitingSwap) {
      waitingSwap();
      return;
    }
    nextSwapSkipsIntervalRef.current = true;
    void refetch();
  }, [refetch]);

  // `src` is set here and not in JSX: React would write the attribute during
  // commit, and the load algorithm then pauses the element and resets its
  // position before this code could read them.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url || stoppedRef.current) return;

    const swap = (): void => {
      waitingSwapRef.current = null;
      if (stoppedRef.current) return;
      const newRecord = !hasSetSrcRef.current;
      hasSetSrcRef.current = true;
      nextSwapSkipsIntervalRef.current = false;
      if (!newRecord) {
        lastSwapAtRef.current = performance.now();
        holdFrame(video, frameRef, frameTimerRef);
        // Before metadata, `paused` is still true while autoplay waits to
        // start, so there is no position or paused state worth keeping yet.
        if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
          pendingRef.current ??= { time: video.currentTime, paused: video.paused };
        }
      }
      recoveryRef.current = nextMediaRecovery(recoveryRef.current, {
        type: "load",
        newRecord,
      }).recovery;
      video.autoplay = !pendingRef.current?.paused;
      video.src = url;
    };

    const wait = lastSwapAtRef.current + MIN_SWAP_INTERVAL_MS - performance.now();
    if (nextSwapSkipsIntervalRef.current || wait <= 0) {
      swap();
      return;
    }
    const timer = setTimeout(swap, wait);
    waitingSwapRef.current = () => {
      clearTimeout(timer);
      swap();
    };
    return () => {
      clearTimeout(timer);
      waitingSwapRef.current = null;
    };
  }, [videoRef, url]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleLoadedMetadata = (): void => {
      const resume = pendingRef.current;
      if (resume) video.currentTime = resume.time;
      loadedAtRef.current = video.currentTime;
    };

    const settle = (): void => {
      pendingRef.current = null;
      releaseFrame(frameRef, frameTimerRef);
    };

    // A paused resume may never reach `canplay` in Chromium, so it settles
    // once the seek to its position lands. A playing resume waits for
    // `canplay`, because autoplay has not started before then.
    const handleSeeked = (): void => {
      if (pendingRef.current?.paused) settle();
    };

    const handleCanPlay = (): void => {
      settle();
      recoveryRef.current = nextMediaRecovery(recoveryRef.current, {
        type: "readyToPlay",
      }).recovery;
    };

    const handleError = (): void => {
      releaseFrame(frameRef, frameTimerRef);
      if (stoppedRef.current) return;
      // The fault is on the old URL, and a fresh one is already waiting.
      if (waitingSwapRef.current) {
        recover();
        return;
      }
      if (isEnabled) {
        const { recovery, reResolve } = nextMediaRecovery(recoveryRef.current, {
          type: "fault",
          currentTime: video.currentTime,
          resumeAt: pendingRef.current?.time ?? loadedAtRef.current,
        });
        recoveryRef.current = recovery;
        if (reResolve) {
          recover();
          return;
        }
      }
      setFaultedSrc(video.getAttribute("src"));
    };

    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    video.addEventListener("seeked", handleSeeked);
    video.addEventListener("canplay", handleCanPlay);
    video.addEventListener("error", handleError);
    return () => {
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("seeked", handleSeeked);
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("error", handleError);
    };
  }, [videoRef, isEnabled, recover]);

  useEffect(() => () => releaseFrame(frameRef, frameTimerRef), []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isEnabled) return;

    let retries = 0;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;

    const clearStallTimer = (): void => {
      if (stallTimer !== null) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    };

    const handleStall = (): void => {
      if (stallTimer !== null || retries >= STALL_MAX_RETRIES) return;
      stallTimer = setTimeout(() => {
        stallTimer = null;
        retries++;
        recover();
      }, STALL_TIMEOUT_MS);
    };

    const handlePlaying = (): void => {
      clearStallTimer();
      retries = 0;
    };

    video.addEventListener("stalled", handleStall);
    video.addEventListener("waiting", handleStall);
    video.addEventListener("playing", handlePlaying);
    return () => {
      clearStallTimer();
      video.removeEventListener("stalled", handleStall);
      video.removeEventListener("waiting", handleStall);
      video.removeEventListener("playing", handlePlaying);
    };
  }, [videoRef, isEnabled, recover]);

  function retry(): void {
    if (!isEnabled) return;
    recover();
  }

  function stop(): void {
    const video = videoRef.current;
    if (!video) return;
    stoppedRef.current = true;
    releaseFrame(frameRef, frameTimerRef);
    video.pause();
    // Clearing src + load() tears the media element down so Chromium closes
    // the in-flight range request to the media URL. Pause alone leaves the
    // connection open.
    video.removeAttribute("src");
    video.load();
  }

  return {
    failed: (isError && !lease) || (faultedSrc !== null && faultedSrc === url),
    retry,
    stop,
    frameRef,
  };
}

/** Paints the video's current frame over it, so a reload shows no blank. */
function holdFrame(
  video: HTMLVideoElement,
  frameRef: RefObject<HTMLCanvasElement | null>,
  timerRef: RefObject<Timer | null>
): void {
  const frame = frameRef.current;
  if (!frame || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  const context = frame.getContext("2d");
  if (!context) return;
  frame.width = video.videoWidth;
  frame.height = video.videoHeight;
  context.drawImage(video, 0, 0);
  frame.hidden = false;
  if (timerRef.current !== null) clearTimeout(timerRef.current);
  timerRef.current = setTimeout(() => releaseFrame(frameRef, timerRef), FRAME_HOLD_MAX_MS);
}

function releaseFrame(
  frameRef: RefObject<HTMLCanvasElement | null>,
  timerRef: RefObject<Timer | null>
): void {
  if (timerRef.current !== null) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }
  const frame = frameRef.current;
  if (!frame) return;
  frame.hidden = true;
  // A hidden canvas keeps its backing store; a zero width frees it.
  frame.width = 0;
}
