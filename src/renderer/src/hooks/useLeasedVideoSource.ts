import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import {
  initialLeasedSource,
  initialResumingSource,
  nextLeasedSource,
  type LeasedSourceEvent,
} from "./leasedVideoSource";
import type { playbackPositions } from "../api/playbackPositions";
import { useMediaLease } from "./useMediaLease";

// TD-046: a `<video>` whose fetch stalls never retries on its own. Once a
// stall outlasts this debounce the lease is refetched, so the stalled fetch
// restarts on a fresh URL through the same swap that keeps the position. Five
// seconds ignores normal buffering pauses on a healthy connection.
const STALL_TIMEOUT_MS = 5000;
// Each retry is a Halo call, so a source that keeps stalling stops after this
// many; the Retry button still works past it.
const STALL_MAX_RETRIES = 5;
// A load that never settles must not leave the held frame over the controls.
export const FRAME_HOLD_MAX_MS = 3000;
// Playback reports its position several times a second; a save rewrites the
// whole saved list.
export const POSITION_SAVE_INTERVAL_MS = 5000;

type Timer = ReturnType<typeof setTimeout>;
type PlaybackPositions = typeof playbackPositions;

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
 *
 * The lifecycle and swap policy live in `nextLeasedSource`; this hook feeds it
 * the element's events and carries out the commands it returns.
 *
 * With `positions`, the first load starts at the position saved for
 * `recordId`, and the position is saved while playing, on pause, on
 * `pagehide` and before every teardown. Without it nothing is read or saved.
 */
