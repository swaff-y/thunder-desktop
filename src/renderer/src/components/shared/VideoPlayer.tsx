import { useRef, useCallback, useImperativeHandle, useEffect, type Ref } from "react";
import {
  initialMediaRecovery,
  nextMediaRecovery,
  type MediaRecovery,
} from "@swaff-y/thunder-core/headless";
import { useMediaLease } from "../../hooks/useMediaLease";
import ErrorState from "./ErrorState";

export interface VideoPlayerHandle {
  stop: () => void;
}

interface VideoPlayerProps {
  recordId: string;
  title?: string;
  className?: string;
  onFirstPlay?: () => void;
  /**
   * MultiWatch grids four of these and only one may be audible, so mute is a
   * prop rather than the element's own business. It is re-asserted from an
   * effect because the native control bar writes the same bit.
   */
  muted?: boolean;
  /** Off for a glanceable grid cell, on everywhere a scrubber makes sense. */
  controls?: boolean;
  ref?: Ref<VideoPlayerHandle>;
}

// TD-046: if the initial fetch of the media URL stalls (Chromium's
// per-host socket pool saturated by concurrent downloads), the
// `<video>` element never auto-retries even after sockets free up —
// a manual reload is the only recovery today. Watch the stall/wait
// events and refetch the lease once the stall outlasts this debounce,
// so the reload goes through the same swap that keeps the position.
// Five seconds is long enough to ignore normal buffering pauses on
// healthy connections.
const STALL_TIMEOUT_MS = 5000;
// Bound retries so a genuinely broken source (404, auth expired)
// doesn't loop forever. The user can still manually reload past this.
const STALL_MAX_RETRIES = 5;

export default function VideoPlayer({
  recordId,
  title,
  className = "",
  onFirstPlay,
  muted = false,
  controls = true,
  ref,
}: VideoPlayerProps) {
  const firedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { data: lease, isError, isEnabled, refetch } = useMediaLease(recordId);
  const url = lease?.url;

  const recoveryRef = useRef<MediaRecovery>(initialMediaRecovery);
  const loadedRecordRef = useRef<string | null>(null);
  // Where the next load resumes, kept until its metadata arrives.
  const pendingRef = useRef<{ time: number; paused: boolean } | null>(null);
  // The player's position when its last load finished.
  const loadedAtRef = useRef(0);

  const handlePlay = useCallback(() => {
    if (!firedRef.current && onFirstPlay) {
      firedRef.current = true;
      onFirstPlay();
    }
  }, [onFirstPlay]);

  // The prop is the only authority over mute. An expanded MultiWatch cell
  // shows the native control bar, whose mute button writes the same bit —
  // without this the active cell could fall silent while its speaker icon
  // still claimed otherwise. Writing the value back is a no-op when it
  // already matches, so this does not loop.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const assertMuted = (): void => {
      video.muted = muted;
    };
    assertMuted();
    video.addEventListener("volumechange", assertMuted);
    return () => video.removeEventListener("volumechange", assertMuted);
  }, [muted]);

  // `src` is set here and not in JSX: React would write the attribute during
  // commit, and the load algorithm then pauses the element and resets its
  // position before this code could read them.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) return;

    const newRecord = loadedRecordRef.current !== recordId;
    loadedRecordRef.current = recordId;
    if (newRecord) {
      pendingRef.current = null;
      loadedAtRef.current = 0;
    } else {
      pendingRef.current ??= { time: video.currentTime, paused: video.paused };
    }
    recoveryRef.current = nextMediaRecovery(recoveryRef.current, {
      type: "load",
      newRecord,
    }).recovery;
    video.autoplay = !pendingRef.current?.paused;
    video.src = url;
  }, [url, recordId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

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

    const handleResume = (): void => {
      clearStallTimer();
      retries = 0;
    };

    video.addEventListener("stalled", handleStall);
    video.addEventListener("waiting", handleStall);
    video.addEventListener("playing", handleResume);
    video.addEventListener("loadeddata", handleResume);

    return (): void => {
      clearStallTimer();
      video.removeEventListener("stalled", handleStall);
      video.removeEventListener("waiting", handleStall);
      video.removeEventListener("playing", handleResume);
      video.removeEventListener("loadeddata", handleResume);
    };
  }, [refetch]);

  function handleLoadedMetadata(): void {
    const video = videoRef.current;
    if (!video) return;
    const resume = pendingRef.current;
    pendingRef.current = null;
    if (resume) {
      video.currentTime = resume.time;
      if (resume.paused) video.pause();
    }
    video.autoplay = true;
    loadedAtRef.current = video.currentTime;
  }

  function handleCanPlay(): void {
    recoveryRef.current = nextMediaRecovery(recoveryRef.current, {
      type: "readyToPlay",
    }).recovery;
  }

  function handleError(): void {
    const video = videoRef.current;
    if (!video || !isEnabled) return;
    const { recovery, reResolve } = nextMediaRecovery(recoveryRef.current, {
      type: "fault",
      currentTime: video.currentTime,
      resumeAt: pendingRef.current?.time ?? loadedAtRef.current,
    });
    recoveryRef.current = recovery;
    if (reResolve) void refetch();
  }

  function handleRetry(): void {
    void refetch();
  }

  useImperativeHandle(ref, () => ({
    stop() {
      const video = videoRef.current;
      if (!video) return;
      video.pause();
      // Clearing src + load() tears the media element down so Chromium
      // closes the in-flight range request to the media URL. Pause alone
      // leaves the connection open.
      video.removeAttribute("src");
      video.load();
    },
  }), []);

  return (
    <div className={`video-player-wrapper ${className}`}>
      {title && (
        <div className="video-title-overlay">
          <h3>{title}</h3>
        </div>
      )}
      <video
        ref={videoRef}
        className="video-element"
        muted={muted}
        controls={controls}
        autoPlay
        loop
        playsInline
        onPlay={handlePlay}
        onLoadedMetadata={handleLoadedMetadata}
        onCanPlay={handleCanPlay}
        onError={handleError}
      />
      {isError && !lease && (
        <div className="video-error-overlay">
          <ErrorState message="This video could not be loaded." onRetry={handleRetry} />
        </div>
      )}

      <style>{`
        .video-player-wrapper {
          position: relative;
          background: #000;
          border-radius: var(--radius-md);
          overflow: hidden;
        }
        .video-title-overlay {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          background: var(--color-overlay);
          padding: var(--space-sm) var(--space-md);
          z-index: 1;
        }
        .video-title-overlay h3 {
          margin: 0;
          font-size: var(--text-h3);
          color: var(--color-white-text);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .video-error-overlay {
          position: absolute;
          inset: 0;
          z-index: 2;
          display: flex;
          justify-content: center;
          align-items: center;
          background: #000;
        }
        .video-element {
          width: 100%;
          height: 100%;
          object-fit: contain;
          display: block;
        }
      `}</style>
    </div>
  );
}
