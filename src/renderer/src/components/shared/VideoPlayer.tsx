import { useRef, useCallback, useImperativeHandle, useEffect, useState, type Ref } from "react";
import { useLeasedVideoSource } from "../../hooks/useLeasedVideoSource";
import { openPlaybackPositions } from "../../api/playbackPositions";
import ErrorState from "./ErrorState";

export interface VideoPlayerHandle {
  stop: () => void;
}

interface VideoPlayerProps {
  /** Fixed for the player's lifetime: key the player by record id. */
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
  /**
   * Start at the position saved on this device for the record, and save it as
   * the viewer watches, pauses, leaves or quits. Off for a glanceable cell.
   * Fixed for the player's lifetime, as `recordId` is.
   */
  resumable?: boolean;
  ref?: Ref<VideoPlayerHandle>;
}

export default function VideoPlayer({
  recordId,
  title,
  className = "",
  onFirstPlay,
  muted = false,
  controls = true,
  resumable = false,
  ref,
}: VideoPlayerProps) {
  const firedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [positions] = useState(() => (resumable ? openPlaybackPositions() : undefined));
  const { failed, retry, stop, frameRef } = useLeasedVideoSource(videoRef, recordId, positions);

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

  useImperativeHandle(ref, () => ({ stop }), [stop]);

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
        loop
        playsInline
        onPlay={handlePlay}
      />
      {/* useLeasedVideoSource toggles `hidden` itself while it holds a frame. */}
      <canvas ref={frameRef} className="video-frame-hold" hidden aria-hidden="true" />
      {failed && (
        <div className="video-error-overlay">
          <ErrorState message="This video could not be loaded." onRetry={retry} />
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
          /* A media token, not the theme's overlay: Light's lighter overlay
             leaves the title at 2.85:1 over a white frame. */
          background: var(--color-scrim-strong);
          padding: var(--space-sm) var(--space-md);
          z-index: 1;
        }
        .video-title-overlay h3 {
          margin: 0;
          font-size: var(--text-h3);
          color: var(--color-on-media);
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
        .video-frame-hold {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: contain;
          pointer-events: none;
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
