import { useEffect, useRef, useState, type RefObject } from "react";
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

type Resume = { time: number; paused: boolean };

export type LeasedVideoSource = {
  /** The lease was refused, or the URL faulted and the policy will not re-resolve it. */
  failed: boolean;
  retry: () => void;
  /** Tears the element down and keeps later lease refreshes from reloading it. */
  stop: () => void;
};

/**
 * Plays `recordId`'s leased media URL in `videoRef`'s element. A refreshed URL
 * is swapped in place, resuming at the same position and paused state. One
 * instance plays one record: callers key the player by id.
 */
export function useLeasedVideoSource(
  videoRef: RefObject<HTMLVideoElement | null>,
  recordId: string
): LeasedVideoSource {
  const { data: lease, isError, isEnabled, refetch } = useMediaLease(recordId);
  const url = lease?.url;
  const [faultedSrc, setFaultedSrc] = useState<string | null>(null);

  const recoveryRef = useRef<MediaRecovery>(initialMediaRecovery);
  const hasSetSrcRef = useRef(false);
  const stoppedRef = useRef(false);
  // Where the next load resumes, kept until its metadata arrives.
  const pendingRef = useRef<Resume | null>(null);
  // The player's position when its last load finished.
  const loadedAtRef = useRef(0);

  // `src` is set here and not in JSX: React would write the attribute during
  // commit, and the load algorithm then pauses the element and resets its
  // position before this code could read them.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url || stoppedRef.current) return;

    const newRecord = !hasSetSrcRef.current;
    hasSetSrcRef.current = true;
    // Before metadata, `paused` is still true while autoplay waits to start,
    // so there is no position or paused state worth keeping yet.
    if (!newRecord && video.readyState >= HTMLMediaElement.HAVE_METADATA) {
      pendingRef.current ??= { time: video.currentTime, paused: video.paused };
    }
    recoveryRef.current = nextMediaRecovery(recoveryRef.current, {
      type: "load",
      newRecord,
    }).recovery;
    video.autoplay = !pendingRef.current?.paused;
    video.src = url;
  }, [videoRef, url]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleLoadedMetadata = (): void => {
      const resume = pendingRef.current;
      pendingRef.current = null;
      if (resume) video.currentTime = resume.time;
      loadedAtRef.current = video.currentTime;
    };

    const handleCanPlay = (): void => {
      recoveryRef.current = nextMediaRecovery(recoveryRef.current, {
        type: "readyToPlay",
      }).recovery;
    };

    const handleError = (): void => {
      if (stoppedRef.current) return;
      if (isEnabled) {
        const { recovery, reResolve } = nextMediaRecovery(recoveryRef.current, {
          type: "fault",
          currentTime: video.currentTime,
          resumeAt: pendingRef.current?.time ?? loadedAtRef.current,
        });
        recoveryRef.current = recovery;
        if (reResolve) {
          void refetch();
          return;
        }
      }
      setFaultedSrc(video.getAttribute("src"));
    };

    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    video.addEventListener("canplay", handleCanPlay);
    video.addEventListener("error", handleError);
    return () => {
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("error", handleError);
    };
  }, [videoRef, isEnabled, refetch]);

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
        void refetch();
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
  }, [videoRef, isEnabled, refetch]);

  function retry(): void {
    if (isEnabled) void refetch();
  }

  function stop(): void {
    const video = videoRef.current;
    if (!video) return;
    stoppedRef.current = true;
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
  };
}