export function useLeasedVideoSource(
  videoRef: RefObject<HTMLVideoElement | null>,
  recordId: string,
  positions?: PlaybackPositions
): LeasedVideoSource {
  const { data: lease, isError, isEnabled, refetch } = useMediaLease(recordId);
  const url = lease?.url;
  const [faultedSrc, setFaultedSrc] = useState<string | null>(null);

  const frameRef = useRef<HTMLCanvasElement | null>(null);
  const frameTimerRef = useRef<Timer | null>(null);
  const startOf = positions ? initialResumingSource : initialLeasedSource;
  const sourceRef = useRef(startOf);
  const swapTimerRef = useRef<Timer | null>(null);

  const dispatch = useCallback(
    (event: LeasedSourceEvent): void => {
      const video = videoRef.current;
      if (!video) return;

      // Read when the swap goes in, not when its URL arrived.
      const swapped = (url: string): LeasedSourceEvent => ({
        type: "swapped",
        url,
        now: performance.now(),
        playback:
          video.readyState >= HTMLMediaElement.HAVE_METADATA
            ? { time: video.currentTime, paused: video.paused }
            : null,
      });

      // A `swapNow` queues its `swapped` event behind the commands of the
      // step that asked for it, so no step runs against a state the reducer
      // has already moved past.
      const run = (first: LeasedSourceEvent): void => {
        const queue: Array<() => LeasedSourceEvent> = [() => first];
        for (let next = queue.shift(); next; next = queue.shift()) {
          const { source, commands } = nextLeasedSource(sourceRef.current, next());
          sourceRef.current = source;
          // The timer only ever stands for the waiting URL.
          if (source.waitingUrl === null) clearSwapTimer(swapTimerRef);
          for (const command of commands) {
            switch (command.type) {
              case "swapNow":
                queue.push(() => swapped(command.url));
                break;
              case "swapIn":
                clearSwapTimer(swapTimerRef);
                swapTimerRef.current = setTimeout(() => run(swapped(command.url)), command.ms);
                break;
              case "load":
                video.autoplay = command.autoplay;
                video.src = command.url;
                break;
              case "seek":
                video.currentTime = command.time;
                break;
              case "holdFrame":
                holdFrame(video, frameRef, frameTimerRef);
                break;
              case "releaseFrame":
                releaseFrame(frameRef, frameTimerRef);
                break;
              case "refetch":
                void refetch();
                break;
              case "showFault":
                setFaultedSrc(video.getAttribute("src"));
                break;
              case "teardown":
                saveAndTearDown(video, recordId, positions);
                break;
            }
          }
        }
      };

      run(event);
    },
    [videoRef, refetch, recordId, positions]
  );

  // `src` is set from here and not in JSX: React would write the attribute
  // during commit, and the load algorithm then pauses the element and resets
  // its position before this code could read them. An effect event, so only
  // a new URL swaps, never a new `dispatch`.
  const urlArrived = useEffectEvent((url: string): void => {
    dispatch({ type: "urlArrived", url, now: performance.now() });
  });
  useEffect(() => {
    if (url) urlArrived(url);
  }, [url]);

  const resumeRead = useEffectEvent((time: number | null): void => {
    dispatch({ type: "resumeRead", time });
  });
  useEffect(() => {
    if (!positions) return;
    let cancelled = false;
    void positions.resumeAt(recordId).then((time) => {
      if (!cancelled) resumeRead(time);
    });
    return () => {
      cancelled = true;
    };
  }, [positions, recordId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !positions) return;

    let lastSaveAt = -Infinity;
    const save = (): void => {
      lastSaveAt = performance.now();
      savePosition(video, recordId, positions);
    };
    const handleTimeUpdate = (): void => {
      if (performance.now() - lastSaveAt >= POSITION_SAVE_INTERVAL_MS) save();
    };

    video.addEventListener("timeupdate", handleTimeUpdate);
    video.addEventListener("pause", save);
    window.addEventListener("pagehide", save);
    return () => {
      video.removeEventListener("timeupdate", handleTimeUpdate);
      video.removeEventListener("pause", save);
      window.removeEventListener("pagehide", save);
    };
  }, [videoRef, recordId, positions]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleLoadedMetadata = (): void =>
      dispatch({ type: "metadata", currentTime: video.currentTime });
    const handleSeeked = (): void => dispatch({ type: "settled", via: "seeked" });
    const handleCanPlay = (): void => dispatch({ type: "settled", via: "canPlay" });
    const handleError = (): void =>
      dispatch({ type: "fault", currentTime: video.currentTime, leaseEnabled: isEnabled });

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
  }, [videoRef, isEnabled, dispatch]);

  // Removing the element does not close its media request, so unmounting tears
  // it down, whichever way the viewer left. The element is captured because
  // React has cleared `videoRef` by the time this cleanup runs. The state starts
  // over because StrictMode runs this cleanup and then loads the same element
  // afresh.
  useEffect(() => {
    const video = videoRef.current;
    return () => {
      clearSwapTimer(swapTimerRef);
      releaseFrame(frameRef, frameTimerRef);
      sourceRef.current = startOf;
      if (video) saveAndTearDown(video, recordId, positions);
    };
  }, [videoRef, recordId, positions, startOf]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isEnabled) return;

    let retries = 0;
    let stallTimer: Timer | null = null;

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
        dispatch({ type: "recoverRequested" });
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
  }, [videoRef, isEnabled, dispatch]);

  function retry(): void {
    if (!isEnabled) return;
    dispatch({ type: "recoverRequested" });
  }

  function stop(): void {
    dispatch({ type: "stop" });
  }

  return {
    failed: (isError && !lease) || (faultedSrc !== null && faultedSrc === url),
    retry,
    stop,
    frameRef,
  };
}

function savePosition(
  video: HTMLVideoElement,
  recordId: string,
  positions: PlaybackPositions | undefined
): void {
  void positions?.save(recordId, { position: video.currentTime, duration: video.duration });
}

/**
 * The position is read before the teardown, which resets the element to 0.
 * Every teardown goes through here so none forgets to save.
 */
function saveAndTearDown(
  video: HTMLVideoElement,
  recordId: string,
  positions: PlaybackPositions | undefined
): void {
  savePosition(video, recordId, positions);
  tearDown(video);
}

/**
 * Clearing src + load() makes Chromium close the in-flight range request to
 * the media URL. Pause alone leaves the connection open.
 */
function tearDown(video: HTMLVideoElement): void {
  video.pause();
  video.removeAttribute("src");
  video.load();
}

function clearSwapTimer(timerRef: RefObject<Timer | null>): void {
  if (timerRef.current === null) return;
  clearTimeout(timerRef.current);
  timerRef.current = null;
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
